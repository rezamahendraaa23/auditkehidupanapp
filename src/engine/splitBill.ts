import type {
  SplitBillItem,
  SplitParticipant,
} from '../types/finance';
import { formatMediumDateId, formatRupiah } from './date';

export const SHARED_ITEM_KEYWORDS = [
  'take away',
  'takeaway',
  'bungkus',
  'paper bag',
  'paperbag',
  'kantong',
  'plastik',
  'packing',
  'kemasan',
  'ongkir',
  'delivery',
  'antar',
  'biaya layanan',
  'layanan',
  'biaya kirim',
  'pengiriman',
  'service charge',
  'biaya admin',
  'biaya aplikasi',
  'platform fee',
  'service fee',
  'order fee',
  'biaya penanganan',
  'pb1',
  'pajak',
  'tax',
];

export function looksLikeSharedFeeItem(name: string): boolean {
  const lower = name.toLowerCase();
  return SHARED_ITEM_KEYWORDS.some((kw) => lower.includes(kw));
}

export interface PersonItemLine {
  itemId: string;
  name: string;
  qty: number;
  shareCount: number;
  rawPrice: number;
  effectivePrice: number;
}

export interface PersonSplitBreakdown {
  participant: SplitParticipant;
  items: PersonItemLine[];
  personalSubtotal: number;
  sharedFeeShare: number;
  discountOrFeeShare: number;
  finalAmount: number;
}

export interface SplitBillCalculation {
  personalSubtotal: number;
  sharedSubtotal: number;
  grossSubtotal: number;
  finalPaidAmount: number;
  netAdjustment: number; // negative = discount, positive = extra fees/tax
  effectiveDiscountRate: number; // e.g., -0.2525 means 25.25% discount on personal items
  unassignedItems: SplitBillItem[];
  unassignedTotal: number;
  activeParticipantCount: number;
  breakdowns: PersonSplitBreakdown[];
  sumOfShares: number;
  exactMatch: boolean;
}

// Hamilton / Largest Remainder apportionment guarantees sum(rounded) === exactTarget down to Rp1.
function apportionExactIntegers(
  rawValues: number[],
  exactTarget: number
): number[] {
  const target = Math.max(0, Math.round(exactTarget));
  if (rawValues.length === 0) return [];
  const rawSum = rawValues.reduce((acc, v) => acc + Math.max(0, v), 0);
  if (rawSum <= 0 || target <= 0) {
    return rawValues.map(() => 0);
  }

  const scaled = rawValues.map((v) => (Math.max(0, v) / rawSum) * target);
  const floored = scaled.map((v) => Math.floor(v));
  let remainder = target - floored.reduce((acc, v) => acc + v, 0);

  const ranked = scaled
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac);

  for (let i = 0; i < ranked.length && remainder > 0; i += 1) {
    floored[ranked[i].idx] += 1;
    remainder -= 1;
  }

  return floored;
}

/**
 * Deterministic Split Bill Engine:
 * - Items with mode === 'shared_equal' (e.g. Take Away, Packing, Ongkir) are split equally across all active participants.
 * - Items with mode === 'assigned' belong to their selected assignee(s) (split equally if multiple assignees share 1 item).
 * - Net difference between grossSubtotal and finalPaidAmount (discount/promo/extra fees) is applied proportionally
 *   to each person's personal item subtotal, and rounded with Hamilton apportionment so sum(shares) === finalPaidAmount ALWAYS.
 */
