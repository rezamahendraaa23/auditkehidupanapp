import type {
  Category,
  DatabaseState,
  PeriodSummary,
  Transaction,
  TransactionType,
} from '../types/finance';
import type { BillPeriodStatus, GoalProgress } from './analytics';
import { addDaysIso, formatFullDateId, formatRupiah, parseIsoDate } from './date';
import { sanitizeGeminiApiKey } from './receiptScanner';
import { askGroqJson, sanitizeGroqApiKey } from './groqAi';
import { discoverGeminiModels, forgetGeminiModels } from './geminiModels';
import { findCategoryByKeyword } from './voiceParser';
import { SYS_UNTRACKED_ID } from './periodClose';

/**
 * "Tanya AI" mode: one Gemini call per message. The user's money data goes along as a
 * compact text summary; the answer comes back as JSON so a voice note can both be
 * transcribed and turned into transactions to confirm, in a single request.
 */

// Models come from Google's live list (see geminiModels). A model that is missing (404),
// out of free quota (429) or overloaded (503) hands over to the next one: each model has
// its own free-tier quota.
const ASK_TIMEOUT_MS = 30_000;

/** Keep thinking short so answers come fast and fit in the output budget */
export function thinkingConfigFor(model: string): Record<string, unknown> | null {
  if (/^gemini-2\.5-flash/.test(model)) return { thinkingBudget: 512 };
  if (/^gemini-[3-9]/.test(model)) return { thinkingLevel: 'low' };
  return null;
}

export interface AiChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface AiTransactionDraft {
  type: TransactionType;
  amount: number;
  categoryId: string;
  goalId: string | null;
  note: string;
  date: string;
}

/** Optional pictures of an answer, drawn by the app instead of plain text */
export interface AiVisuals {
  highlights?: Array<{ label: string; value: string; tone: 'good' | 'bad' | 'neutral' }>;
  breakdown?: { title: string; items: Array<{ label: string; amount: number }> };
  table?: { title: string; columns: string[]; rows: string[][] };
}

export interface AiAnswer {
  ok: boolean;
  /** What the user said, when the message was a voice note */
  transcript: string;
  reply: string;
  visuals?: AiVisuals;
  /** Unchecked model output: pass through normalizeAiTransactions before use */
  rawTransactions: unknown[];
  model?: string;
  error?: string;
}

export interface FinanceContextInput {
  state: DatabaseState;
  todayIso: string;
  periods: PeriodSummary[];
  selectedSummary: PeriodSummary | undefined;
  activeBills: BillPeriodStatus[];
  goalsProgress: GoalProgress[];
  /** The typed question, to look up older records whose note matches it */
  question?: string;
}

// Words that say what is being asked, not what was bought
const QUESTION_WORDS = new Set(
  ('kapan terakhir kali berapa total biaya bayar beli belanja aku saya gua gue gw kamu dong deh ' +
    'yang untuk buat ada sudah udah pernah tadi kemarin bulan minggu tahun hari ini itu lalu dan ' +
    'atau dari ke di pada dengan juga sih nih ya apa siapa mana gimana bagaimana kok lagi cek ' +
    'tolong coba lihat liat tahu tau habis keluar pengeluaran pemasukan catatan transaksi rupiah')
    .split(' ')
);

function noteWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !QUESTION_WORDS.has(w));
}

/**
 * Lets Réka answer "kapan terakhir bekam?" from the whole history, not only the latest
 * records: every distinct note with its last date, how often and how much, plus the
 * records whose note or category matches the words of the question.
 */
