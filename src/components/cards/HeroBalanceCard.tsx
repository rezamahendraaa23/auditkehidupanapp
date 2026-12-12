import React from 'react';
import type { PeriodSummary } from '../../types/finance';
import { formatShortDateId } from '../../engine/date';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { useAppStore } from '../../store/useAppStore';

interface HeroBalanceCardProps {
  summary: PeriodSummary;
  onQuickAddSalary: () => void;
}

export const HeroBalanceCard: React.FC<HeroBalanceCardProps> = ({
  summary,
  onQuickAddSalary,
}) => {
  const { state } = useAppStore();
  const isDark = state.settings.theme === 'dark';

  const usedAmount = summary.totalExpense + summary.totalSavings;
  const remainingRatio =
    summary.totalIncome > 0
      ? Math.min(100, Math.max(0, (summary.remainingBalance / summary.totalIncome) * 100))
      : 100;

  // Dark Mode: Signature dual-split full-bleed Hero Slab directly inspired by Reference 5!
  // The white portion visually shrinks as spending grows; when remaining < 58% we switch
  // the split bar below cleanly so text contrast NEVER crosses the white/dark boundary (WCAG AA).
  if (isDark) {
    const useFullSplitVisual = summary.totalIncome === 0 || remainingRatio >= 56;
    const whiteWidthPct =
      summary.totalIncome === 0
        ? 100
        : Math.min(96, Math.max(58, remainingRatio));

    return (
      <section
        aria-label="Ringkasan sisa dana periode"
        className="overflow-hidden rounded-[26px] border shadow-xl"
        style={{
          borderColor: 'rgba(255,255,255,0.14)',
          background: 'linear-gradient(155deg, #1B1B22 0%, #101014 100%)',
          boxShadow: '0 14px 36px rgba(0, 0, 0, 0.55)',
        }}
      >
        <div className="relative min-h-[154px] overflow-hidden">
          {useFullSplitVisual ? (
            <>
              {/* Luminous sculpted 3D platinum-white left slab filling proportional width */}
              <div
                className="relative z-10 flex min-h-[154px] flex-col justify-between p-5 transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  width: `${whiteWidthPct}%`,
                  background:
                    'linear-gradient(155deg, #FFFFFF 0%, #F2F3F6 62%, #E5E7EE 100%)',
                  color: '#09090B',
                  boxShadow:
                    '6px 0 24px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,1)',
                }}
              >
                <div className="text-[13px] font-semibold text-zinc-700">
                  {summary.period.isActive
                    ? `Sisa · Sisa ${summary.period.remainingDays} hari`
                    : `Sisa akhir · ${summary.period.totalDays} hari`}
                </div>

                <div className="my-2 text-[36px] font-bold leading-none tracking-tight text-zinc-950">
                  <PrivacyAmount amount={summary.remainingBalance} compact={whiteWidthPct < 72} />
                </div>

                <div className="text-xs font-medium text-zinc-700">
                  <PrivacyAmount amount={summary.totalExpense} compact /> terpakai · Masuk{' '}
                  <PrivacyAmount amount={summary.totalIncome} compact />
                </div>
              </div>

              {/* Right dark consumed cavity indicator */}
              {whiteWidthPct < 96 && (
                <div
                  className="pointer-events-none absolute inset-y-0 right-0 flex flex-col items-end justify-between p-3.5 text-right"
                  style={{ width: `${100 - whiteWidthPct}%` }}
                  aria-hidden="true"
                >
                  <span className="num-tabular text-[11px] font-bold text-zinc-400">
                    -{Math.round(100 - remainingRatio)}%
                  </span>
                  <span className="text-[10px] font-medium text-zinc-500">
                    Terpakai
                  </span>
                </div>
              )}
            </>
          ) : (
            /* High-contrast obsidian mode when >44% already spent so text never straddles split edge */
            <div className="flex min-h-[154px] flex-col justify-between p-5 text-white">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-zinc-300">
                  {summary.period.isActive
                    ? `Sisa dana · Sisa ${summary.period.remainingDays} hari`
                    : `Sisa akhir · ${summary.period.totalDays} hari`}
                </span>
                <span className="num-tabular rounded-full bg-white/12 px-2.5 py-0.5 text-xs font-bold text-white">
                  {Math.round(remainingRatio)}% tersisa
                </span>
              </div>

              <div className="my-2 text-[36px] font-bold leading-none tracking-tight text-white">
                <PrivacyAmount amount={summary.remainingBalance} />
              </div>

              <div>
                <div className="mb-2 h-2.5 w-full overflow-hidden rounded-full bg-white/12">
                  <div
                    className="h-full rounded-full bg-white transition-all duration-500"
                    style={{ width: `${Math.max(4, remainingRatio)}%` }}
                  />
                </div>
                <div className="text-xs text-zinc-300">
                  <PrivacyAmount amount={usedAmount} compact /> keluar & tabung · Masuk{' '}
                  <PrivacyAmount amount={summary.totalIncome} compact />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sleek payday metadata strip */}
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-3 text-xs"
          style={{
            borderColor: 'rgba(255,255,255,0.08)',
            backgroundColor: '#0E0E12',
            color: '#E4E4E7',
          }}
        >
          <div>
            <span className="text-zinc-400">
              {summary.period.isActive ? 'Gajian berikut: ' : 'Gajian periode berikut: '}
            </span>
            <strong className="font-semibold text-white">
              {formatShortDateId(summary.period.nextEstimatedPayday)}
            </strong>
            {summary.period.nextPaydayReason && (
              <span className="ml-1.5 text-[11px] font-medium text-amber-300">
                ({summary.period.nextPaydayReason})
              </span>
            )}
          </div>

          {summary.period.isActive && summary.salaryIncome === 0 && (
            <button
              type="button"
              onClick={onQuickAddSalary}
              className="pressable rounded-full bg-white px-3 py-1 text-xs font-bold text-zinc-950"
            >
              Catat Gaji
            </button>
          )}
        </div>
      </section>
    );
  }

  // Light Mode: Deep 3D Radial Midnight-Navy Hero inspired directly by References 8 & 9!
  return (
    <section
      aria-label="Ringkasan sisa dana periode"
      className="overflow-hidden rounded-[26px] text-white"
      style={{
        background:
          'radial-gradient(circle at 86% 18%, #2E4D82 0%, #14223F 52%, #0B1222 100%)',
        boxShadow:
          '0 16px 34px rgba(11, 18, 34, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.22)',
      }}
    >
      <div className="p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-medium text-slate-300">
            {summary.period.isActive
              ? `Sisa Dana · Sisa ${summary.period.remainingDays} hari`
              : `Sisa Akhir Periode · ${summary.period.totalDays} hari`}
          </span>
          {summary.totalIncome > 0 && (
            <span className="num-tabular rounded-full bg-white/14 px-2.5 py-0.5 text-xs font-semibold text-white">
              {Math.round(remainingRatio)}% tersisa
            </span>
          )}
        </div>

        <div className="mt-2 text-[36px] font-bold leading-none tracking-tight text-white">
          <PrivacyAmount amount={summary.remainingBalance} />
        </div>

        <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-white/16">
          <div
            className="h-full rounded-full bg-white transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{
              width: `${summary.totalIncome > 0 ? Math.max(4, remainingRatio) : 0}%`,
            }}
          />
        </div>

        {/* 3-column mini footer matching Reference 9 */}
        <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/12 pt-3.5">
          <div>
            <div className="text-[11px] text-slate-300">Pemasukan</div>
            <div className="mt-0.5 text-sm font-bold text-white">
              <PrivacyAmount amount={summary.totalIncome} compact />
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-300">Ditabung</div>
            <div className="mt-0.5 text-sm font-bold text-emerald-300">
              <PrivacyAmount amount={summary.totalSavings} compact />
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-300">Terpakai</div>
            <div className="mt-0.5 text-sm font-bold text-white">
              <PrivacyAmount amount={summary.totalExpense} compact />
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 bg-black/25 px-5 py-2.5 text-xs text-slate-200">
        <div>
          <span className="text-slate-300">Gajian berikut: </span>
          <strong className="font-semibold text-white">
            {formatShortDateId(summary.period.nextEstimatedPayday)}
          </strong>
          {summary.period.nextPaydayReason && (
            <span className="ml-1 text-[11px] text-amber-300">
              ({summary.period.nextPaydayReason})
            </span>
          )}
        </div>
        {summary.period.isActive && summary.salaryIncome === 0 && (
          <button
            type="button"
            onClick={onQuickAddSalary}
            className="pressable rounded-full bg-white px-3 py-1 text-xs font-bold text-slate-950"
          >
            Catat Gaji
          </button>
        )}
      </div>
    </section>
  );
};
