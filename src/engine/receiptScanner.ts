import {
  looksLikeSharedFeeItem,
  type ParsedReceiptDraft,
} from './splitBill';
import { discoverGeminiModels, forgetGeminiModels } from './geminiModels';

const LOCAL_GEMINI_KEY_STORAGE = 'ak_local_gemini_api_key_v1';
const CONNECTION_TEST_TIMEOUT_MS = 10_000;

export function sanitizeGeminiApiKey(raw: string | null | undefined): string {
  return String(raw ?? '').replace(/\s+/g, '');
}

export function saveLocalGeminiApiKey(rawKey: string): string {
  const clean = sanitizeGeminiApiKey(rawKey);
  try {
    if (typeof localStorage !== 'undefined') {
      if (clean) {
        localStorage.setItem(LOCAL_GEMINI_KEY_STORAGE, clean);
      } else {
        localStorage.removeItem(LOCAL_GEMINI_KEY_STORAGE);
      }
    }
  } catch {
    // Ignore restricted storage environments
  }
  return clean;
}

export function readLocalGeminiApiKey(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      return sanitizeGeminiApiKey(localStorage.getItem(LOCAL_GEMINI_KEY_STORAGE));
    }
  } catch {
    // Ignore restricted storage environments
  }
  return '';
}

export function maskApiKeyPreview(rawKey: string): string {
  const clean = sanitizeGeminiApiKey(rawKey);
  if (!clean) return '';
  if (clean.length <= 10) return `${clean.slice(0, 4)}***`;
  return `${clean.slice(0, 6)}...${clean.slice(-4)}`;
}

export interface ReceiptScanResult {
  ok: boolean;
  draft?: ParsedReceiptDraft;
  message: string;
}

export interface GeminiConnectionTestResult {
  ok: boolean;
  model?: string;
  latencyMs?: number;
  message: string;
}

function buildGeminiModelEndpoint(model: string, apiKey: string): string {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
}

async function extractGoogleErrorDetail(res: Response): Promise<string> {
  try {
    const json = (await res.json()) as {
      error?: { message?: string; status?: string };
    };
    const msg = json?.error?.message?.trim();
    if (msg) return msg;
  } catch {
    // Ignore JSON parse error on non-JSON error bodies
  }
  return '';
}

export type ModelCheckState = 'checking' | 'ok' | 'missing' | 'failed';

export interface GeminiConnectionTestOptions {
  /** Models to look up, in order; the first one that answers is reported */
  models?: readonly string[];
  /** Called as each model is looked up, so the UI can show the check step by step */
  onProgress?: (model: string, state: ModelCheckState) => void;
}

/**
 * Verifies the user's Gemini API Key by reading each model's info (no generation,
 * no quota used) and returns latency + the first available model, or Google's error.
 * Every model is looked up so the UI can show which fallbacks exist; a rejected key
 * or full quota stops at the first model.
 */