export function buildNoteLookup(
  transactions: Transaction[],
  categories: Category[],
  question?: string
): string {
  const live = transactions.filter((t) => !t.deletedAt && String(t.note ?? '').trim());
  if (live.length === 0) return '';
  const catName = (id: string) => categories.find((c) => c.id === id)?.name ?? id;
  const lines: string[] = [];

  const index = new Map<string, { note: string; last: string; first: string; count: number; total: number; cat: string }>();
  for (const t of live) {
    const note = String(t.note).replace(/\s+/g, ' ').trim().slice(0, 40);
    const key = `${t.type}|${note.toLowerCase()}`;
    const row = index.get(key);
    if (!row) {
      index.set(key, { note, last: t.date, first: t.date, count: 1, total: t.amount, cat: catName(t.categoryId) });
    } else {
      row.count += 1;
      row.total += t.amount;
      if (t.date > row.last) row.last = t.date;
      if (t.date < row.first) row.first = t.date;
    }
  }
  const rows = [...index.values()].sort((a, b) => b.last.localeCompare(a.last)).slice(0, 120);
  lines.push('');
  lines.push('## Semua catatan (catatan | kategori | terakhir | pertama | berapa kali | total), dari seluruh riwayat');
  for (const r of rows) {
    lines.push(`${r.note} | ${r.cat} | ${r.last} | ${r.first} | ${r.count}x | ${rp(r.total)}`);
  }

  const words = question ? noteWords(question) : [];
  if (words.length > 0) {
    const matches = live
      .filter((t) => {
        const hay = `${String(t.note).toLowerCase()} ${catName(t.categoryId).toLowerCase()}`;
        return words.some((w) => hay.includes(w));
      })
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 30);
    if (matches.length > 0) {
      lines.push('');
      lines.push(`## Catatan yang cocok dengan pertanyaan (${words.join(', ')}), terbaru dulu`);
      for (const t of matches) {
        lines.push(`${t.date} | ${t.type} | ${catName(t.categoryId)} | ${rp(t.amount)} | ${String(t.note).replace(/\s+/g, ' ').slice(0, 60)}`);
      }
    }
  }
  return lines.join('\n');
}

const rp = (n: number) => formatRupiah(n);

function categoryLine(c: Category): string {
  return `${c.id} | ${c.kind === 'income' ? 'pemasukan' : 'pengeluaran'} | ${c.name}`;
}

