import {
  looksLikeSharedFeeItem,
  type ParsedReceiptDraft,
} from './splitBill';

export const GEMINI_VISION_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

export interface ReceiptScanResult {
  ok: boolean;
  draft?: ParsedReceiptDraft;
  message: string;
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
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return {
      ok: false,
      message:
        'Masukkan Gemini API Key gratis dari Google AI Studio terlebih dahulu untuk scan screenshot otomatis.',
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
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

    const res = await fetch(GEMINI_VISION_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': cleanKey,
      },
      body: JSON.stringify({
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
      }),
    });

    if (!res.ok) {
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        return {
          ok: false,
          message:
            'Gemini API Key tidak valid atau belum aktif. Periksa kembali key dari Google AI Studio.',
        };
      }
      if (res.status === 429) {
        return {
          ok: false,
          message:
            'Kuota sementara Gemini API penuh. Tunggu sebentar atau input item secara manual.',
        };
      }
      return {
        ok: false,
        message: `Gagal memindai struk (HTTP ${res.status}).`,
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
