import { Capacitor, registerPlugin } from '@capacitor/core';
import {
  looksLikeSharedFeeItem,
  type ParsedReceiptDraft,
} from './splitBill';
import type { ReceiptScanResult } from './receiptScanner';

export interface OcrLineBox {
  text: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface NativeReceiptOcrResponse {
  text: string;
  width: number;
  height: number;
  lines: OcrLineBox[];
}

interface ReceiptOcrPluginApi {
  recognizeImage(options: { base64: string }): Promise<NativeReceiptOcrResponse>;
}

const ReceiptOcrNative = registerPlugin<ReceiptOcrPluginApi>('ReceiptOcr');

export function supportsNativeReceiptOcr(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

async function prepareImageBase64ForOcr(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const img = new Image();
      img.onerror = () => {
        const comma = dataUrl.indexOf(',');
        resolve(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl);
      };
      img.onload = () => {
        const maxDim = 1800;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const comma = dataUrl.indexOf(',');
          resolve(comma >= 0 ? dataUrl.slice(comma + 1) : dataUrl);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const jpegUrl = canvas.toDataURL('image/jpeg', 0.92);
        const comma = jpegUrl.indexOf(',');
        resolve(comma >= 0 ? jpegUrl.slice(comma + 1) : jpegUrl);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Clusters ML Kit line bounding boxes into visual horizontal rows so left item
 * columns and right price columns merge into single logical lines.
 */
export function groupOcrLinesIntoRows(lines: OcrLineBox[]): string[] {
  const clean = lines
    .map((l) => ({
      ...l,
      text: String(l.text ?? '').trim(),
      cy: (l.top + l.bottom) / 2,
      h: Math.max(8, l.bottom - l.top),
    }))
    .filter((l) => l.text.length > 0);

  if (clean.length === 0) return [];

  const avgH = clean.reduce((acc, l) => acc + l.h, 0) / clean.length;
  const rowTolerance = Math.max(10, avgH * 0.62);

  clean.sort((a, b) => a.cy - b.cy || a.left - b.left);

  const clusters: Array<{ cy: number; items: typeof clean }> = [];
  for (const item of clean) {
    let placed = false;
    for (let i = clusters.length - 1; i >= 0; i -= 1) {
      const cluster = clusters[i];
      if (Math.abs(item.cy - cluster.cy) <= rowTolerance) {
        cluster.items.push(item);
        cluster.cy =
          cluster.items.reduce((sum, x) => sum + x.cy, 0) / cluster.items.length;
        placed = true;
        break;
      }
    }
    if (!placed) {
      clusters.push({ cy: item.cy, items: [item] });
    }
  }

  clusters.sort((a, b) => a.cy - b.cy);

  return clusters.map((cluster) => {
    cluster.items.sort((a, b) => a.left - b.left);
    return cluster.items.map((x) => x.text).join('  ');
  });
}

const NON_MERCHANT_PATTERNS = [
  /^\d{1,2}[:.]\d{2}(\s*(wib|wita|wit|am|pm))?$/i,
  /^(5g|4g|lte|vo\s*lte|wifi|wi-fi)$/i,
  /^(delivery|pick\s*up|pickup|dine\s*in|pesanan|order|orders)$/i,
  /^(detail|rincian|ringkasan)\s+(pesanan|pembayaran|transaksi|order)/i,
  /^(pesanan|order)\s*(selesai|diproses|id|no|#)/i,
  /^(gofood|grabfood|shopeefood|tokopedia|gojek|grab|shopee)$/i,
  /^(struk|nota|receipt|invoice|bill|kasir|cashier|tanggal|date|waktu|time)/i,
  /^(lihat semua|see all|all price|harga sudah termasuk)/i,
  /\btotal\s+\d+\s+items?\b/i,
  /^\d[\d\s\-/.,:%]+$/,
];

const MODIFIER_LINE_PATTERNS = [
  /^(normal|less|no|extra|more)\s+(ice|sugar|es|gula|milk|susu|sweet|shot)/i,
  /^(hot|iced|dingin|panas|hangat|regular|large|medium|small)$/i,
  /^(tanpa\s+(es|gula|sambal|sayur)|tidak\s+pedas|sedang|pedas)$/i,
];

const PAYMENT_METHOD_KEYWORDS = [
  'gopay',
  'ovo',
  'dana',
  'shopeepay',
  'qris',
  'blu by bca',
  'bca digital',
  'kartu debit',
  'kartu kredit',
  'bca',
  'mandiri',
  'bni',
  'bri',
  'seabank',
  'jago',
  'linkaja',
  'jenius',
  'tunai',
  'cash',
];

const IGNORE_SUMMARY_KEYWORDS = [
  'subtotal',
  'sub total',
  'sub-total',
  'total harga',
  'total pesanan',
  'total menu',
  'total item',
  'total qty',
  'total diskon',
  'total promo',
  'total hemat',
  'diskon',
  'discount',
  'promo',
  'voucher',
  'potongan',
  'hemat',
  'cashback',
  'koin',
  'coins',
  'poin',
  'point',
  'kembali',
  'kembalian',
  'change',
  'dibayar dengan',
  'metode pembayaran',
  'pembayaran via',
  'terima kasih',
  'thank you',
  'no. pesanan',
  'no pesanan',
  'order id',
  'transaksi id',
  'no. transaksi',
  'lihat semua',
  'all price are inclusive',
  ...PAYMENT_METHOD_KEYWORDS,
];

const FINAL_TOTAL_KEYWORDS = [
  'total pembayaran',
  'total bayar',
  'grand total',
  'total dibayar',
  'jumlah bayar',
  'total tagihan',
  'total belanja',
  'total akhir',
  'total transaksi',
  'net total',
  'total nett',
  'jumlah total',
];

interface ExtractedPriceToken {
  amount: number;
  negative: boolean;
  explicitCurrencyOrSep: boolean;
  startIndex: number;
  endIndex: number;
}

function parseSingleRupiahToken(raw: string): number {
  let s = raw.trim().toLowerCase();
  s = s.replace(/^(rp\.?|idr)\s*/i, '');
  // Fix common OCR letter-digit confusions inside numeric price tokens
  s = s.replace(/[oO]/g, '0').replace(/[lI]/g, '1');
  // Strip trailing decimal cents like ",00" or ".00"
  s = s.replace(/[.,]00$/, '');
  if (s.endsWith('rb') || s.endsWith('ribu')) {
    const n = Number(s.replace(/ribu|rb/g, '').replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) : 0;
  }
  const digitsOnly = s.replace(/[.,\s]/g, '');
  if (!/^\d+$/.test(digitsOnly)) return 0;
  const val = Number(digitsOnly);
  if (!Number.isFinite(val) || val < 100 || val > 50_000_000) return 0;
  return Math.round(val);
}

function extractPriceTokens(line: string): ExtractedPriceToken[] {
  const results: ExtractedPriceToken[] = [];
  // Matches: "-Rp 15.000", "(15.000)", "Rp25.000", "25.000", "25,000", "25rb", "19.000,00"
  const regex =
    /(\(?-?\s*(?:(?:rp\.?|idr)\s*)?(?:\d{1,3}(?:[.,]\d{3})+(?:[.,]00)?|\d{4,7}|\d+(?:[.,]\d)?\s*(?:rb|ribu))\)?)/gi;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(line)) !== null) {
    const full = match[1];
    const trimmed = full.trim();
    const explicitCurrencyOrSep =
      /(rp\.?|idr|rb|ribu)/i.test(trimmed) || /\d[.,]\d{3}/.test(trimmed);

    // Avoid treating SKU numbers inside item names (like "Take Away 3 - 2000") or
    // long transaction IDs ("Transaksi ID 351310348-1796785411") as prices.
    if (!explicitCurrencyOrSep) {
      const charBefore = match.index > 0 ? line[match.index - 1] : ' ';
      if (/[a-zA-Z0-9-]/.test(charBefore)) continue;
      if (trimmed.startsWith('-')) continue;
    }

    const negative = trimmed.startsWith('-') || trimmed.startsWith('(');
    const cleaned = full.replace(/[()\-]/g, '').trim();
    const amount = parseSingleRupiahToken(cleaned);
    if (amount >= 500) {
      results.push({
        amount,
        negative,
        explicitCurrencyOrSep,
        startIndex: match.index,
        endIndex: match.index + full.length,
      });
    }
  }
  return results;
}

function isFinalTotalRow(lower: string): boolean {
  if (
    lower.includes('subtotal') ||
    lower.includes('sub total') ||
    lower.includes('sub-total') ||
    lower.includes('total harga') ||
    lower.includes('total pesanan') ||
    lower.includes('total menu') ||
    lower.includes('total item') ||
    lower.includes('total qty') ||
    lower.includes('total diskon') ||
    lower.includes('total promo') ||
    lower.includes('total hemat') ||
    /total\s+\d+\s+items?/i.test(lower)
  ) {
    return false;
  }
  if (FINAL_TOTAL_KEYWORDS.some((kw) => lower.includes(kw))) return true;
  return /(^|\s)total(\s|$|:|-)/i.test(lower);
}

function isPaymentMethodRow(lower: string): boolean {
  return PAYMENT_METHOD_KEYWORDS.some((kw) => lower.includes(kw));
}

function isIgnoredSummaryRow(lower: string): boolean {
  return IGNORE_SUMMARY_KEYWORDS.some((kw) => lower.includes(kw));
}

function isModifierSubline(line: string): boolean {
  return MODIFIER_LINE_PATTERNS.some((re) => re.test(line.trim()));
}

function looksLikeMerchantHeader(line: string): boolean {
  if (line.length < 3 || line.length > 48) return false;
  if (!/[a-zA-Z]{2,}/.test(line)) return false;
  if (NON_MERCHANT_PATTERNS.some((re) => re.test(line))) return false;
  if (isIgnoredSummaryRow(line.toLowerCase())) return false;
  if (looksLikeSharedFeeItem(line)) return false;
  if (isModifierSubline(line)) return false;
  return true;
}

function buildItemNameFromPendingLines(pending: string[]): string {
  if (pending.length === 0) return '';
  const mainLines = pending.filter((l) => !isModifierSubline(l));
  const chosen = mainLines.length > 0 ? mainLines : pending;
  // Join wrapped title lines (max 2 lines) cleanly
  return chosen.slice(0, 2).join(' ').replace(/\s+/g, ' ').trim();
}

function parseQtyAndName(rawName: string): { qty: number; name: string } {
  let clean = rawName
    .replace(/^[-•*·|]+\s*/, '')
    .replace(/[-:•|@]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Leading "2x Menu" or "2 x Menu" or "x2 Menu"
  const leadX = clean.match(/^(\d{1,2})\s*[xX×]\s+(.+)$/);
  if (leadX) {
    return { qty: Math.max(1, Number(leadX[1])), name: leadX[2].trim() };
  }
  const leadNum = clean.match(/^(\d{1,2})\s+([a-zA-Z].{2,})$/);
  if (leadNum) {
    const q = Number(leadNum[1]);
    if (q >= 1 && q <= 25) {
      return { qty: q, name: leadNum[2].trim() };
    }
  }

  // Trailing "Menu 2x" or "Menu (2x)" or "Menu x2"
  const trailX = clean.match(/^(.+?)\s*\(?[xX×]?\s*(\d{1,2})\s*[xX×]?\)?$/);
  if (trailX && /[xX×]/.test(clean.slice(trailX[1].length))) {
    const q = Number(trailX[2]);
    if (q >= 1 && q <= 25 && trailX[1].trim().length >= 2) {
      return { qty: q, name: trailX[1].trim() };
    }
  }

  // Remove stray trailing "2 x" left when unitPrice was stripped
  clean = clean.replace(/\s+\d{1,2}\s*[xX×@]$/, '').trim();
  return { qty: 1, name: clean };
}

/**
 * Parses Indonesian receipt rows (from ML Kit spatial rows or raw text) into a
 * structured ParsedReceiptDraft ready for SplitBillPanel.
 */
export function parseReceiptOcrRows(rows: string[]): ParsedReceiptDraft {
  let merchant = '';
  let finalTotal = 0;
  let strongFinalTotalFound = false;
  let expectingFinalTotalNext = false;
  let inPaymentSection = false;
  const items: ParsedReceiptDraft['items'] = [];

  let pendingNameLines: string[] = [];

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i].trim();
    if (!row) continue;
    const lower = row.toLowerCase();

    if (
      lower.includes('detail pembayaran') ||
      lower.includes('rincian pembayaran') ||
      lower.includes('ringkasan pembayaran')
    ) {
      inPaymentSection = true;
      pendingNameLines = [];
      continue;
    }

    const tokens = extractPriceTokens(row);

    // No price on this row: check if it's a "Total" header above the amount,
    // a merchant title, or part of a multi-line menu item name.
    if (tokens.length === 0) {
      if (isFinalTotalRow(lower)) {
        expectingFinalTotalNext = true;
        pendingNameLines = [];
        continue;
      }
      if (
        !inPaymentSection &&
        !merchant &&
        i < 4 &&
        looksLikeMerchantHeader(row) &&
        !row.toLowerCase().includes('pesanan')
      ) {
        // Peek ahead: if the next 1-3 lines have a standalone price, this line is actually the first menu item!
        const nextRows = rows.slice(i + 1, i + 4);
        const looksLikeFirstMenuItem = nextRows.some((nr) => {
          const nt = extractPriceTokens(nr);
          return nt.length > 0 && nr.slice(0, nt[0].startIndex).trim() === '';
        });
        if (!looksLikeFirstMenuItem) {
          merchant = row;
          continue;
        }
      }
      if (
        !inPaymentSection &&
        row.length >= 2 &&
        row.length <= 64 &&
        /[a-zA-Z]{2,}/.test(row) &&
        !isIgnoredSummaryRow(lower) &&
        !NON_MERCHANT_PATTERNS.some((re) => re.test(row))
      ) {
        pendingNameLines.push(row);
      }
      continue;
    }

    // Pick rightmost non-negative price (handles strikethrough "45.000  32.000")
    const rightToken = tokens[tokens.length - 1];

    // If the previous row was a "Total" label with no number (e.g. Kopi Kenangan:
    // "Transaksi ID ... Total" followed by "blu by BCA Digital Rp90.200"),
    // capture this row's price as the authoritative finalTotal!
    if (expectingFinalTotalNext && !rightToken.negative) {
      finalTotal = rightToken.amount;
      strongFinalTotalFound = true;
      expectingFinalTotalNext = false;
      pendingNameLines = [];
      continue;
    }

    // Inside "Detail Pembayaran", a payment-method line with an amount (like "blu by BCA Digital Rp90.200")
    // represents the final paid amount if no stronger total was captured yet.
    if (inPaymentSection && isPaymentMethodRow(lower) && !rightToken.negative) {
      if (!strongFinalTotalFound) {
        finalTotal = rightToken.amount;
        strongFinalTotalFound = true;
      }
      pendingNameLines = [];
      continue;
    }

    // Skip explicit negative discount rows
    if (rightToken.negative) {
      pendingNameLines = [];
      continue;
    }

    if (isFinalTotalRow(lower)) {
      const isStrong = FINAL_TOTAL_KEYWORDS.some((kw) => lower.includes(kw));
      if (isStrong || !strongFinalTotalFound) {
        finalTotal = rightToken.amount;
        if (isStrong) strongFinalTotalFound = true;
      }
      pendingNameLines = [];
      continue;
    }

    if (isIgnoredSummaryRow(lower)) {
      pendingNameLines = [];
      continue;
    }

    // Check for inline "2 x 19.000  38.000" pattern
    const beforeLastPrice = row.slice(0, rightToken.startIndex).trim();
    const inlineCalc = beforeLastPrice.match(
      /^(.*?)\b(\d{1,2})\s*[xX×@]\s*(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d{4,6})\s*$/i
    );

    if (inlineCalc) {
      const qty = Math.max(1, Number(inlineCalc[2]));
      const unitPrice = parseSingleRupiahToken(inlineCalc[3]);
      let itemName = inlineCalc[1].trim();
      if (!itemName && pendingNameLines.length > 0) {
        itemName = buildItemNameFromPendingLines(pendingNameLines);
      }
      pendingNameLines = [];

      if (itemName && unitPrice > 0) {
        items.push({
          name: itemName.replace(/[-:•|]+$/, '').trim(),
          qty,
          unitPrice,
          isShared: looksLikeSharedFeeItem(itemName),
        });
        continue;
      }
    }

    // Standard row: strip all price tokens from the right to isolate item name
    const firstPriceIdx = tokens[0].startIndex;
    let nameCandidate = row.slice(0, firstPriceIdx).trim();
    const afterLastPrice = row.slice(rightToken.endIndex).trim();

    // Check for trailing qty after the price, e.g. "Rp19.000   1 x" or "Rp23.000  2x"
    const trailingQtyMatch = afterLastPrice.match(/^(\d{1,2})\s*[xX×]$/);
    const trailingQty = trailingQtyMatch ? Math.max(1, Number(trailingQtyMatch[1])) : 0;

    if (!nameCandidate && pendingNameLines.length > 0) {
      nameCandidate = buildItemNameFromPendingLines(pendingNameLines);
    }
    pendingNameLines = [];

    if (!nameCandidate || !/[a-zA-Z]{2,}/.test(nameCandidate)) {
      continue;
    }

    // Skip if nameCandidate itself is a summary/payment noise label
    if (isIgnoredSummaryRow(nameCandidate.toLowerCase())) {
      continue;
    }

    const parsed = parseQtyAndName(nameCandidate);
    const qty = trailingQty > 0 ? trailingQty : parsed.qty;
    const name = parsed.name;
    if (!name || name.length < 2) continue;

    const lineTotal = rightToken.amount;
    // In "Rp19.000  1 x" or "Rp19.000  2 x" layouts where price is on the left,
    // lineTotal is unit price if trailingQty > 1? Usually apps show unit or line total;
    // if trailingQty === 1, unitPrice === lineTotal cleanly.
    const unitPrice =
      trailingQty > 0
        ? trailingQty === 1
          ? lineTotal
          : Math.round(lineTotal / trailingQty)
        : qty > 1 && lineTotal >= qty * 500
          ? Math.round(lineTotal / qty)
          : lineTotal;

    items.push({
      name,
      qty,
      unitPrice,
      isShared: looksLikeSharedFeeItem(name),
    });
  }

  if (finalTotal <= 0 && items.length > 0) {
    finalTotal = items.reduce((sum, it) => sum + it.unitPrice * it.qty, 0);
  }

  return {
    merchant: merchant || 'Pesanan Struk',
    finalTotal,
    items,
  };
}

export function parseReceiptOcrResponse(
  response: NativeReceiptOcrResponse
): ParsedReceiptDraft {
  const rows =
    Array.isArray(response.lines) && response.lines.length > 0
      ? groupOcrLinesIntoRows(response.lines)
      : String(response.text ?? '')
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
  return parseReceiptOcrRows(rows);
}

/**
 * Runs on-device ML Kit OCR on Android and parses the detected text into a
 * Split Bill draft — 100% offline, zero API key required.
 */
export async function scanReceiptWithOnDeviceOcr(
  file: File
): Promise<ReceiptScanResult> {
  if (!supportsNativeReceiptOcr()) {
    return {
      ok: false,
      message:
        'OCR offline berjalan langsung di aplikasi Android. Di browser PC, gunakan Isi Manual atau Gemini AI opsional.',
    };
  }

  try {
    const base64 = await prepareImageBase64ForOcr(file);
    const ocrRes = await ReceiptOcrNative.recognizeImage({ base64 });
    const draft = parseReceiptOcrResponse(ocrRes);

    if (draft.items.length === 0) {
      return {
        ok: false,
        message:
          'Teks struk belum terbaca jelas. Coba crop bagian daftar menu dan total harga, lalu unggah lagi.',
      };
    }

    return {
      ok: true,
      draft,
      message: `OCR berhasil membaca ${draft.items.length} item secara offline.`,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `OCR gagal membaca struk: ${err.message}`
          : 'OCR gagal memproses gambar struk.',
    };
  }
}