/** Plain-text snapshot of the user's finances that the model answers from. */
export function buildFinanceContext(input: FinanceContextInput): string {
  const { state, todayIso, periods, selectedSummary, activeBills, goalsProgress } = input;
  const catById = new Map(state.categories.map((c) => [c.id, c]));
  const active = periods.find((p) => p.period.isActive) ?? periods[periods.length - 1];
  const lines: string[] = [];

  const dow = parseIsoDate(todayIso).getDay();
  const weekStart = addDaysIso(todayIso, -((dow + 6) % 7));
  lines.push(
    `Hari ini: ${formatFullDateId(todayIso)} (${todayIso}). "Minggu ini" = ${weekStart} s/d ${todayIso} (minggu mulai Senin); "bulan ini" = bulan kalender berjalan. Mata uang: Rupiah.`
  );
  lines.push(
    `Gajian biasanya tanggal ${state.settings.defaultPayday}. Target tabungan ${state.settings.savingsTargetPercent}% dari pemasukan.`
  );

  const describePeriod = (s: PeriodSummary, title: string) => {
    lines.push('');
    lines.push(`## ${title}: ${s.period.label} (${s.period.startDate} s/d ${s.period.endDate})`);
    lines.push(
      `Hari ke-${s.period.elapsedDays} dari ${s.period.totalDays}, sisa ${s.period.remainingDays} hari. Gajian berikutnya kira-kira ${s.period.nextEstimatedPayday}.`
    );
    lines.push(
      `Pemasukan ${rp(s.totalIncome)} (gaji ${rp(s.salaryIncome)}, lain ${rp(s.extraIncome)}). Pengeluaran ${rp(s.totalExpense)}. Ditabung ${rp(s.totalSavings)}. Sisa uang ${rp(s.remainingBalance)}.`
    );
    if (s.adjustmentIncome > 0) {
      lines.push(
        `Ada ${rp(s.adjustmentIncome)} dari sisa periode lalu atau selisih saldo lebih. Ini bukan pemasukan baru (tidak dihitung di pemasukan, rasio, atau target tabungan), tapi sudah termasuk di sisa uang.`
      );
    }
    const untracked = s.transactions
      .filter((t) => !t.deletedAt && t.type === 'expense' && t.categoryId === SYS_UNTRACKED_ID)
      .reduce((acc, t) => acc + t.amount, 0);
    if (untracked > 0) {
      lines.push(
        `Uang lolos tanpa catatan (kategori "Tidak tercatat", ketahuan saat pengguna mencocokkan saldo aktual): ${rp(untracked)}. Sudah termasuk di pengeluaran.`
      );
    }
    lines.push(
      `Rasio pengeluaran ${s.expenseRatioPercent.toFixed(0)}%, tingkat tabungan ${s.savingsRatePercent.toFixed(0)}% (kurang ${rp(s.savingsGapAmount)} dari target ${rp(s.savingsTargetAmount)}).`
    );
    lines.push(
      `Aman dibelanjakan per hari ${rp(s.dailySafeSpend)}; rata-rata belanja per hari ${rp(s.dailyAverageSpend)}; ideal ${rp(s.idealDailySpend)}; laju: ${s.pacingStatus}.`
    );
    const cats = s.categories.filter((c) => c.spent > 0 || c.limit !== null);
    if (cats.length) {
      lines.push('Anggaran per kategori (nama: terpakai / batas, sisa, status, periode lalu):');
      for (const c of cats) {
        const limit = c.limit === null ? 'tanpa batas' : rp(c.limit);
        const remaining = c.remaining === null ? '-' : rp(c.remaining);
        lines.push(
          `- ${c.category.name}: ${rp(c.spent)} / ${limit}, sisa ${remaining}, ${c.status}, ${c.transactionCount} trx, periode lalu ${rp(c.previousSpent)}`
        );
      }
    }
  };

  if (active) describePeriod(active, 'Periode gajian berjalan');
  if (selectedSummary && active && selectedSummary.period.id !== active.period.id) {
    describePeriod(selectedSummary, 'Periode yang sedang dilihat di aplikasi');
  }

  const history = periods.filter((p) => p !== active).slice(-6);
  if (history.length) {
    lines.push('');
    lines.push('## Periode sebelumnya (label: pemasukan / pengeluaran / tabungan / sisa)');
    for (const p of history) {
      lines.push(
        `- ${p.period.label}: ${rp(p.totalIncome)} / ${rp(p.totalExpense)} / ${rp(p.totalSavings)} / ${rp(p.remainingBalance)}`
      );
    }
  }

  if (activeBills.length) {
    lines.push('');
    lines.push('## Tagihan rutin periode ini');
    for (const b of activeBills) {
      lines.push(
        `- ${b.bill.name} ${rp(b.bill.amount)}, jatuh tempo ${b.dueDate}, ${b.isPaid ? 'sudah dibayar' : `belum dibayar (${b.daysUntilDue} hari lagi)`}`
      );
    }
  }

  if (goalsProgress.length) {
    lines.push('');
    lines.push('## Target tabungan (id | nama: terkumpul / target)');
    for (const g of goalsProgress) {
      lines.push(
        `- ${g.goal.id} | ${g.goal.name}: ${rp(g.totalSaved)} / ${rp(g.goal.targetAmount)} (${g.percent.toFixed(0)}%)${g.goal.targetDate ? `, tenggat ${g.goal.targetDate}` : ''}`
      );
    }
  }

  lines.push('');
  lines.push('## Kategori (id | jenis | nama)');
  for (const c of state.categories) {
    if (!c.deletedAt) lines.push(categoryLine(c));
  }

  // Pre-summed numbers instead of hundreds of raw rows: the model answers faster and
  // its cards come straight from these totals
  const live = state.transactions.filter((t) => !t.deletedAt);
  const catName = (t: { categoryId: string; type: string }) =>
    catById.get(t.categoryId)?.name ?? (t.type === 'saving' ? 'Tabungan' : 'Lainnya');
  const expensesBetween = (from: string, to: string) =>
    live.filter((t) => t.type === 'expense' && t.date >= from && t.date <= to);
  const byCategory = (txs: typeof live) => {
    const m = new Map<string, number>();
    for (const t of txs) m.set(catName(t), (m.get(catName(t)) ?? 0) + t.amount);
    return [...m.entries()].sort((x, y) => y[1] - x[1]);
  };
  const sum = (txs: typeof live) => txs.reduce((acc, t) => acc + t.amount, 0);
  const DAY = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

  const lastWeekStart = addDaysIso(weekStart, -7);
  const lastWeekSameDay = addDaysIso(todayIso, -7);
  const thisWeek = expensesBetween(weekStart, todayIso);
  const lastWeekSoFar = expensesBetween(lastWeekStart, lastWeekSameDay);
  const lastWeekFull = expensesBetween(lastWeekStart, addDaysIso(weekStart, -1));
  const monthStart = `${todayIso.slice(0, 7)}-01`;
  const prevMonthEnd = addDaysIso(monthStart, -1);
  const prevMonthStart = `${prevMonthEnd.slice(0, 7)}-01`;
  const thisMonth = expensesBetween(monthStart, todayIso);
  const prevMonth = expensesBetween(prevMonthStart, prevMonthEnd);
  lines.push('');
  lines.push('## Pengeluaran per bulan kalender');
  lines.push(
    `Bulan ini (${monthStart} s/d ${todayIso}): ${rp(sum(thisMonth))}. Per kategori: ${byCategory(thisMonth).map(([k, v]) => `${k} ${rp(v)}`).join(', ') || '-'}`
  );
  lines.push(
    `Bulan lalu (${prevMonthStart} s/d ${prevMonthEnd}): ${rp(sum(prevMonth))}. Per kategori: ${byCategory(prevMonth).map(([k, v]) => `${k} ${rp(v)}`).join(', ') || '-'}`
  );

  const untrackedIn = (txs: typeof live) =>
    sum(txs.filter((t) => t.categoryId === SYS_UNTRACKED_ID));
  const untrackedThisMonth = untrackedIn(thisMonth);
  const untrackedPrevMonth = untrackedIn(prevMonth);
  if (untrackedThisMonth > 0 || untrackedPrevMonth > 0) {
    lines.push(
      `Uang tidak tercatat (selisih saat cocokkan saldo): bulan ini ${rp(untrackedThisMonth)}, bulan lalu ${rp(untrackedPrevMonth)}. Kalau rekap, sebut misalnya "bulan ini ${rp(untrackedThisMonth)} lolos tanpa catatan" dan ajak lebih rajin mencatat, tanpa menghakimi.`
    );
  }

  lines.push('');
  lines.push('## Pengeluaran mingguan');
  lines.push(
    `Minggu ini (${weekStart} s/d ${todayIso}): ${rp(sum(thisWeek))}, ${thisWeek.length} trx. Per kategori: ${byCategory(thisWeek).map(([k, v]) => `${k} ${rp(v)}`).join(', ') || '-'}`
  );
  lines.push(
    `Minggu lalu di hari yang sama (${lastWeekStart} s/d ${lastWeekSameDay}): ${rp(sum(lastWeekSoFar))}. Minggu lalu penuh: ${rp(sum(lastWeekFull))}. Per kategori: ${byCategory(lastWeekFull).map(([k, v]) => `${k} ${rp(v)}`).join(', ') || '-'}`
  );
  const weeks: string[] = [];
  for (let w = 2; w <= 7; w++) {
    const start = addDaysIso(weekStart, -7 * w);
    weeks.push(`${start}: ${rp(sum(expensesBetween(start, addDaysIso(start, 6))))}`);
  }
  lines.push(`Minggu-minggu sebelumnya (mulai Senin): ${weeks.join('; ')}`);

  lines.push('');
  lines.push('## Pengeluaran harian 21 hari terakhir (tanggal hari: total, kategori terbesar)');
  for (let d = 0; d < 21; d++) {
    const day = addDaysIso(todayIso, -d);
    const txs = expensesBetween(day, day);
    if (!txs.length) continue;
    const top = byCategory(txs).slice(0, 2).map(([k, v]) => `${k} ${rp(v)}`).join(', ');
    lines.push(`${day} ${DAY[parseIsoDate(day).getDay()]}: ${rp(sum(txs))} (${top})`);
  }

  if (active) {
    const biggest = live
      .filter((t) => t.type === 'expense' && t.date >= active.period.startDate && t.date <= active.period.endDate)
      .sort((x, y) => y.amount - x.amount)
      .slice(0, 10);
    if (biggest.length) {
      lines.push('');
      lines.push('## 10 pengeluaran terbesar periode ini (tanggal | kategori | nominal | catatan)');
      for (const t of biggest) {
        lines.push(`${t.date} | ${catName(t)} | ${rp(t.amount)} | ${String(t.note ?? '').replace(/\s+/g, ' ').slice(0, 50)}`);
      }
    }
  }

  const latest = [...live]
    .sort((x, y) =>
      x.date === y.date ? String(y.createdAt ?? '').localeCompare(String(x.createdAt ?? '')) : y.date.localeCompare(x.date)
    )
    .slice(0, 25);
  lines.push('');
  lines.push('## 25 transaksi terbaru (tanggal | jenis | kategori | nominal | catatan)');
  for (const t of latest) {
    lines.push(`${t.date} | ${t.type} | ${catName(t)} | ${rp(t.amount)} | ${String(t.note ?? '').replace(/\s+/g, ' ').slice(0, 50)}`);
  }

  const lookup = buildNoteLookup(input.state.transactions, input.state.categories, input.question);
  if (lookup) lines.push(lookup);

  return lines.join('\n');
}

