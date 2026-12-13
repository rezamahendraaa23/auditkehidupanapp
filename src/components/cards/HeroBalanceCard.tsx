import React from 'react';
import type { PeriodSummary } from '../../types/finance';
import { formatShortDateId } from '../../engine/date';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { useAppStore } from '../../store/useAppStore';
import { AppIcon } from '../icons/Icons';

interface HeroBalanceCardProps {
  summary: PeriodSummary;
  onQuickAddSalary: () => void;
  onOpenFlow?: (kind: 'income' | 'expense') => void;
}

// Flat cells with explicit dividers: a rounded button inside a divide-x grid drew a curved white edge
const FLOW_CELL_CLASS =
  'pressable block w-full px-2.5 text-left focus:outline-none focus-visible:bg-white/10';
const CELL_DIVIDER: React.CSSProperties = { borderLeft: '1px solid rgba(255,255,255,0.1)' };

// Compact, high-contrast Battery-Drain Hero showing full exact Sisa Dana with
// pixel-exact split mirror typography (black over white fill, white over dark drained area).
export const HeroBalanceCard: React.FC<HeroBalanceCardProps> = ({
  summary,
  onQuickAddSalary,
  onOpenFlow,
}) => {
  const { state } = useAppStore();
  const isDark = state.settings.theme === 'dark';

  const remainingRatio =
    summary.totalIncome > 0
      ? Math.min(100, Math.max(0, (summary.remainingBalance / summary.totalIncome) * 100))
      : 100;

  const fillPct = summary.totalIncome === 0 ? 100 : remainingRatio;
  const clipRightPct = Math.max(0, Math.min(100, 100 - fillPct));

  const periodCaption = summary.period.isActive
    ? `Sisa dana · ${summary.period.remainingDays} hr ke ${formatShortDateId(summary.period.nextEstimatedPayday)}`
    : `Sisa akhir · ${summary.period.totalDays} hari`;

  const renderBatteryContent = (variant: 'dark-bg' | 'light-fill') => {
    const isLightFill = variant === 'light-fill';
    return (
      <div className="flex min-h-[92px] items-stretch justify-between gap-2 px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-col justify-between">
          <div
            className="truncate text-[11px] font-semibold"
            style={{ color: isLightFill ? '#52525B' : '#A1A1AA' }}
          >
            {periodCaption}
          </div>
          <div
            className="mt-1 whitespace-nowrap text-[26px] font-bold leading-none tracking-tight"
            style={{ color: isLightFill ? '#09090B' : '#F5F6F8' }}
          >
            <PrivacyAmount animate amount={summary.remainingBalance} />
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end justify-between text-right">
          <span
            className="num-tabular text-xs font-bold"
            style={{ color: isLightFill ? '#09090B' : '#E4E4E7' }}
          >
            {Math.round(remainingRatio)}% sisa
          </span>
          {summary.period.nextPaydayReason ? (
            <span
              className="rounded-md px-1.5 py-0.5 text-[9.5px] font-bold"
              style={{
                backgroundColor: isLightFill
                  ? 'rgba(180, 83, 9, 0.14)'
                  : 'rgba(245, 158, 11, 0.2)',
                color: isLightFill ? '#92400E' : '#FCD34D',
              }}
              title={summary.period.nextPaydayReason}
            >
              Tgl libur
            </span>
          ) : (
            <span
              className="num-tabular text-[10px] font-medium"
              style={{ color: isLightFill ? '#52525B' : '#71717A' }}
            >
              -{Math.round(100 - remainingRatio)}% pakai
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label="Ringkasan sisa dana, pemasukan, pengeluaran, dan tabungan"
      className="overflow-hidden rounded-[22px] border"
      style={{
        borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.14)',
        backgroundColor: isDark ? '#141418' : '#121726',
        boxShadow: isDark
          ? '0 10px 24px rgba(0, 0, 0, 0.42)'
          : '0 10px 24px rgba(11, 18, 34, 0.16)',
      }}
    >
      {/* Top Battery-Drain Split-Slab with exact pixel-mirrored text colors */}
      <div
        className="relative overflow-hidden"
        style={{
          backgroundImage:
            'repeating-linear-gradient(-45deg, rgba(255,255,255,0.03) 0 4px, transparent 4px 10px)',
        }}
      >
        {/* Base Layer: Dark drained surface + White text */}
        {renderBatteryContent('dark-bg')}

        {/* Clipped Overlay Layer: White battery fill + Black text (splits right through digits!) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundColor: '#F5F6F8',
            clipPath: `inset(0 ${clipRightPct}% 0 0)`,
            WebkitClipPath: `inset(0 ${clipRightPct}% 0 0)`,
            transition: 'clip-path 500ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          {renderBatteryContent('light-fill')}
        </div>

        {summary.period.isActive && summary.salaryIncome === 0 && (
          <button
            type="button"
            onClick={onQuickAddSalary}
            className="pressable absolute bottom-2.5 right-3 z-20 rounded-full bg-zinc-950 px-3 py-1 text-[11px] font-bold text-white shadow-md"
          >
            + Catat Gaji
          </button>
        )}
      </div>

      {/* Compact 3-column Inflow / Outflow / Tabungan metric bar */}
      <div
        className="grid grid-cols-3 border-t px-1 py-2.5"
        style={{
          borderColor: 'rgba(255,255,255,0.08)',
          backgroundColor: isDark ? '#0D0D11' : '#0B101C',
        }}
      >
        <button
          type="button"
          onClick={() => onOpenFlow?.('income')}
          aria-label="Lihat sumber pemasukan"
          className={FLOW_CELL_CLASS}
        >
          <div className="flex items-center gap-0.5 text-[10px] font-medium text-zinc-400">
            Masuk <AppIcon name="chevron-right" size={10} />
          </div>
          <div className="mt-0.5 text-[13px] font-bold text-blue-300">
            <PrivacyAmount animate amount={summary.totalIncome} compact />
          </div>
        </button>
        <button
          type="button"
          onClick={() => onOpenFlow?.('expense')}
          aria-label="Lihat pengeluaran per kategori"
          className={FLOW_CELL_CLASS}
          style={CELL_DIVIDER}
        >
          <div className="flex items-center gap-0.5 text-[10px] font-medium text-zinc-400">
            Keluar <AppIcon name="chevron-right" size={10} />
          </div>
          <div className="mt-0.5 text-[13px] font-bold text-rose-300">
            <PrivacyAmount animate amount={summary.totalExpense} compact />
          </div>
        </button>
        <div className="px-2.5" style={CELL_DIVIDER}>
          <div className="text-[10px] font-medium text-zinc-400">Tabungan</div>
          <div className="mt-0.5 text-[13px] font-bold text-emerald-300">
            <PrivacyAmount animate amount={summary.totalSavings} compact />
          </div>
        </div>
      </div>
    </section>
  );
};
