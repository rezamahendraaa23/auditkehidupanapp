import type { Category, SavingsGoal } from '../types/finance';
import type { AiTransactionDraft } from './financeAi';
import { addDaysIso, formatRupiah } from './date';
import { extractIndonesianAmount, parseIndonesianVoiceInput } from './voiceParser';

/**
 * Réka's instant path: "makan siang 20rb sama parkir 5rb" is turned into transactions
 * on the phone, with no AI call and no wait. Anything that looks like a question, or a
 * part without an amount, returns null so Réka's AI handles it instead.
 */

// Questions, plans, budgets, corrections and money that is not spending all go to the AI
const NOT_PLAIN_SPENDING =
  /\?|\b(berapa|apa|apakah|gimana|bagaimana|kenapa|mengapa|kapan|rekap|ringkas|ringkasan|cukup|sisa|bandingin|banding|bandingkan|analisis|analisa|saran|tips|boros|hemat|total|rata|laporan|cek|lihat|tunjukin|tolong|bisa|minggu|bulan|periode|tahun|mau|pengen|ingin|rencana|kalau|kalo|aman|boleh|nggak|ngga|enggak|gak|ga|tidak|jadi|batal|hapus|ganti|ubah|harusnya|seharusnya|budget|anggaran|batas|limit|set|atur|utang|hutang|piutang|pinjam|minjem|pinjem|transfer|tf|kirim|dibayarin|ditraktir|kembalian|refund)\b/i;

// Any other day than today or yesterday is left to the AI, which knows the calendar
const OTHER_DAY = /\b(tanggal|tgl|lalu|lusa|senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu|besok)\b/i;

// A comma inside a number ("9,5 juta") is not a separator
const SPLIT = /\s*(?:,(?!\d)|;|\bsama\b|\bdan\b|\bterus\b|\btrus\b|\bplus\b|\bjuga\b)\s*/i;

export function parseQuickExpenses(
  text: string,
  categories: Category[],
  goals: SavingsGoal[],
  defaultExpenseCategoryId: string,
  todayIso: string
): AiTransactionDraft[] | null {
  let rest = text.trim();
  if (!rest || rest.length > 160 || NOT_PLAIN_SPENDING.test(rest)) return null;

  let date = todayIso;
  if (/\bkemarin\b/i.test(rest)) date = addDaysIso(todayIso, -1);
  rest = rest.replace(/\b(kemarin|tadi\s+pagi|tadi\s+siang|tadi\s+sore|tadi\s+malam|tadi|barusan|hari\s+ini)\b/gi, ' ');
  if (OTHER_DAY.test(rest)) return null;
  // "kemarin makan 20rb hari ini parkir 5rb" mixes days: let the AI sort it out
  if (/\bkemarin\b/i.test(text) && /\b(hari\s+ini|tadi|barusan)\b/i.test(text)) return null;

  const parts = rest.split(SPLIT).map((p) => p.trim()).filter(Boolean);
  if (!parts.length || parts.length > 8) return null;

  const drafts: AiTransactionDraft[] = [];
  for (const part of parts) {
    const p = parseIndonesianVoiceInput(part, categories, goals, defaultExpenseCategoryId);
    // A part without its own amount means the sentence is not a plain list
    if (!(p.amount > 0)) return null;
    // Two amounts in one part ("makan 20rb parkir 5rb") would lose one: ask the AI
    if (extractIndonesianAmount(extractIndonesianAmount(part).strippedText).amount > 0) return null;
    const cat = categories.find((c) => c.id === p.categoryId);
    drafts.push({
      type: p.type,
      amount: p.amount,
      categoryId: p.categoryId,
      goalId: p.goalId,
      note: (p.note.replace(/[\s.,;:!-]+$/, '') || cat?.name || 'Pengeluaran').slice(0, 80),
      date,
    });
  }
  return drafts;
}

const QUIPS = [
  'Dompetmu cuma kelitikan dikit kok.',
  'Tercatat rapi, kayak buku kas emak-emak teladan.',
  'Kecil-kecil gini kalau dicatat, akhir bulan nggak kaget.',
  'Aman, Réka yang jagain angkanya.',
  'Sip, uang keluar tapi tetap ketahuan jejaknya.',
];

/** Réka's line for an instant note */
export function quickExpenseReply(drafts: AiTransactionDraft[]): string {
  const total = drafts.reduce((s, d) => s + d.amount, 0);
  const quip = QUIPS[Math.floor(Math.random() * QUIPS.length)];
  const what = drafts.length === 1 ? 'Satu catatan' : `${drafts.length} catatan`;
  return `${what} siap disimpan, total **${formatRupiah(total)}**. ${quip}`;
}
