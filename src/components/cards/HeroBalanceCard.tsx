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

const FLOW_CELL_CLASS = 'pressable block w-full rounded-lg px-2.5 text-left';

// Compact, high-contrast Hero showing Sisa Dana + 3-column Inflow / Outflow / Tabungan strip.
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

  if (isDark) {
    const useFullSplit = summary.totalIncome === 0 || remainingRatio >= 54;
    const whiteWidthPct =
      summary.totalIncome === 0 ? 100 : Math.min(92, Math.max(58, remainingRatio));

    return (
      <section
        aria-label="Ringkasan sisa dana, pemasukan, pengeluaran, dan tabungan"
        className="overflow-hidden rounded-[22px] border"
        style={{
          borderColor: 'rgba(255,255,255,0.12)',
          backgroundColor: '#141418',
          boxShadow: '0 10px 24px rgba(0, 0, 0, 0.42)',
        }}
      >
        {/* Top compact Split-Slab Balance (~92px) */}
        {useFullSplit ? (
          <div className="relative flex min-h-[90px] items-stretch">
            <div
              className="relative z-10 flex flex-col justify-between px-4 py-3 transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                width: `${whiteWidthPct}%`,
                backgroundColor: '#F5F6F8',
                color: '#09090B',
              }}
            >
              <div className="truncate text-[11px] font-semibold text-zinc-600">
                {summary.period.isActive
                  ? `Sisa dana · ${summary.period.remainingDays} hr ke ${formatShortDateId(summary.period.nextEstimatedPayday)}`
                  : `Sisa akhir · ${summary.period.totalDays} hari`}
              </div>

              <div className="mt-1 text-[28px] font-bold leading-none tracking-tight text-zinc-950">
                <PrivacyAmount
                  amount={summary.remainingBalance}
                  compact={whiteWidthPct < 74}
                />
              </div>
            </div>

            {whiteWidthPct < 98 && (
              <div
                className="flex flex-1 flex-col items-end justify-between px-3 py-3 text-right"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(-45deg, rgba(255,255,255,0.025) 0 4px, transparent 4px 10px)',
                }}
              >
                <span className="num-tabular text-xs font-bold text-zinc-200">
                  {Math.round(remainingRatio)}% sisa
                </span>
                {summary.period.nextPaydayReason ? (
                  <span
                    className="rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-300"
                    title={summary.period.nextPaydayReason}
                  >
                    Tgl libur
                  </span>
                ) : (
                  <span className="text-[10px] font-medium text-zinc-500">
                    -{Math.round(100 - remainingRatio)}% pakai
                  </span>
                )}
              </div>
            )}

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
        ) : (
          <div className="px-4 py-3 text-white">
            <div className="flex items-center justify-between text-[11px] text-zinc-300">
              <span>
                Sisa · {summary.period.remainingDays} hr ke{' '}
                <strong className="text-white">
                  {formatShortDateId(summary.period.nextEstimatedPayday)}
                </strong>
              </span>
              <span className="num-tabular rounded-full bg-white/12 px-2 py-0.5 font-bold">
                {Math.round(remainingRatio)}% sisa
              </span>
            </div>
            <div className="mt-1 text-[28px] font-bold leading-none">
              <PrivacyAmount amount={summary.remainingBalance} />
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/12">
              <div
                className="h-full rounded-full bg-white transition-all duration-500"
                style={{ width: `${Math.max(4, remainingRatio)}%` }}
              />
            </div>
          </div>
        )}

        {/* Compact 3-column Inflow / Outflow / Tabungan metric bar */}
        <div
          className="grid grid-cols-3 divide-x border-t px-1 py-2.5"
          style={{
            borderColor: 'rgba(255,255,255,0.08)',
            backgroundColor: '#0D0D11',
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
              <PrivacyAmount amount={summary.totalIncome} compact />
            </div>
          </button>
          <button
            type="button"
            onClick={() => onOpenFlow?.('expense')}
            aria-label="Lihat pengeluaran per kategori"
            className={FLOW_CELL_CLASS}
            style={{ borderColor: 'rgba(255,255,255,0.08)' }}
          >
            <div className="flex items-center gap-0.5 text-[10px] font-medium text-zinc-400">
              Keluar <AppIcon name="chevron-right" size={10} />
            </div>
            <div className="mt-0.5 text-[13px] font-bold text-rose-300">
              <PrivacyAmount amount={summary.totalExpense} compact />
            </div>
          </button>
          <div className="px-2.5" style={{ borderColor: 'rgba(255,255,255,0.08)' }}>
            <div className="text-[10px] font-medium text-zinc-400">Tabungan</div>
            <div className="mt-0.5 text-[13px] font-bold text-emerald-300">
              <PrivacyAmount amount={summary.totalSavings} compact />
            </div>
          </div>
        </div>
      </section>
    );
  }

  // Light Mode: Sleek Compact 3D Radial Midnight-Navy Hero with 3-column Inflow/Outflow/Tabungan
  return (
    <section
      aria-label="Ringkasan sisa dana, pemasukan, pengeluaran, dan tabungan"
      className="overflow-hidden rounded-[22px] text-white"
      style={{
        background: 'linear-gradient(180deg, #171D2B 0%, #10141F 100%)',
        boxShadow: '0 10px 24px rgba(11, 18, 34, 0.16)',
      }}
    >
      <div className="px-4 pb-3 pt-3.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-slate-300">
            Sisa · {summary.period.remainingDays} hr ke{' '}
            <strong className="text-white">
              {formatShortDateId(summary.period.nextEstimatedPayday)}
            </strong>
          </span>
          {summary.period.isActive && summary.salaryIncome === 0 ? (
            <button
              type="button"
              onClick={onQuickAddSalary}
              className="pressable rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-slate-950"
            >
              + Catat Gaji
            </button>
          ) : (
            <span className="num-tabular rounded-full bg-white/14 px-2 py-0.5 text-[11px] font-semibold">
              {Math.round(remainingRatio)}% sisa
            </span>
          )}
        </div>

        <div className="mt-1 text-[28px] font-bold leading-none">
          <PrivacyAmount amount={summary.remainingBalance} />
        </div>

        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-white/16">
          <div
            className="h-full rounded-full bg-white transition-all duration-500"
            style={{
              width: `${summary.totalIncome > 0 ? Math.max(4, remainingRatio) : 0}%`,
            }}
          />
        </div>
      </div>

      <div className="grid grid-cols-3 divide-x divide-white/10 bg-black/22 px-1 py-2.5">
        <button
          type="button"
          onClick={() => onOpenFlow?.('income')}
          aria-label="Lihat sumber pemasukan"
          className={FLOW_CELL_CLASS}
        >
          <div className="flex items-center gap-0.5 text-[10px] text-slate-300">
            Masuk <AppIcon name="chevron-right" size={10} />
          </div>
          <div className="mt-0.5 text-[13px] font-bold text-sky-200">
            <PrivacyAmount amount={summary.totalIncome} compact />
          </div>
        </button>
        <button
          type="button"
          onClick={() => onOpenFlow?.('expense')}
          aria-label="Lihat pengeluaran per kategori"
          className={FLOW_CELL_CLASS}
        >
          <div className="flex items-center gap-0.5 text-[10px] text-slate-300">
            Keluar <AppIcon name="chevron-right" size={10} />
          </div>
          <div className="mt-0.5 text-[13px] font-bold text-rose-200">
            <PrivacyAmount amount={summary.totalExpense} compact />
          </div>
        </button>
        <div className="px-2.5">
          <div className="text-[10px] text-slate-300">Tabungan</div>
          <div className="mt-0.5 text-[13px] font-bold text-emerald-300">
            <PrivacyAmount amount={summary.totalSavings} compact />
          </div>
        </div>
      </div>
    </section>
  );
};
