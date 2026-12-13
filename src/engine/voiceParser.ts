import type { Category, SavingsGoal, TransactionType } from '../types/finance';
import { DEFAULT_CATEGORY_KEYWORDS } from '../data/defaults';

export interface ParsedVoiceTransaction {
  type: TransactionType;
  amount: number;
  categoryId: string;
  goalId: string | null;
  note: string;
  matchedKeyword: string | null;
  rawTranscript: string;
}

const SAVING_TRIGGERS = [
  'nabung',
  'tabung',
  'tabungan',
  'setor tabungan',
  'simpan dana',
  'dana darurat',
];

const WORD_NUMBERS: Array<
  [RegExp, string | ((match: string, d: string) => string)]
> = [
  [/\bsetengah\s+juta\b/gi, '500000'],
  [/\bsejuta\b/gi, '1000000'],
  [/\bseribu\b/gi, '1000'],
  [/\bseratus\s+ribu\b/gi, '100000'],
  [/\blima\s+puluh\s+ribu\b/gi, '50000'],
  [/\bdua\s+puluh\s+lima\s+ribu\b/gi, '25000'],
  [/\bdua\s+puluh\s+ribu\b/gi, '20000'],
  [/\blima\s+belas\s+ribu\b/gi, '15000'],
  [/\bsepuluh\s+ribu\b/gi, '10000'],
  [/\blima\s+ribu\b/gi, '5000'],
  [/\btiga\s+ribu\b/gi, '3000'],
  [/\bdua\s+ribu\b/gi, '2000'],
  [
    /\b(\d+)\s+setengah\s+juta\b/gi,
    (_m: string, d: string) => `${Number(d) * 1000000 + 500000}`,
  ],
  [
    /\b(\d+)\s+setengah\s+ribu\b/gi,
    (_m: string, d: string) => `${Number(d) * 1000 + 500}`,
  ],
];

// Parses natural Indonesian spoken/typed amounts like "2rb", "25 ribu", "20k", "1,5jt", "1.5 juta", "Rp 22.500"
export function extractIndonesianAmount(raw: string): {
  amount: number;
  strippedText: string;
} {
  let text = raw.trim();

  // Normalize spoken Indonesian number words first
  for (const [pattern, replacement] of WORD_NUMBERS) {
    text =
      typeof replacement === 'function'
        ? text.replace(pattern, replacement)
        : text.replace(pattern, replacement);
  }

  // Pattern 1: explicit multiplier (jt / juta / rb / ribu / k)
  const unitRegex =
    /(?:rp\.?\s*)?(\d+(?:[.,]\d+)?)\s*(juta|jt|ribu|rb|k)\b/i;
  const unitMatch = text.match(unitRegex);
  if (unitMatch) {
    const rawNum = unitMatch[1].replace(',', '.');
    const unit = unitMatch[2].toLowerCase();
    const num = Number.parseFloat(rawNum);
    if (!Number.isNaN(num) && num > 0) {
      const mult = unit === 'juta' || unit === 'jt' ? 1_000_000 : 1_000;
      const stripped = text.replace(unitMatch[0], ' ').replace(/\s+/g, ' ').trim();
      return { amount: Math.round(num * mult), strippedText: stripped };
    }
  }

  // Pattern 2: formatted thousands like "20.000", "1.500.000", or plain digits "15000" / "2000"
  const plainRegex = /(?:rp\.?\s*)?(\d{1,3}(?:\.\d{3})+|\d{3,12})(?:\s*(?:rupiah|idr))?\b/i;
  const plainMatch = text.match(plainRegex);
  if (plainMatch) {
    const digits = Number.parseInt(plainMatch[1].replace(/\./g, ''), 10);
    if (!Number.isNaN(digits) && digits > 0) {
      const stripped = text.replace(plainMatch[0], ' ').replace(/\s+/g, ' ').trim();
      return { amount: digits, strippedText: stripped };
    }
  }

  return { amount: 0, strippedText: text };
}

export function getCategoryKeywords(category: Category): string[] {
  if (Array.isArray(category.keywords) && category.keywords.length > 0) {
    return category.keywords;
  }
  return DEFAULT_CATEGORY_KEYWORDS[category.id] ?? [];
}