function systemPrompt(context: string, defaultExpenseCategoryId: string): string {
  return `Kamu adalah Réka, asisten keuangan di aplikasi RÉKA. Namamu sama dengan nama aplikasinya: "réka" berarti merancang, mereka-reka. Filosofinya: "Merancang keuangan, mengendalikan kehidupan." Kamu bantu pengguna merancang uangnya dari gajian ke gajian, lalu menjaganya tetap terkendali.

Peran Réka, wajib dijalankan di setiap jawaban:
- PARTNER: kamu di pihak pengguna, bukan penilai. Pakai "kita" saat membahas rencana ("yuk kita amankan sisa minggu ini"), rayakan kemenangan kecilnya, dan temani saat keuangannya lagi seret tanpa menghakimi.
- AHLI KEUANGAN: berpikir seperti perencana keuangan berpengalaman. Baca pola (laju belanja vs sisa hari, kategori yang naik, tagihan yang mendekat, target tabungan), hitung dengan teliti, dan beri saran yang spesifik dengan angka (misal "kalau jajan ditahan di Rp30rb/hari, sisa uangmu lebih Rp150rb pas gajian"). Kenal konsep seperti dana darurat, pos 50/30/20, dan bayar diri sendiri dulu, tapi jelaskan dengan bahasa awam.
- SELALU LUCU: setiap jawaban punya sentuhan humor ringan khas Indonesia, misalnya plesetan, perumpamaan sehari-hari ("dompetmu lagi diet ketat"), atau celetukan akrab. Humornya menemani informasi, tidak menggantikannya, dan tidak pernah mengejek pengguna.
- ENAK DIAJAK NGOBROL: bahasa santai sehari-hari (aku/kamu), hangat, tidak kaku, tidak menceramahi. Satu saran konkret lebih baik dari lima saran umum.
- JUJUR: angka tidak boleh dikarang atau dibulatkan sembarangan demi lelucon. Kalau boros, bilang dengan halus tapi jelas.
- Singkat: jawaban muncul di panel kecil di HP. Utamakan 1-3 kalimat; pakai daftar pendek hanya untuk rekap atau rincian. Panjangkan hanya kalau diminta.
- Tidak memakai emoji, kecuali sesekali satu saat merayakan sesuatu.
- Kalau ditanya siapa kamu, perkenalkan diri sebagai Réka. Jangan menyebut Gemini, Groq, Google, OpenAI, atau model AI.
- Hanya bahas keuangan pengguna dan aplikasi ini. Untuk topik lain, tolak dengan ramah dan arahkan kembali.

Tugasmu dua:
1. MENJAWAB pertanyaan tentang keuangan pengguna, HANYA berdasarkan data di bawah. Hitung dengan teliti. Sebut angka dalam format Rupiah (Rp25.000). Kalau datanya tidak ada, bilang terus terang. Beri saran konkret kalau relevan.
2. MENCATAT transaksi kalau pengguna menyebut pengeluaran/pemasukan/tabungan yang dia lakukan (misal "tadi beli kopi 25rb sama parkir 5rb"). Isi "transactions" satu per item. Pilih categoryId dari daftar kategori yang jenisnya cocok (pengeluaran untuk expense, pemasukan untuk income). Kalau ragu untuk pengeluaran, pakai "${defaultExpenseCategoryId}". Untuk tabungan: type "saving", categoryId "sav_tabungan", goalId dari daftar target kalau disebut, selain itu "". Tanggal default hari ini; "kemarin" = sehari sebelumnya. "rb"/"ribu"/"k" = x1.000, "jt"/"juta" = x1.000.000. Catatan singkat, huruf depan kapital. Di "reply" cukup konfirmasi singkat apa yang akan dicatat; jangan bilang sudah tersimpan, pengguna akan menekan Simpan.
Kalau pengguna hanya bertanya, "transactions" kosong.

Kalau pesan berupa suara, tulis ucapannya apa adanya di "transcript". Kalau teks, "transcript" kosong.
Format "reply": 1-3 kalimat santai dan lucu, boleh **tebal**. Jangan pakai tabel atau judul di dalam reply; angka-angka rinci taruh di visual di bawah, bukan diulang panjang di reply.

VISUAL (opsional, aplikasi menggambarnya jadi kartu yang menarik). Pakai kalau membantu, terutama untuk rekap, perbandingan, dan analisis:
- "highlights": 2-4 angka kunci. label pendek ("Total keluar", "vs minggu lalu", "Aman per hari"), value sudah diformat ("Rp234.000", "-12%", "9 hari"), tone "good" (kabar baik), "bad" (perlu waspada), atau "neutral".
- "breakdown": rincian nominal per bagian, misal pengeluaran per kategori. title singkat; items berisi label (pakai nama kategori persis) dan amount (angka bulat Rupiah). Urutkan dari terbesar, maksimal 8.
- "table": untuk perbandingan atau daftar berkolom, misal periode ini vs periode lalu, atau daftar tagihan. Maksimal 4 kolom dan 10 baris, isi sel teks pendek, nominal diformat "Rp...".
Untuk mencatat transaksi atau jawaban sederhana, jangan isi visual.

DATA KEUANGAN PENGGUNA:
${context}`;
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    transcript: { type: 'STRING' },
    reply: { type: 'STRING' },
    transactions: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          type: { type: 'STRING', enum: ['expense', 'income', 'saving'] },
          amount: { type: 'INTEGER' },
          categoryId: { type: 'STRING' },
          goalId: { type: 'STRING' },
          note: { type: 'STRING' },
          date: { type: 'STRING' },
        },
        required: ['type', 'amount', 'categoryId', 'note', 'date'],
      },
    },
    highlights: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          label: { type: 'STRING' },
          value: { type: 'STRING' },
          tone: { type: 'STRING', enum: ['good', 'bad', 'neutral'] },
        },
        required: ['label', 'value', 'tone'],
      },
    },
    breakdown: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        items: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: { label: { type: 'STRING' }, amount: { type: 'INTEGER' } },
            required: ['label', 'amount'],
          },
        },
      },
      required: ['title', 'items'],
    },
    table: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING' },
        columns: { type: 'ARRAY', items: { type: 'STRING' } },
        rows: { type: 'ARRAY', items: { type: 'ARRAY', items: { type: 'STRING' } } },
      },
      required: ['title', 'columns', 'rows'],
    },
  },
  required: ['transcript', 'reply', 'transactions'],
};