export function computeSplitBill(
  participants: SplitParticipant[],
  items: SplitBillItem[],
  finalPaidAmountInput: number
): SplitBillCalculation {
  const participantIds = new Set(participants.map((p) => p.id));

  let personalSubtotal = 0;
  let sharedSubtotal = 0;
  const unassignedItems: SplitBillItem[] = [];
  let unassignedTotal = 0;

  const assignedTotalsByPerson = new Map<string, number>();
  const personItemsMap = new Map<
    string,
    Array<{ item: SplitBillItem; shareCount: number; rawPrice: number }>
  >();

  for (const p of participants) {
    assignedTotalsByPerson.set(p.id, 0);
    personItemsMap.set(p.id, []);
  }

  for (const item of items) {
    const lineTotal = Math.max(0, Math.round(item.unitPrice * Math.max(1, item.qty)));
    if (item.mode === 'shared_equal') {
      sharedSubtotal += lineTotal;
      continue;
    }

    personalSubtotal += lineTotal;
    const validAssignees = item.assigneeIds.filter((id) => participantIds.has(id));
    if (validAssignees.length === 0) {
      unassignedItems.push(item);
      unassignedTotal += lineTotal;
      continue;
    }

    const each = lineTotal / validAssignees.length;
    for (const pid of validAssignees) {
      assignedTotalsByPerson.set(pid, (assignedTotalsByPerson.get(pid) ?? 0) + each);
      personItemsMap.get(pid)?.push({
        item,
        shareCount: validAssignees.length,
        rawPrice: each,
      });
    }
  }

  const grossSubtotal = personalSubtotal + sharedSubtotal;
  const finalPaidAmount =
    finalPaidAmountInput > 0 ? Math.round(finalPaidAmountInput) : grossSubtotal;
  const netAdjustment = finalPaidAmount - grossSubtotal;

  // Active participants = anyone assigned at least one personal item; if none assigned yet, everyone participates.
  const activeParticipants = participants.filter(
    (p) => (assignedTotalsByPerson.get(p.id) ?? 0) > 0
  );
  const effectiveActive =
    activeParticipants.length > 0 ? activeParticipants : participants;
  const activeIdSet = new Set(effectiveActive.map((p) => p.id));

  const assignedPersonalSum = Array.from(assignedTotalsByPerson.values()).reduce(
    (acc, v) => acc + v,
    0
  );

  // When all personal items are assigned (normal complete state), distribute exact finalPaidAmount across active participants.
  // If some items are still unassigned, compute proportional preview on the assigned portion so live preview stays realistic.
  const targetForActive =
    unassignedTotal > 0 && grossSubtotal > 0
      ? Math.round(
          finalPaidAmount *
            ((assignedPersonalSum + sharedSubtotal) / grossSubtotal)
        )
      : finalPaidAmount;

  const sharedPerActive =
    effectiveActive.length > 0 ? sharedSubtotal / effectiveActive.length : 0;

  // Discount/fee allocation proportional to personal items (fallback to gross if huge discount exceeds personal subtotal)
  const netAdjustmentForAssigned =
    unassignedTotal > 0 && personalSubtotal > 0
      ? netAdjustment * (assignedPersonalSum / personalSubtotal)
      : netAdjustment;

  const personalTarget = assignedPersonalSum + netAdjustmentForAssigned;
  const useGrossFallback = personalTarget < 0;

  const rawFinals: number[] = [];
  const rawMeta: Array<{
    participant: SplitParticipant;
    personalRaw: number;
    sharedRaw: number;
    adjRaw: number;
  }> = [];

  for (const p of participants) {
    const isActive = activeIdSet.has(p.id);
    const personalRaw = assignedTotalsByPerson.get(p.id) ?? 0;
    const sharedRaw = isActive ? sharedPerActive : 0;

    let adjRaw = 0;
    if (isActive) {
      if (useGrossFallback) {
        const denom = assignedPersonalSum + sharedSubtotal;
        adjRaw =
          denom > 0
            ? ((personalRaw + sharedRaw) / denom) * netAdjustmentForAssigned
            : 0;
      } else if (assignedPersonalSum > 0) {
        adjRaw = (personalRaw / assignedPersonalSum) * netAdjustmentForAssigned;
      } else if (effectiveActive.length > 0) {
        adjRaw = netAdjustmentForAssigned / effectiveActive.length;
      }
    }

    const exactVal = Math.max(0, personalRaw + sharedRaw + adjRaw);
    rawFinals.push(exactVal);
    rawMeta.push({ participant: p, personalRaw, sharedRaw, adjRaw });
  }

  const exactIntegers = apportionExactIntegers(rawFinals, targetForActive);
  const personalRatio =
    personalSubtotal > 0
      ? Math.max(0, (personalSubtotal + netAdjustment) / personalSubtotal)
      : 1;

  const breakdowns: PersonSplitBreakdown[] = rawMeta.map((m, idx) => {
    const finalAmt = exactIntegers[idx] ?? 0;
    const sharedRounded = Math.round(m.sharedRaw);
    const personalRounded = Math.round(m.personalRaw);
    // Reconcile discountOrFeeShare so personalSubtotal + sharedFeeShare + discountOrFeeShare === finalAmount visibly
    const adjDisplay = finalAmt - personalRounded - sharedRounded;

    const lines: PersonItemLine[] = (personItemsMap.get(m.participant.id) ?? []).map(
      (entry) => ({
        itemId: entry.item.id,
        name: entry.item.name,
        qty: entry.item.qty,
        shareCount: entry.shareCount,
        rawPrice: Math.round(entry.rawPrice),
        effectivePrice: Math.round(entry.rawPrice * personalRatio),
      })
    );

    return {
      participant: m.participant,
      items: lines,
      personalSubtotal: personalRounded,
      sharedFeeShare: sharedRounded,
      discountOrFeeShare: adjDisplay,
      finalAmount: finalAmt,
    };
  });

  const sumOfShares = breakdowns.reduce((acc, b) => acc + b.finalAmount, 0);

  return {
    personalSubtotal,
    sharedSubtotal,
    grossSubtotal,
    finalPaidAmount,
    netAdjustment,
    effectiveDiscountRate:
      personalSubtotal > 0 ? netAdjustment / personalSubtotal : 0,
    unassignedItems,
    unassignedTotal,
    activeParticipantCount: effectiveActive.length,
    breakdowns,
    sumOfShares,
    exactMatch:
      unassignedItems.length === 0 && sumOfShares === finalPaidAmount,
  };
}

