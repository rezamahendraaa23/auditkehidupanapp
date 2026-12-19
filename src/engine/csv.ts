import type { Category, PaydayPeriod, SavingsGoal, Transaction } from '../types/finance';

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildPeriodCsv(
  period: PaydayPeriod,
  transactions: Transaction[],
  categories: Category[],
  goals: SavingsGoal[]
): string {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const goalMap = new Map(goals.map((g) => [g.id, g.name]));

  const headers = [
    'Tanggal',
    'Jenis',
    'Kategori',
    'Target Tabungan',
    'Nominal (Rp)',
    'Catatan',
    'Periode',
    'ID Transaksi',
  ];

  const typeLabel: Record<Transaction['type'], string> = {
    expense: 'Pengeluaran',
    income: 'Pemasukan',
    saving: 'Tabungan',
    transfer: 'Pindah uang',
  };

  const rows = transactions
    .filter((t) => !t.deletedAt)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
    .map((tx) => [
      tx.date,
      typeLabel[tx.type],
      tx.type === 'saving' ? 'Tabungan' : tx.type === 'transfer' ? 'Pindah uang' : catMap.get(tx.categoryId) ?? tx.categoryId,
      tx.goalId ? goalMap.get(tx.goalId) ?? tx.goalId : '',
      tx.amount,
      tx.note,
      period.label,
      tx.id,
    ]);

  const lines = [headers, ...rows].map((row) => row.map(escapeCsvCell).join(','));
  // Prepend UTF-8 BOM so Indonesian Excel opens cleanly without garbled characters
  return `\uFEFF${lines.join('\r\n')}`;
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