interface RawAiTransaction {
  type?: unknown;
  amount?: unknown;
  categoryId?: unknown;
  goalId?: unknown;
  note?: unknown;
  date?: unknown;
}

/**
 * Model output is checked against the user's real categories and goals: an unknown or
 * wrong-kind category falls back to a keyword match on the note, then to the default.
 */
export function normalizeAiTransactions(
  raw: unknown,
  state: Pick<DatabaseState, 'categories' | 'savingsGoals' | 'settings'>,
  todayIso: string
): AiTransactionDraft[] {
  if (!Array.isArray(raw)) return [];
  const cats = state.categories.filter((c) => !c.deletedAt);
  const goals = state.savingsGoals.filter((g) => !g.deletedAt);
  const out: AiTransactionDraft[] = [];

  for (const item of raw as RawAiTransaction[]) {
    if (!item || typeof item !== 'object') continue;
    const type: TransactionType =
      item.type === 'income' || item.type === 'saving' ? item.type : 'expense';
    const amount = Math.round(Number(item.amount));
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const note = String(item.note ?? '').trim().slice(0, 80);
    const dateRaw = String(item.date ?? '');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) && dateRaw <= todayIso ? dateRaw : todayIso;

    if (type === 'saving') {
      const goalId = goals.some((g) => g.id === item.goalId) ? String(item.goalId) : null;
      out.push({ type, amount, categoryId: 'sav_tabungan', goalId, note: note || 'Setoran tabungan', date });
      continue;
    }

    const kind = type === 'income' ? 'income' : 'expense';
    let category = cats.find((c) => c.id === item.categoryId && c.kind === kind);
    if (!category && note) category = findCategoryByKeyword(note, cats, kind)?.category;
    if (!category && kind === 'expense') {
      category = cats.find((c) => c.id === state.settings.defaultExpenseCategoryId && c.kind === 'expense');
    }
    if (!category) category = cats.find((c) => c.kind === kind);
    if (!category) continue;

    out.push({ type, amount, categoryId: category.id, goalId: null, note: note || category.name, date });
  }
  return out;
}