// Normalizes Indonesian phone inputs ("0812-3456-7890", "+62 812...", "812...") to wa.me format "62812..."
export function normalizeWaPhone(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function buildIndividualWaMessage(params: {
  title: string;
  date: string;
  person: PersonSplitBreakdown;
  calc: SplitBillCalculation;
  paymentNote?: string;
}): string {
  const { title, date, person, calc, paymentNote } = params;
  const lines: string[] = [];
  lines.push(
    `Halo ${person.participant.name}, ini rincian patungan *${title || 'Pesanan Bersama'}* (${formatMediumDateId(date)}):`
  );
  lines.push('');

  if (person.items.length > 0) {
    for (const item of person.items) {
      const shareTag = item.shareCount > 1 ? ` (patungan ${item.shareCount} org)` : '';
      const qtyTag = item.qty > 1 ? ` ${item.qty}x` : '';
      lines.push(`- ${item.name}${qtyTag}${shareTag}: ${formatRupiah(item.rawPrice)}`);
    }
  } else {
    lines.push('- Bagian biaya bersama');
  }

  lines.push('');
  if (person.personalSubtotal > 0) {
    lines.push(`Subtotal pesanan: ${formatRupiah(person.personalSubtotal)}`);
  }
  if (person.discountOrFeeShare < 0) {
    lines.push(
      `Diskon / promo: -${formatRupiah(Math.abs(person.discountOrFeeShare))}`
    );
  } else if (person.discountOrFeeShare > 0) {
    lines.push(`Biaya/pajak proporsional: +${formatRupiah(person.discountOrFeeShare)}`);
  }
  if (person.sharedFeeShare > 0) {
    lines.push(
      `Take Away / biaya bersama (bagi rata ${calc.activeParticipantCount} org): +${formatRupiah(person.sharedFeeShare)}`
    );
  }

  lines.push('');
  lines.push(`Total yang dibayar: *${formatRupiah(person.finalAmount)}*`);
  lines.push(`(Total struk final: ${formatRupiah(calc.finalPaidAmount)})`);

  if (paymentNote?.trim()) {
    lines.push('');
    lines.push(`Transfer ke: ${paymentNote.trim()}`);
  }
  lines.push('Terima kasih!');
  return lines.join('\n');
}

export function buildGroupWaMessage(params: {
  title: string;
  date: string;
  calc: SplitBillCalculation;
  paymentNote?: string;
}): string {
  const { title, date, calc, paymentNote } = params;
  const lines: string[] = [];
  lines.push(
    `*Rekap Split Bill: ${title || 'Pesanan Bersama'}* (${formatMediumDateId(date)})`
  );
  lines.push(`Total Struk Final: *${formatRupiah(calc.finalPaidAmount)}*`);
  if (calc.netAdjustment < 0) {
    lines.push(`Total Diskon: -${formatRupiah(Math.abs(calc.netAdjustment))}`);
  }
  if (calc.sharedSubtotal > 0) {
    lines.push(
      `Biaya Bersama (Take Away/Ongkir): ${formatRupiah(calc.sharedSubtotal)} dibagi rata`
    );
  }
  lines.push('');

  for (const b of calc.breakdowns) {
    if (b.finalAmount <= 0 && b.items.length === 0) continue;
    const itemNames = b.items.map((i) => i.name).join(', ');
    lines.push(
      `- *${b.participant.name}*: *${formatRupiah(b.finalAmount)}*${itemNames ? ` (${itemNames})` : ''}`
    );
  }

  lines.push('');
  lines.push(
    `Cek total: ${formatRupiah(calc.sumOfShares)}${calc.exactMatch ? ' (Pas Rp0 selisih)' : ''}`
  );
  if (paymentNote?.trim()) {
    lines.push(`Transfer ke: ${paymentNote.trim()}`);
  }
  return lines.join('\n');
}

export interface ItemAfterDiscount {
  item: SplitBillItem;
  originalTotal: number;
  /** What this line costs after discount, with shared fees already folded in */
  finalTotal: number;
  /** finalTotal / qty, for lines bought more than once */
  unitFinal: number;
}

export interface ReceiptAfterDiscount {
  /** Menu lines only; fee lines (ongkir, layanan, take away) are folded into these */
  lines: ItemAfterDiscount[];
  grossSubtotal: number;
  menuSubtotal: number;
  sharedSubtotal: number;
  sharedNames: string[];
  finalPaidAmount: number;
  /** Menu price minus what is paid for the menu (fees excluded); negative means tax/extra */
  totalSaving: number;
}

/**
 * Per-menu price after discount, no participants needed.
 * - Discount (menu subtotal vs paid total minus fees) is spread over menu items by price.
 * - Shared fees (ongkir, biaya layanan, take away, ...) are not shown as lines; they are
 *   split evenly per portion, so a 2x line carries two shares.
 * Lines are rounded with largest-remainder so they always add up to finalPaidAmount.
 */
export function computeItemsAfterDiscount(
  items: SplitBillItem[],
  finalPaidAmountInput: number
): ReceiptAfterDiscount {
  const withTotals = items.map((item) => ({
    item,
    qty: Math.max(1, Math.round(item.qty)),
    originalTotal: Math.max(0, Math.round(item.unitPrice * Math.max(1, item.qty))),
  }));
  const grossSubtotal = withTotals.reduce((s, l) => s + l.originalTotal, 0);
  const finalPaidAmount =
    finalPaidAmountInput > 0 ? Math.round(finalPaidAmountInput) : grossSubtotal;

  const menu = withTotals.filter((l) => l.item.mode !== 'shared_equal');
  const shared = withTotals.filter((l) => l.item.mode === 'shared_equal');
  const menuSubtotal = menu.reduce((s, l) => s + l.originalTotal, 0);
  const sharedSubtotal = shared.reduce((s, l) => s + l.originalTotal, 0);

  // Receipt with only fee lines: nothing to fold into, show them as they are
  const visible = menu.length > 0 ? menu : shared;
  const visibleSubtotal = menu.length > 0 ? menuSubtotal : sharedSubtotal;
  const totalUnits = visible.reduce((s, l) => s + l.qty, 0);

  let menuTarget = finalPaidAmount - (menu.length > 0 ? sharedSubtotal : 0);
  let feePool = menu.length > 0 ? sharedSubtotal : 0;
  if (menuTarget < 0) {
    // Paid total is below the fees themselves: spread everything by price instead
    menuTarget = finalPaidAmount;
    feePool = 0;
  }

  const raw = visible.map(
    (l) =>
      (visibleSubtotal > 0 ? (l.originalTotal / visibleSubtotal) * menuTarget : 0) +
      (totalUnits > 0 ? (feePool * l.qty) / totalUnits : 0)
  );
  const rounded = apportionExactIntegers(raw, finalPaidAmount);

  const lines = visible.map((l, idx) => {
    const finalTotal = rounded[idx] ?? 0;
    return {
      item: l.item,
      originalTotal: l.originalTotal,
      finalTotal,
      unitFinal: Math.round(finalTotal / l.qty),
    };
  });

  return {
    lines,
    grossSubtotal,
    menuSubtotal,
    sharedSubtotal,
    sharedNames: menu.length > 0 ? shared.map((l) => l.item.name) : [],
    finalPaidAmount,
    totalSaving: menu.length > 0 ? menuSubtotal - (finalPaidAmount - sharedSubtotal) : grossSubtotal - finalPaidAmount,
  };
}

export function buildReceiptShareMessage(params: {
  title: string;
  date: string;
  receipt: ReceiptAfterDiscount;
  paymentNote?: string;
}): string {
  const { title, date, receipt, paymentNote } = params;
  const out: string[] = [];
  out.push(`*${title || 'Pesanan Bersama'}* (${formatMediumDateId(date)})`);
  const notes: string[] = [];
  if (receipt.totalSaving > 0) notes.push('sudah dipotong diskon');
  if (receipt.sharedNames.length > 0) notes.push(`sudah termasuk ${receipt.sharedNames.join(', ').toLowerCase()}`);
  out.push(notes.length > 0 ? `Harga per menu ${notes.join(' dan ')}:` : 'Harga per menu:');
  out.push('');
  for (const l of receipt.lines) {
    out.push(
      l.item.qty > 1
        ? `- ${l.item.qty}x ${l.item.name}: *${formatRupiah(l.unitFinal)}*/pcs (${formatRupiah(l.finalTotal)})`
        : `- ${l.item.name}: *${formatRupiah(l.finalTotal)}*`
    );
  }
  out.push('');
  out.push(`Total dibayar: *${formatRupiah(receipt.finalPaidAmount)}*`);
  if (receipt.totalSaving > 0) {
    out.push(`Hemat diskon: ${formatRupiah(receipt.totalSaving)}`);
  }
  if (paymentNote?.trim()) {
    out.push(`Transfer ke: ${paymentNote.trim()}`);
  }
  return out.join('\n');
}

export function buildWaDeepLink(phoneWa: string, message: string): string {
  const normalized = normalizeWaPhone(phoneWa);
  const encoded = encodeURIComponent(message);
  return normalized
    ? `https://wa.me/${normalized}?text=${encoded}`
    : `https://wa.me/?text=${encoded}`;
}

export interface ParsedReceiptDraft {
  merchant: string;
  finalTotal: number;
  items: Array<{
    name: string;
    qty: number;
    unitPrice: number;
    isShared: boolean;
  }>;
}

// 100% offline parser for pasted receipt text (e.g. "Kopi Mantan 19.000", "Take Away 2.000", "Total 90.200")
export function parseReceiptTextOffline(rawText: string): ParsedReceiptDraft {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let merchant = '';
  let finalTotal = 0;
  const items: ParsedReceiptDraft['items'] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const lower = line.toLowerCase();

    // Extract rightmost Rupiah number on line
    const priceMatch = line.match(/(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d+(?:\s*(?:rb|ribu)))/i);
    if (!priceMatch) {
      if (!merchant && i === 0 && line.length <= 42) {
        merchant = line;
      }
      continue;
    }

    let rawNumStr = priceMatch[1].toLowerCase().replace(/\s+/g, '');
    let amount = 0;
    if (rawNumStr.endsWith('rb') || rawNumStr.endsWith('ribu')) {
      const n = Number(rawNumStr.replace(/ribu|rb/g, '').replace(',', '.'));
      amount = Math.round(n * 1000);
    } else {
      amount = Number(rawNumStr.replace(/[.,]/g, ''));
    }
    if (!Number.isFinite(amount) || amount <= 0) continue;

    if (
      lower.includes('total') &&
      !lower.includes('subtotal') &&
      !lower.includes('sub total')
    ) {
      finalTotal = amount;
      continue;
    }
    if (lower.includes('subtotal') || lower.includes('sub total') || lower.includes('diskon') || lower.includes('promo')) {
      continue;
    }

    const namePart = line
      .slice(0, priceMatch.index ?? line.length)
      .replace(/[-:•|]+$/, '')
      .trim();

    if (!namePart) continue;

    // Optional leading qty like "2x Roti Coklat"
    const qtyMatch = namePart.match(/^(\d+)\s*[xX]\s+(.+)$/);
    const qty = qtyMatch ? Math.max(1, Number(qtyMatch[1])) : 1;
    const cleanName = qtyMatch ? qtyMatch[2].trim() : namePart;

    items.push({
      name: cleanName,
      qty,
      unitPrice: qty > 1 && amount >= qty * 1000 ? Math.round(amount / qty) : amount,
      isShared: looksLikeSharedFeeItem(cleanName),
    });
  }

  return { merchant, finalTotal, items };
}
