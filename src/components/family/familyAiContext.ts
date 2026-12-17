import { addDaysIso, formatRupiah, parseIsoDate } from '../../engine/date';
import type { FamilyMember, FamilyView } from '../../types/family';
import type { PeriodSummary, Transaction } from '../../types/finance';

interface FamilyAiInput {
  familyName: string;
  members: FamilyMember[];
  me: FamilyMember | null;
  view: FamilyView;
  todayIso: string;
  /** The family book as filtered on screen */
  transactions: Transaction[];
  selectedSummary: PeriodSummary | undefined;
  memberSummaries: { member: FamilyMember; summary: PeriodSummary | null }[];
}

/**
 * A few lines added to Réka's context in family mode: who spent what, so questions like
 * "siapa yang paling boros minggu ini" can be answered. Kept short on purpose.
 */
export function buildFamilyAiContext(input: FamilyAiInput): string {
  const { members, me, view, todayIso, transactions, selectedSummary, memberSummaries } = input;
  if (!members.length) return '';
  const rp = (n: number) => formatRupiah(n);
  const nameOf = (id: string | null | undefined) => {
    const m = members.find((x) => x.id === id);
    if (!m) return 'anggota lain';
    return me && m.id === me.id ? `${m.name} (pengguna)` : m.name;
  };

  const spendBy = (txs: Transaction[], from?: string) => {
    const totals = new Map<string, { expense: number; count: number }>();
    for (const t of txs) {
      if (t.deletedAt || t.type !== 'expense') continue;
      if (from && t.date < from) continue;
      if (t.date > todayIso) continue;
      const key = t.memberId ?? '';
      const cur = totals.get(key) ?? { expense: 0, count: 0 };
      cur.expense += t.amount;
      cur.count += 1;
      totals.set(key, cur);
    }
    return [...totals.entries()]
      .sort((a, b) => b[1].expense - a[1].expense)
      .map(([id, v]) => `${nameOf(id)} ${rp(v.expense)} (${v.count} trx)`)
      .join('; ');
  };

  const dow = parseIsoDate(todayIso).getDay();
  const weekStart = addDaysIso(todayIso, -((dow + 6) % 7));
  const viewLabel = view === 'all' ? 'gabungan semua anggota' : `buku ${nameOf(view)} saja`;

  const lines: string[] = [
    '',
    `## Mode Keluarga: ${input.familyName}`,
    `Pengguna sedang melihat buku keluarga (${viewLabel}). Tiap anggota punya periode gajian sendiri. Setiap transaksi dicatat oleh satu anggota.`,
    `Anggota: ${members
      .map((m) => `${nameOf(m.id)}, ${m.role}, gajian tgl ${m.payday}`)
      .join('; ')}.`,
  ];

  // With one member picked, the on-screen book holds only theirs; every member's running
  // period fills in the rest so "minggu ini" still compares everyone
  const seen = new Set<string>();
  const everyone: Transaction[] = [];
  for (const t of [...transactions, ...memberSummaries.flatMap((x) => x.summary?.transactions ?? [])]) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    everyone.push(t);
  }
  const week = spendBy(everyone, weekStart);
  lines.push(`Pengeluaran minggu ini per anggota (${weekStart} s/d ${todayIso}): ${week || 'belum ada'}.`);

  if (selectedSummary) {
    const period = spendBy(selectedSummary.transactions);
    lines.push(`Pengeluaran per anggota di periode yang dilihat (${selectedSummary.period.label}): ${period || 'belum ada'}.`);
  }

  const active = memberSummaries
    .filter((x) => x.summary)
    .map(
      ({ member, summary }) =>
        `${nameOf(member.id)}: ${summary!.period.label}, keluar ${rp(summary!.totalExpense)}, sisa uang ${rp(summary!.remainingBalance)}, sisa ${summary!.period.remainingDays} hari`
    );
  if (active.length) lines.push(`Periode berjalan tiap anggota: ${active.join('; ')}.`);

  return lines.join('\n');
}
