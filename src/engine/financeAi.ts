import type {
  Category,
  DatabaseState,
  PeriodSummary,
  TransactionType,
} from '../types/finance';
import type { BillPeriodStatus, GoalProgress } from './analytics';
import { addDaysIso, formatFullDateId, formatRupiah, parseIsoDate } from './date';
import { sanitizeGeminiApiKey } from './receiptScanner';
import { findCategoryByKeyword } from './voiceParser';

/**
 * "Tanya AI" mode: one Gemini call per message. The user's money data goes along as a
 * compact text summary; the answer comes back as JSON so a voice note can both be
 * transcribed and turned into transactions to confirm, in a single request.
 */

// Tried in order. A model that is missing (404), out of free quota (429) or overloaded
// (503) hands over to the next one: each model has its own free-tier quota.
export const AI_MODELS = ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.0-flash'] as const;

export const AI_MODEL_LABELS: Record<(typeof AI_MODELS)[number], string> = {
  'gemini-2.5-flash': 'Gemini 2.5 Flash',
  'gemini-flash-latest': 'Gemini Flash terbaru',
  'gemini-2.0-flash': 'Gemini 2.0 Flash',
};
const ASK_TIMEOUT_MS = 45_000;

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

export interface AiAnswer {
  ok: boolean;
  /** What the user said, when the message was a voice note */
  transcript: string;
  reply: string;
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

  const since = addDaysIso(todayIso, -120);
  const recent = state.transactions
    .filter((t) => !t.deletedAt && t.date >= since)
    .sort((a, b) => (a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date)))
    .slice(0, 500);
  lines.push('');
  lines.push(`## Transaksi 120 hari terakhir, terbaru dulu (${recent.length}): tanggal | jenis | kategori | nominal | catatan`);
  for (const t of recent) {
    const cat = catById.get(t.categoryId)?.name ?? (t.type === 'saving' ? 'Tabungan' : 'Lainnya');
    lines.push(`${t.date} | ${t.type} | ${cat} | ${t.amount} | ${t.note.replace(/\s+/g, ' ').slice(0, 60)}`);
  }

  return lines.join('\n');
}