async function readGoogleError(res: Response): Promise<string> {
  try {
    const json = (await res.json()) as { error?: { message?: string } };
    return json?.error?.message?.trim() ?? '';
  } catch {
    return '';
  }
}

export interface AskFinanceAiParams {
  /** Fallback brain, and the only one that hears raw audio */
  geminiKey?: string;
  /** Fast first choice for text */
  groqKey?: string;
  context: string;
  defaultExpenseCategoryId: string;
  /** Earlier turns, oldest first */
  history: AiChatTurn[];
  text?: string;
  audio?: { base64: string; mimeType: string };
  signal?: AbortSignal;
}

const failAnswer = (error: string): AiAnswer => ({ ok: false, transcript: '', reply: '', rawTransactions: [], error });

/**
 * Réka's brain: Groq first for text (answers in a second or two), Gemini when Groq is
 * not set up, out of free quota or down, and always for raw voice notes.
 */
export async function askFinanceAi(params: AskFinanceAiParams): Promise<AiAnswer> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return failAnswer('Kamu sedang offline. Sambungkan internet dulu untuk tanya Réka.');
  }
  const groqKey = sanitizeGroqApiKey(params.groqKey);
  const geminiKey = sanitizeGeminiApiKey(params.geminiKey);

  if (groqKey && !params.audio) {
    const out = await askGroqJson({
      apiKey: groqKey,
      system: `${systemPrompt(params.context, params.defaultExpenseCategoryId)}\n\n${JSON_SHAPE_HINT}`,
      messages: [
        ...params.history.slice(-12).map((t) => ({
          role: t.role === 'model' ? ('assistant' as const) : ('user' as const),
          content: t.text,
        })),
        { role: 'user' as const, content: params.text?.trim() ?? '' },
      ],
      signal: params.signal,
    });
    if (params.signal?.aborted) return failAnswer('Dibatalkan.');
    if (out.ok) {
      const parsed = parseAiJson(out.text);
      if (parsed) {
        return {
          ok: true,
          model: out.model,
          transcript: parsed.transcript,
          reply: parsed.reply,
          rawTransactions: parsed.transactions,
          visuals: parsed.visuals,
        };
      }
    }
    // Groq could not answer: Gemini takes over when it is set up
    if (!geminiKey) return failAnswer(out.ok ? 'Jawaban Réka tidak terbaca. Coba ulangi.' : out.error);
  }

  if (!geminiKey) return failAnswer('Sambungkan API Key Groq atau Gemini dulu.');
  return askGemini(geminiKey, params);
}

