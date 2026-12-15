import type { Category, TransactionType } from '../types/finance';
import { findCategoryByKeyword } from './voiceParser';

/**
 * Reads a payment notification from another app (QRIS, e-wallet, bank, SMS) into a
 * suggestion RÉKA can offer to record. Works on the text alone, so it covers any app:
 * an amount in Rupiah plus payment words, without promo, OTP or reminder wording.
 */

export interface PaymentNotice {
  id: string;
  pkg: string;
  app: string;
  title: string;
  text: string;
  postedAt: number;
}

export interface PaymentSuggestion {
  noticeId: string;
  type: Extract<TransactionType, 'expense' | 'income'>;
  amount: number;
  merchant: string;
  /** "QRIS" when the notification says so */
  method: string | null;
  app: string;
  categoryId: string;
  note: string;
  date: string;
}

// Kept in step with the pre-filter in PaymentNotificationService.java
// Never a finished payment, whatever else the text says
const NOT_PAID =
  /\b(kode otp|otp|kode verifikasi|jangan berikan|jatuh tempo|tagihan akan|segera bayar|menunggu pembayaran|belum dibayar|gagal|dibatalkan|ditolak)\b/i;
// Promo wording: noise only when nothing says the payment went through
// ("Kamu hemat Rp2.000" on a real receipt is fine)
const PROMO =
  /\b(promo|diskon|voucher|kupon|klaim|cashback|gratis|minimal|hingga|penawaran|hemat|dapatkan)\b|\bmin\.|\bs\.d\.|\bs\/d\b/i;
const COMPLETED = /\b(berhasil|sukses|lunas|telah dibayar|sudah dibayar)\b/i;
// "kredit" alone is a credit-card purchase, so only crediting phrases count as money in
const INCOMING =
  /\b(menerima|kamu terima|anda terima|diterima|dana masuk|uang masuk|saldo masuk|transfer masuk|dikreditkan|kredit ke rekening|refund|pengembalian dana|gaji)\b/i;
const OUTGOING =
  /\b(qris|bayar|membayar|pembayaran|dibayar|transaksi|pembelian|membeli|belanja|purchase|payment|paid|debit|tarik tunai|transfer ke|kirim ke|kirim uang|top ?up)\b/i;
// Moving money between your own wallets is not spending
const OWN_TRANSFER = /\b(top ?up|isi saldo)\b/i;

/** "Rp25.000", "Rp 1.250.000,00", "IDR 50,000" -> rupiah */
export function parseRupiah(raw: string): number {
  const m = raw.match(/(?:rp\.?|idr)\s?([0-9][0-9.,]*)/i);
  if (!m) return 0;
  let digits = m[1];
  // Cents after a comma ("25.000,00") or after a dot when commas group thousands ("50,000.00")
  if (/,\d{2}$/.test(digits) && digits.includes('.')) digits = digits.slice(0, -3);
  else if (/\.\d{2}$/.test(digits) && digits.includes(',')) digits = digits.slice(0, -3);
  else if (/[.,]\d{2}$/.test(digits) && !/[.,]\d{3}/.test(digits)) digits = digits.slice(0, -3);
  const n = Number(digits.replace(/[.,]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

/** Shop or person after "ke", "di", "pada", "merchant" or "dari" */
function findMerchant(text: string, incoming: boolean): string {
  const patterns = incoming
    ? [/\bdari\s+([^.,\n:;]{2,40})/i]
    : [
        /\bmerchant\s*:?\s+([^.,\n:;]{2,40})/i,
        /\b(?:ke|kepada)\s+([^.,\n:;]{2,40})/i,
        /\b(?:di|pada)\s+([^.,\n:;]{2,40})/i,
      ];
  for (const p of patterns) {
    const m = text.match(p);
    if (!m) continue;
    const name = m[1]
      .replace(/\b(sebesar|senilai|berhasil|telah|sudah|pada tanggal|tanggal|tgl|jam|pukul|via|menggunakan|dengan)\b.*$/i, '')
      .replace(/\b(rp\.?|idr)\s?[0-9][0-9.,]*/gi, '')
      .trim();
    if (name.length >= 2 && !/^\d+$/.test(name)) return name.replace(/\s+/g, ' ');
  }
  return '';
}

const titleCase = (s: string) =>
  s.toLowerCase().replace(/(^|\s)(\S)/g, (_m, sp: string, c: string) => sp + c.toUpperCase());

export function parsePaymentNotice(
  n: PaymentNotice,
  categories: Category[],
  defaultExpenseCategoryId: string,
  toIsoDate: (ms: number) => string
): PaymentSuggestion | null {
  const all = `${n.title} ${n.text}`.replace(/\s+/g, ' ').trim();
  if (NOT_PAID.test(all) || OWN_TRANSFER.test(all)) return null;
  if (PROMO.test(all) && !COMPLETED.test(all)) return null;
  const amount = parseRupiah(all);
  if (!(amount > 0)) return null;
  // "Transfer ke rekening Anda ... diterima" is money in; "transfer ke Budi" is money out
  const toSelf = /\b(ke|kepada)\s+rekening\s+(anda|kamu)\b/i.test(all);
  const incoming = INCOMING.test(all) && (toSelf || !/\b(ke|kepada)\s/i.test(all.replace(/dari\s.*$/i, '')));
  if (!incoming && !OUTGOING.test(all)) return null;

  const method = /\bqris\b/i.test(all) ? 'QRIS' : null;
  const merchant = titleCase(findMerchant(all, incoming));
  const live = categories.filter((c) => !c.deletedAt);
  const kind = incoming ? 'income' : 'expense';
  const match = findCategoryByKeyword(`${merchant} ${all}`, live, kind);
  const fallback =
    kind === 'expense'
      ? live.find((c) => c.id === defaultExpenseCategoryId && c.kind === 'expense') ?? live.find((c) => c.kind === 'expense')
      : live.find((c) => c.kind === 'income' && !c.isSalaryTrigger) ?? live.find((c) => c.kind === 'income');
  const category = match?.category ?? fallback;
  if (!category) return null;

  const what = merchant || (method ? `Pembayaran ${method}` : incoming ? 'Dana masuk' : 'Pembayaran');
  return {
    noticeId: n.id,
    type: kind,
    amount,
    merchant,
    method,
    app: n.app,
    categoryId: category.id,
    note: `${what}${method && merchant ? ' (QRIS)' : ''}`.slice(0, 80),
    date: toIsoDate(n.postedAt || Date.now()),
  };
}