export async function testGeminiApiConnection(
  apiKey: string,
  options: GeminiConnectionTestOptions = {}
): Promise<GeminiConnectionTestResult> {
  const progress = options.onProgress ?? (() => {});
  const cleanKey = sanitizeGeminiApiKey(apiKey);
  if (!cleanKey) {
    return {
      ok: false,
      message: 'Masukkan Gemini API Key terlebih dahulu sebelum tes koneksi.',
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      message: 'Perangkat sedang offline. Sambungkan internet untuk tes koneksi Gemini.',
    };
  }

  // Ask Google which models this key can use now; old names get retired
  const models = options.models ?? (await discoverGeminiModels(cleanKey, { fresh: true }));
  const started = Date.now();
  let lastErrorMsg = '';
  let found: { model: string; latencyMs: number } | null = null;

  for (const model of models) {
    progress(model, 'checking');
    // Reading the model's info proves the key works without generating anything:
    // a generate call made 2.5-flash think first and took several seconds
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CONNECTION_TEST_TIMEOUT_MS);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}?key=${encodeURIComponent(cleanKey)}`,
        { method: 'GET', signal: controller.signal }
      );

      if (res.ok) {
        progress(model, 'ok');
        if (!found) found = { model, latencyMs: Math.max(1, Date.now() - started) };
        continue;
      }

      const detail = await extractGoogleErrorDetail(res);

      // A missing model only means that fallback is not offered
      if (res.status === 404) {
        progress(model, 'missing');
        lastErrorMsg = detail || `Model ${model} tidak tersedia (HTTP 404).`;
        continue;
      }

      progress(model, 'failed');
      // The key already proved itself on an earlier model: one odd lookup is not fatal
      if (found) continue;

      if (res.status === 429) {
        return {
          ok: false,
          message: detail
            ? `Key valid tapi kuota Gemini penuh (HTTP 429): ${detail}`
            : 'Key valid tetapi kuota sementara Gemini sedang penuh (HTTP 429). Coba lagi sebentar.',
        };
      }

      if (res.status === 400 || res.status === 401 || res.status === 403) {
        return {
          ok: false,
          message: detail
            ? `Gemini menolak API Key (HTTP ${res.status}): ${detail}`
            : `Gemini API Key tidak valid atau belum aktif (HTTP ${res.status}).`,
        };
      }

      return {
        ok: false,
        message: detail
          ? `Server Gemini error (HTTP ${res.status}): ${detail}`
          : `Gagal terhubung ke Gemini (HTTP ${res.status}).`,
      };
    } catch (err) {
      progress(model, 'failed');
      if (found) continue;
      if (controller.signal.aborted) {
        return {
          ok: false,
          message: 'Server Gemini tidak merespons dalam 10 detik. Cek koneksi internet lalu coba lagi.',
        };
      }
      lastErrorMsg =
        err instanceof Error ? err.message : 'Gagal menghubungi server Google Gemini.';
    } finally {
      clearTimeout(timer);
    }
  }

  if (found) {
    return {
      ok: true,
      model: found.model,
      latencyMs: found.latencyMs,
      message: `Key valid, terhubung ke Gemini (${found.model}, ${found.latencyMs} ms).`,
    };
  }

  return {
    ok: false,
    message: lastErrorMsg
      ? `Gagal tes koneksi Gemini: ${lastErrorMsg}`
      : 'Tidak dapat terhubung ke server Gemini API.',
  };
}

async function compressImageToBase64Jpeg(
  file: File,
  maxDimension = 1400
): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar struk.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('File bukan gambar yang valid.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const fallbackB64 = dataUrl.split(',')[1] || '';
          resolve({ base64: fallbackB64, mimeType: file.type || 'image/jpeg' });
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const compressed = canvas.toDataURL('image/jpeg', 0.86);
        resolve({
          base64: compressed.split(',')[1] || '',
          mimeType: 'image/jpeg',
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Scans an Indonesian F&B / delivery receipt screenshot (Kopi Kenangan, GoFood, GrabFood, ShopeeFood, resto bills)
 * using the user's own local Gemini Vision API Key (Google AI Studio). Never hardcodes keys in app/repo.
 */
export async function scanReceiptScreenshotWithGemini(
  file: File,
  apiKey: string
): Promise<ReceiptScanResult> {
  const cleanKey = sanitizeGeminiApiKey(apiKey);
  if (!cleanKey) {
    return {
      ok: false,
      message:
        'Masukkan Gemini API Key gratis dari Google AI Studio terlebih dahulu untuk scan screenshot otomatis.',
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      message:
        'Perangkat sedang offline. Scan screenshot butuh internet, atau gunakan input item manual / tempel teks di bawah.',
    };
  }

  try {
    const { base64, mimeType } = await compressImageToBase64Jpeg(file);
    if (!base64) {
      return { ok: false, message: 'Gagal memproses gambar struk.' };
    }

    const prompt = [
      'Baca screenshot pesanan atau struk makanan/minuman Indonesia ini secara akurat.',
      'Kembalikan HANYA JSON murni sesuai skema berikut tanpa penjelasan tambahan:',
      '{',
      '  "merchant": "nama toko atau restoran singkat (contoh: Kopi Kenangan)",',
      '  "finalTotal": angka bulat total akhir yang dibayar setelah diskon/promo/ongkir dalam Rupiah (contoh: 90200),',
      '  "items": [',
      '    {',
      '      "name": "nama menu singkat dan jelas",',
      '      "qty": angka bulat jumlah item (contoh: 1),',
      '      "unitPrice": harga satuan sebelum diskon dalam angka bulat Rupiah (contoh: 19000),',
      '      "isShared": true jika item adalah Take Away, Paper Bag, Kantong, Packing, Ongkir, Delivery Fee, Biaya Layanan, atau Pajak bersama; false jika pesanan makanan/minuman personal',
      '    }',
      '  ]',
      '}',
      'Aturan penting:',
      '- Jangan masukkan baris Diskon, Promo, Voucher, atau Total ke dalam array items (masukkan Total akhir ke finalTotal).',
      '- Jika di struk tertulis harga baris untuk qty > 1 (misal 2x = Rp38.000), isi unitPrice = 19000 dan qty = 2.',
      '- Jika ada item "Take Away", "Biaya Bungkus", "Ongkir", masukkan ke items dengan isShared: true.',
    ].join('\n');

    const payloadBody = JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType,
                data: base64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    });

    let res: Response | null = null;
    // Retired (404), out of quota (429) or busy (503): the next model has its own quota
    for (const model of await discoverGeminiModels(cleanKey)) {
      res = await fetch(buildGeminiModelEndpoint(model, cleanKey), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: payloadBody,
      });
      if (res.status === 404) forgetGeminiModels();
      if (res.status !== 404 && res.status !== 429 && res.status !== 503) {
        break;
      }
    }

    if (!res || !res.ok) {
      const status = res?.status ?? 0;
      const detail = res ? await extractGoogleErrorDetail(res) : '';
      if (status === 400 || status === 401 || status === 403) {
        return {
          ok: false,
          message: detail
            ? `Gemini menolak permintaan (HTTP ${status}): ${detail}`
            : `Gemini API Key tidak valid atau belum aktif (HTTP ${status}). Coba tekan Tes Koneksi di Atur API Key.`,
        };
      }
      if (status === 429) {
        return {
          ok: false,
          message: detail
            ? `Kuota Gemini API penuh (HTTP 429): ${detail}`
            : 'Kuota sementara Gemini API penuh. Tunggu sebentar atau input item secara manual.',
        };
      }
      return {
        ok: false,
        message: detail
          ? `Gagal memindai struk (HTTP ${status}): ${detail}`
          : `Gagal memindai struk (HTTP ${status}).`,
      };
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawJsonText =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || '')
        .join('')
        .trim() || '';

    const cleaned = rawJsonText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();

    const parsed = JSON.parse(cleaned) as {
      merchant?: string;
      finalTotal?: number;
      items?: Array<{
        name?: string;
        qty?: number;
        unitPrice?: number;
        isShared?: boolean;
      }>;
    };

    const items = (Array.isArray(parsed.items) ? parsed.items : [])
      .filter((it) => it && typeof it.name === 'string' && Number(it.unitPrice) > 0)
      .map((it) => {
        const cleanName = String(it.name).trim();
        return {
          name: cleanName,
          qty: Math.max(1, Math.round(Number(it.qty) || 1)),
          unitPrice: Math.max(0, Math.round(Number(it.unitPrice) || 0)),
          isShared: Boolean(it.isShared) || looksLikeSharedFeeItem(cleanName),
        };
      });

    if (items.length === 0) {
      return {
        ok: false,
        message:
          'Tidak menemukan daftar item pada gambar tersebut. Coba gambar struk yang lebih jelas atau tambah manual.',
      };
    }

    const finalTotal = Math.max(0, Math.round(Number(parsed.finalTotal) || 0));

    return {
      ok: true,
      draft: {
        merchant: String(parsed.merchant || '').trim(),
        finalTotal,
        items,
      },
      message: `${items.length} item berhasil dibaca dari struk${finalTotal > 0 ? ` (Total akhir Rp${finalTotal.toLocaleString('id-ID')})` : ''}.`,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Gagal memindai gambar (${err.message}).`
          : 'Gagal memindai gambar struk.',
    };
  }
}