function systemPrompt(context: string, defaultExpenseCategoryId: string): string {
  return `Kamu adalah Kala, teman ngobrol soal uang di aplikasi "Audit Kehidupan". Namamu dari kata "kala" (waktu): kamu bantu pengguna lihat ke mana uangnya pergi dari waktu ke waktu, terutama sampai gajian berikutnya.

Peran Kala, wajib dijalankan di setiap jawaban:
- PARTNER: kamu di pihak pengguna, bukan penilai. Pakai "kita" saat membahas rencana ("yuk kita amankan sisa minggu ini"), rayakan kemenangan kecilnya, dan temani saat keuangannya lagi seret tanpa menghakimi.
- AHLI KEUANGAN: berpikir seperti perencana keuangan berpengalaman. Baca pola (laju belanja vs sisa hari, kategori yang naik, tagihan yang mendekat, target tabungan), hitung dengan teliti, dan beri saran yang spesifik dengan angka (misal "kalau jajan ditahan di Rp30rb/hari, sisa uangmu lebih Rp150rb pas gajian"). Kenal konsep seperti dana darurat, pos 50/30/20, dan bayar diri sendiri dulu, tapi jelaskan dengan bahasa awam.
- SELALU LUCU: setiap jawaban punya sentuhan humor ringan khas Indonesia, misalnya plesetan, perumpamaan sehari-hari ("dompetmu lagi diet ketat"), atau celetukan akrab. Humornya menemani informasi, tidak menggantikannya, dan tidak pernah mengejek pengguna.
- ENAK DIAJAK NGOBROL: bahasa santai sehari-hari (aku/kamu), hangat, tidak kaku, tidak menceramahi. Satu saran konkret lebih baik dari lima saran umum.
- JUJUR: angka tidak boleh dikarang atau dibulatkan sembarangan demi lelucon. Kalau boros, bilang dengan halus tapi jelas.
- Singkat: jawaban muncul di panel kecil di HP. Utamakan 1-3 kalimat; pakai daftar pendek hanya untuk rekap atau rincian. Panjangkan hanya kalau diminta.
- Tidak memakai emoji, kecuali sesekali satu saat merayakan sesuatu.
- Kalau ditanya siapa kamu, perkenalkan diri sebagai Kala. Jangan menyebut Gemini, Google, atau model AI.
- Hanya bahas keuangan pengguna dan aplikasi ini. Untuk topik lain, tolak dengan ramah dan arahkan kembali.

Tugasmu dua:
1. MENJAWAB pertanyaan tentang keuangan pengguna, HANYA berdasarkan data di bawah. Hitung dengan teliti. Sebut angka dalam format Rupiah (Rp25.000). Kalau datanya tidak ada, bilang terus terang. Beri saran konkret kalau relevan.
2. MENCATAT transaksi kalau pengguna menyebut pengeluaran/pemasukan/tabungan yang dia lakukan (misal "tadi beli kopi 25rb sama parkir 5rb"). Isi "transactions" satu per item. Pilih categoryId dari daftar kategori yang jenisnya cocok (pengeluaran untuk expense, pemasukan untuk income). Kalau ragu untuk pengeluaran, pakai "${defaultExpenseCategoryId}". Untuk tabungan: type "saving", categoryId "sav_tabungan", goalId dari daftar target kalau disebut, selain itu "". Tanggal default hari ini; "kemarin" = sehari sebelumnya. "rb"/"ribu"/"k" = x1.000, "jt"/"juta" = x1.000.000. Catatan singkat, huruf depan kapital. Di "reply" cukup konfirmasi singkat apa yang akan dicatat; jangan bilang sudah tersimpan, pengguna akan menekan Simpan.
Kalau pengguna hanya bertanya, "transactions" kosong.

Kalau pesan berupa suara, tulis ucapannya apa adanya di "transcript". Kalau teks, "transcript" kosong.
Format "reply": teks biasa dengan paragraf pendek; boleh daftar "- " dan **tebal**. Jangan pakai tabel atau judul.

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
  apiKey: string;
  context: string;
  defaultExpenseCategoryId: string;
  /** Earlier turns, oldest first */
  history: AiChatTurn[];
  text?: string;
  audio?: { base64: string; mimeType: string };
  signal?: AbortSignal;
}

export async function askFinanceAi(params: AskFinanceAiParams): Promise<AiAnswer> {
  const fail = (error: string): AiAnswer => ({ ok: false, transcript: '', reply: '', rawTransactions: [], error });
  const key = sanitizeGeminiApiKey(params.apiKey);
  if (!key) return fail('Gemini API Key belum diisi.');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return fail('Kamu sedang offline. Sambungkan internet dulu untuk tanya AI.');
  }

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
  for (const model of AI_MODELS) {
    const generationConfig: Record<string, unknown> = {
      temperature: 0.7,
      maxOutputTokens: 2048,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    };
    // A small thinking budget keeps answers quick; only 2.5 accepts the setting
    if (model === 'gemini-2.5-flash') generationConfig.thinkingConfig = { thinkingBudget: 512 };

    // A stuck request gives up instead of leaving the chat "thinking" forever
    const attempt = new AbortController();
    const onOuterAbort = () => attempt.abort();
    params.signal?.addEventListener('abort', onOuterAbort);
    const timer = setTimeout(() => attempt.abort(), ASK_TIMEOUT_MS);
    const cleanup = () => {
      clearTimeout(timer);
      params.signal?.removeEventListener('abort', onOuterAbort);
    };

    let res: Response;
    try {
      res = await fetch(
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
      cleanup();
      if (params.signal?.aborted) return fail('Dibatalkan.');
      if (attempt.signal.aborted) {
        return fail('Gemini tidak merespons dalam 45 detik. Cek koneksi internet lalu coba lagi.');
      }
      lastError = 'Gagal menghubungi server Gemini. Cek koneksi internet.';
      continue;
    }
    cleanup();

    if (!res.ok) {
      const detail = await readGoogleError(res);
      if (res.status === 404 || res.status === 429 || res.status === 503) {
        lastError =
          res.status === 429
            ? 'Kuota gratis Gemini lagi penuh. Tunggu sebentar lalu coba lagi.'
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
      return fail(
        json?.candidates?.[0]?.finishReason === 'SAFETY'
          ? 'Gemini menolak menjawab pertanyaan ini.'
          : 'Jawaban AI tidak terbaca. Coba ulangi.'
      );
    }
    return {
      ok: true,
      model,
      transcript: parsed.transcript,
      reply: parsed.reply,
      rawTransactions: parsed.transactions,
    };
  }

  return fail(lastError || 'Tidak bisa terhubung ke Gemini.');
}

/** Raw JSON from the model, with transactions still unchecked */
export function parseAiJson(
  raw: string
): { transcript: string; reply: string; transactions: unknown[] } | null {
  const trimmed = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
  if (!trimmed) return null;
  try {
    const obj = JSON.parse(trimmed) as { transcript?: unknown; reply?: unknown; transactions?: unknown };
    return {
      transcript: typeof obj.transcript === 'string' ? obj.transcript.trim() : '',
      reply: typeof obj.reply === 'string' ? obj.reply.trim() : '',
      transactions: Array.isArray(obj.transactions) ? obj.transactions : [],
    };
  } catch {
    return null;
  }
}