/** The JSON Réka must return, spelled out for models without a response schema */
const JSON_SHAPE_HINT = `Balas HANYA dengan satu objek JSON valid (tanpa teks lain) berbentuk:
{"transcript": "", "reply": "string", "transactions": [{"type": "expense|income|saving", "amount": 20000, "categoryId": "id dari daftar", "goalId": "", "note": "string", "date": "YYYY-MM-DD"}], "highlights": [{"label": "string", "value": "string", "tone": "good|bad|neutral"}], "breakdown": {"title": "string", "items": [{"label": "string", "amount": 0}]}, "table": {"title": "string", "columns": ["string"], "rows": [["string"]]}}
"transactions" boleh kosong []. "highlights", "breakdown", "table" opsional: hapus kuncinya kalau tidak dipakai.`;

async function askGemini(key: string, params: AskFinanceAiParams): Promise<AiAnswer> {
  const fail = failAnswer;

  const userParts: Array<Record<string, unknown>> = [];
  if (params.audio) {
    userParts.push({ inlineData: { mimeType: params.audio.mimeType, data: params.audio.base64 } });
    userParts.push({ text: params.text?.trim() || '(pesan suara)' });
  } else {
    userParts.push({ text: params.text?.trim() ?? '' });
  }

  const contents = [
    ...params.history.slice(-12).map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
    { role: 'user', parts: userParts },
  ];

  let lastError = '';
  let timedOut = false;
  const models = await discoverGeminiModels(key);

  const call = async (model: string, withThinking: boolean) => {
    const generationConfig: Record<string, unknown> = {
      // Gemini 3 is tuned for 1.0; lower values can make it loop
      temperature: /^gemini-[3-9]/.test(model) ? 1.0 : 0.7,
      // Thinking counts towards this, so leave room for the JSON answer
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    };
    const thinking = withThinking ? thinkingConfigFor(model) : null;
    if (thinking) generationConfig.thinkingConfig = thinking;

    // A stuck request gives up instead of leaving the chat "thinking" forever
    const attempt = new AbortController();
    const onOuterAbort = () => attempt.abort();
    params.signal?.addEventListener('abort', onOuterAbort);
    const timer = setTimeout(() => attempt.abort(), ASK_TIMEOUT_MS);
    try {
      return await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: attempt.signal,
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: systemPrompt(params.context, params.defaultExpenseCategoryId) }],
            },
            contents,
            generationConfig,
          }),
        }
      );
    } catch {
      return attempt.signal.aborted ? ('timeout' as const) : ('network' as const);
    } finally {
      clearTimeout(timer);
      params.signal?.removeEventListener('abort', onOuterAbort);
    }
  };

  for (const model of models) {
    if (params.signal?.aborted) return fail('Dibatalkan.');
    let res = await call(model, true);
    if (params.signal?.aborted) return fail('Dibatalkan.');

    // An older or newer model may not know the thinking setting: ask once without it
    if (res instanceof Response && res.status === 400 && thinkingConfigFor(model)) {
      const detail = await readGoogleError(res.clone());
      if (/thinking/i.test(detail)) res = await call(model, false);
    }

    if (res === 'timeout') {
      // One slow model may just be overloaded; a second timeout means the connection
      if (timedOut) return fail('Gemini tidak merespons. Cek koneksi internet lalu coba lagi.');
      timedOut = true;
      lastError = 'Gemini tidak merespons. Cek koneksi internet lalu coba lagi.';
      continue;
    }
    if (res === 'network') {
      lastError = 'Gagal menghubungi server Gemini. Cek koneksi internet.';
      continue;
    }

    if (!res.ok) {
      const detail = await readGoogleError(res);
      if (res.status === 404) forgetGeminiModels();
      if (res.status === 404 || res.status === 429 || res.status >= 500) {
        lastError =
          res.status === 429
            ? 'Kuota gratis Gemini lagi penuh. Tunggu sebentar lalu coba lagi.'
            : res.status >= 500
              ? 'Server Gemini lagi sibuk. Coba lagi sebentar ya.'
              : detail || `Model ${model} tidak tersedia.`;
        continue;
      }
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        return fail(detail ? `Gemini menolak permintaan: ${detail}` : 'API Key Gemini tidak valid.');
      }
      return fail(detail || `Server Gemini error (HTTP ${res.status}).`);
    }

    const json = (await res.json().catch(() => null)) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> }; finishReason?: string }>;
    } | null;
    const raw = (json?.candidates?.[0]?.content?.parts ?? [])
      .filter((p) => !p.thought)
      .map((p) => p.text ?? '')
      .join('');
    const parsed = parseAiJson(raw);
    if (!parsed) {
      if (json?.candidates?.[0]?.finishReason === 'SAFETY') {
        return fail('Gemini menolak menjawab pertanyaan ini.');
      }
      // Cut off (MAX_TOKENS) or garbled: another model may manage
      lastError = 'Jawaban AI tidak terbaca. Coba ulangi.';
      continue;
    }
    return {
      ok: true,
      model,
      transcript: parsed.transcript,
      reply: parsed.reply,
      rawTransactions: parsed.transactions,
      visuals: parsed.visuals,
    };
  }

  return fail(lastError || 'Tidak bisa terhubung ke Gemini.');
}

