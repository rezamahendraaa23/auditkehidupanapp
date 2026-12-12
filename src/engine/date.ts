export function toLocalDateIso(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDaysIso(iso: string, days: number): string {
  const dt = parseIsoDate(iso);
  dt.setDate(dt.getDate() + days);
  return toLocalDateIso(dt);
}

export function diffDaysIso(startIso: string, endIso: string): number {
  const a = parseIsoDate(startIso);
  const b = parseIsoDate(endIso);
  const utcA = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
  const utcB = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((utcB - utcA) / 86400000);
}

export function daysInMonth(year: number, monthIndexZeroBased: number): number {
  return new Date(year, monthIndexZeroBased + 1, 0).getDate();
}

const SHORT_MONTHS_ID = [
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
  'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
];

const FULL_MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const SHORT_DAYS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const FULL_DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function formatShortDateId(iso: string): string {
  const dt = parseIsoDate(iso);
  return `${dt.getDate()} ${SHORT_MONTHS_ID[dt.getMonth()]}`;
}

export function formatMediumDateId(iso: string): string {
  const dt = parseIsoDate(iso);
  return `${dt.getDate()} ${SHORT_MONTHS_ID[dt.getMonth()]} ${dt.getFullYear()}`;
}

export function formatFullDateId(iso: string): string {
  const dt = parseIsoDate(iso);
  return `${FULL_DAYS_ID[dt.getDay()]}, ${dt.getDate()} ${FULL_MONTHS_ID[dt.getMonth()]} ${dt.getFullYear()}`;
}

export function formatMonthYearId(year: number, monthIndexZeroBased: number): string {
  return `${FULL_MONTHS_ID[monthIndexZeroBased]} ${year}`;
}

export function formatShortMonthId(monthIndexZeroBased: number): string {
  return SHORT_MONTHS_ID[monthIndexZeroBased];
}

export function formatShortDayId(dayOfWeek: number): string {
  return SHORT_DAYS_ID[dayOfWeek];
}

export function formatDayGroupLabel(iso: string, todayIso: string): string {
  if (iso === todayIso) return 'Hari ini';
  if (iso === addDaysIso(todayIso, -1)) return 'Kemarin';
  return formatFullDateId(iso);
}

export function formatRupiah(amount: number, compact = false): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(Math.round(amount));
  if (compact) {
    if (abs >= 1_000_000_000) {
      return `${sign}Rp${(abs / 1_000_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',')}M`;
    }
    if (abs >= 1_000_000) {
      return `${sign}Rp${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',')}jt`;
    }
    if (abs >= 100_000) {
      return `${sign}Rp${Math.round(abs / 1_000)}rb`;
    }
  }
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}Rp${formatted}`;
}

export function formatRupiahNumberOnly(amount: number, compact = false): string {
  return formatRupiah(amount, compact).replace('Rp', '');
}