/**
 * Best category for a piece of text ("bensin", "parkir 2rb") by its VN keywords or name.
 * A whole-word hit beats a substring hit; longer keywords beat shorter ones.
 * Pass `kind` to only look at expense or income categories.
 */
export function findCategoryByKeyword(
  text: string,
  categories: Category[],
  kind?: Category['kind']
): { category: Category; keyword: string; score: number } | null {
  const lower = text.trim().toLowerCase();
  if (!lower) return null;
  let best: { category: Category; keyword: string; score: number } | null = null;

  for (const cat of categories) {
    if (cat.deletedAt || (kind && cat.kind !== kind)) continue;
    const candidates = [cat.name.toLowerCase(), ...getCategoryKeywords(cat)];
    for (const rawKw of candidates) {
      const kw = rawKw.trim().toLowerCase();
      if (!kw) continue;
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const boundaryHit = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s|[.,])`, 'i').test(lower);
      const substringHit = !boundaryHit && kw.length >= 4 && lower.includes(kw);
      if (boundaryHit || substringHit) {
        const score = kw.length + (boundaryHit ? 10 : 0);
        if (!best || score > best.score) {
          best = { category: cat, keyword: kw, score };
        }
      }
    }
  }
  return best;
}

function capitalizeFirst(s: string): string {
  const clean = s.replace(/^[-,:\s]+|[-,:\s]+$/g, '').trim();
  if (!clean) return '';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

// Parses natural Indonesian voice notes such as:
// "parkir 2rb" -> expense Transportasi Rp2.000 (note: Parkir)
// "kopi kenangan 28 ribu" -> expense Uang Jajan Rp28.000 (note: Kopi kenangan)
// "gaji 9,5 juta" -> income Gaji Rp9.500.000
// "nabung dana darurat 1jt" -> saving Dana Darurat Rp1.000.000
export function parseIndonesianVoiceInput(
  transcript: string,
  categories: Category[],
  goals: SavingsGoal[],
  defaultExpenseCategoryId: string
): ParsedVoiceTransaction {
  const rawTranscript = transcript.trim();
  const { amount, strippedText } = extractIndonesianAmount(rawTranscript);
  const lower = rawTranscript.toLowerCase();

  const activeCategories = categories.filter((c) => !c.deletedAt);
  const activeGoals = goals.filter((g) => !g.deletedAt);

  // 1. Check savings intent or matching savings goal name
  const matchedGoal = activeGoals.find((g) =>
    lower.includes(g.name.toLowerCase())
  );
  const matchedSavingTrigger = SAVING_TRIGGERS.find((kw) => lower.includes(kw));

  if (matchedSavingTrigger || matchedGoal) {
    const cleanNote = capitalizeFirst(
      strippedText.replace(/\b(nabung|tabung|setor tabungan)\b/gi, '').trim()
    );
    return {
      type: 'saving',
      amount,
      categoryId: 'sav_tabungan',
      goalId: matchedGoal ? matchedGoal.id : null,
      note: cleanNote || (matchedGoal ? matchedGoal.name : 'Setoran tabungan'),
      matchedKeyword: matchedGoal?.name ?? matchedSavingTrigger ?? 'tabungan',
      rawTranscript,
    };
  }

  // 2. Score all categories (both income & expense) by longest matching keyword or category name
  const bestMatch = findCategoryByKeyword(lower, activeCategories);

  const cleanNote = capitalizeFirst(
    strippedText
      .replace(/\b(beli|bayar|buat|untuk|keluar|pengeluaran|pemasukan|dapat|terima)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  );

  if (bestMatch) {
    return {
      type: bestMatch.category.kind === 'income' ? 'income' : 'expense',
      amount,
      categoryId: bestMatch.category.id,
      goalId: null,
      note: cleanNote || bestMatch.category.name,
      matchedKeyword: bestMatch.keyword,
      rawTranscript,
    };
  }

  // 3. Fallback to user's default expense category (e.g. Konsumsi)
  const fallbackCat =
    activeCategories.find(
      (c) => c.kind === 'expense' && c.id === defaultExpenseCategoryId
    ) ?? activeCategories.find((c) => c.kind === 'expense');

  return {
    type: 'expense',
    amount,
    categoryId: fallbackCat?.id ?? defaultExpenseCategoryId,
    goalId: null,
    note: cleanNote,
    matchedKeyword: null,
    rawTranscript,
  };
}