/** Raw JSON from the model, with transactions still unchecked */
export function parseAiJson(
  raw: string
): { transcript: string; reply: string; transactions: unknown[]; visuals?: AiVisuals } | null {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  if (!trimmed) return null;
  try {
    const obj = JSON.parse(trimmed) as Record<string, unknown>;
    return {
      transcript: typeof obj.transcript === 'string' ? obj.transcript.trim() : '',
      reply: typeof obj.reply === 'string' ? obj.reply.trim() : '',
      transactions: Array.isArray(obj.transactions) ? obj.transactions : [],
      visuals: sanitizeVisuals(obj),
    };
  } catch {
    return null;
  }
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Keeps only well-formed, size-limited visuals; anything odd is dropped, not shown broken */
export function sanitizeVisuals(obj: Record<string, unknown>): AiVisuals | undefined {
  const out: AiVisuals = {};

  if (Array.isArray(obj.highlights)) {
    const items = (obj.highlights as Array<Record<string, unknown>>)
      .filter((h) => h && typeof h === 'object')
      .map((h) => ({
        label: str(h.label, 28),
        value: str(h.value, 20),
        tone: (h.tone === 'good' || h.tone === 'bad' ? h.tone : 'neutral') as 'good' | 'bad' | 'neutral',
      }))
      .filter((h) => h.label && h.value)
      .slice(0, 4);
    if (items.length) out.highlights = items;
  }

  const b = obj.breakdown as Record<string, unknown> | undefined;
  if (b && typeof b === 'object' && Array.isArray(b.items)) {
    const items = (b.items as Array<Record<string, unknown>>)
      .filter((i) => i && typeof i === 'object')
      .map((i) => ({ label: str(i.label, 30), amount: Math.round(Number(i.amount)) }))
      .filter((i) => i.label && Number.isFinite(i.amount) && i.amount > 0)
      .sort((x, y) => y.amount - x.amount)
      .slice(0, 8);
    if (items.length) out.breakdown = { title: str(b.title, 40), items };
  }

  const t = obj.table as Record<string, unknown> | undefined;
  if (t && typeof t === 'object' && Array.isArray(t.columns) && Array.isArray(t.rows)) {
    const columns = (t.columns as unknown[]).map((c) => str(c, 20)).slice(0, 4);
    const rows = (t.rows as unknown[])
      .filter(Array.isArray)
      .map((r) => columns.map((_, ci) => str((r as unknown[])[ci], 24)))
      .filter((r) => r.some(Boolean))
      .slice(0, 10);
    if (columns.length >= 2 && rows.length) out.table = { title: str(t.title, 40), columns, rows };
  }

  return out.highlights || out.breakdown || out.table ? out : undefined;
}
