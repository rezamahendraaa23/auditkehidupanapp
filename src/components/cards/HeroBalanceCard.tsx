import React, { useEffect, useMemo, useRef } from 'react';
import type { PeriodSummary } from '../../types/finance';
import { addDaysIso, formatRupiah, formatShortDateId, parseIsoDate } from '../../engine/date';
import { PrivacyAmount } from '../common/PrivacyAmount';
import { useAppStore } from '../../store/useAppStore';
import { GrainAmount } from '../reka-ui/RekaUi';
import { dailyExpenseSeries, dayNameId } from './dailySeries';

interface HeroBalanceCardProps {
  summary: PeriodSummary;
  onQuickAddSalary: () => void;
  /** `origin` is the tapped figure, so the sheet can grow out of it */
  onOpenFlow?: (kind: 'income' | 'expense', origin?: HTMLElement) => void;
  onOpenSavings?: (origin?: HTMLElement) => void;
  /** "Sesuaikan saldo": match the remaining amount to the real balance */
  onAdjustBalance?: () => void;
  /** Overrides "Sisa sampai gajian" / "Sisa akhir periode" (the family pot, for one) */
  label?: string;
}

/**
 * The money left until payday, as one big thin number. A soft light behind it says whether
 * spending runs ahead of the calendar (money used % vs days passed %). Below it, the
 * "ruas harian": one hairline per day of the period, press and slide to read a day.
 */
export const HeroBalanceCard: React.FC<HeroBalanceCardProps> = ({
  summary,
  onQuickAddSalary,
  onOpenFlow,
  onOpenSavings,
  onAdjustBalance,
  label,
}) => {
  const { state } = useAppStore();
  const hidden = state.settings.privacyHidden;
  const { period } = summary;

  // Pace is measured against all the money there was to use, carry-over included. Leftover
  // that went straight into savings nets out, so closing a period never reads as overspending.
  const savedFromCarry = Math.min(summary.totalSavings, summary.adjustmentIncome);
  const available = summary.totalIncome + summary.adjustmentIncome - savedFromCarry;
  const usedPct =
    available > 0
      ? ((summary.totalExpense + summary.totalSavings - savedFromCarry) / available) * 100
      : 0;
  const dayPct = period.isActive ? (period.elapsedDays / Math.max(1, period.totalDays)) * 100 : 100;
  const hasIncome = available > 0;
  const ahead = usedPct <= dayPct;

  const series = useMemo(() => dailyExpenseSeries(summary), [summary]);
  const max = Math.max(1, ...series.values.slice(0, series.elapsed));

  const ruasRef = useRef<HTMLDivElement>(null);
  const capLeftRef = useRef<HTMLSpanElement>(null);
  const capRightRef = useRef<HTMLSpanElement>(null);
  const pickRef = useRef(-1);
  const clearTimer = useRef(0);

  const capLeft = `Uang terpakai ${Math.round(usedPct)}%`;
  const capRight = period.isActive
    ? `Hari ke-${period.elapsedDays} dari ${period.totalDays}`
    : `Periode selesai, ${period.totalDays} hari`;

  // Scrubbing writes straight to the DOM: no React render per finger move
  const showDay = (i: number) => {
    const box = ruasRef.current;
    if (!box || i === pickRef.current) return;
    const spans = box.children;
    if (pickRef.current >= 0) spans[pickRef.current]?.classList.remove('is-pick');
    spans[i]?.classList.add('is-pick');
    pickRef.current = i;
    const iso = addDaysIso(period.startDate, i);
    if (capLeftRef.current) {
      capLeftRef.current.textContent = `${dayNameId(parseIsoDate(iso))}, ${formatShortDateId(iso)}`;
    }
    const right = capRightRef.current;
    if (right) {
      if (i >= series.elapsed) {
        right.textContent = 'belum lewat';
        right.className = '';
      } else {
        right.textContent = formatRupiah(series.values[i]);
        right.className = `num-tabular ${hidden ? 'privacy-amount is-hidden' : ''}`;
        right.style.fontWeight = '600';
        right.style.color = 'var(--text-primary)';
      }
    }
  };
  const resetCap = () => {
    const box = ruasRef.current;
    if (box && pickRef.current >= 0) box.children[pickRef.current]?.classList.remove('is-pick');
    pickRef.current = -1;
    if (capLeftRef.current) capLeftRef.current.textContent = capLeft;
    const right = capRightRef.current;
    if (right) {
      right.textContent = capRight;
      right.className = '';
      right.style.fontWeight = '';
      right.style.color = '';
    }
  };
  const pickAt = (clientX: number) => {
    const box = ruasRef.current;
    if (!box) return;
    const r = box.getBoundingClientRect();
    const n = series.values.length;
    const i = Math.max(0, Math.min(n - 1, Math.floor(((clientX - r.left) / Math.max(1, r.width)) * n)));
    showDay(i);
  };

  // Long-press the big amount to match it to the real balance. A timer, not state: holding
  // the finger down renders nothing until the press completes.
  const pressRef = useRef<{ t: number; x: number; y: number } | null>(null);
  useEffect(
    () => () => {
      if (pressRef.current) window.clearTimeout(pressRef.current.t);
    },
    []
  );
  const cancelPress = () => {
    if (pressRef.current) window.clearTimeout(pressRef.current.t);
    pressRef.current = null;
  };
  const longPress = {
    onPointerDown: (e: React.PointerEvent) => {
      cancelPress();
      const t = window.setTimeout(() => {
        pressRef.current = null;
        onAdjustBalance?.();
      }, 550);
      pressRef.current = { t, x: e.clientX, y: e.clientY };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const p = pressRef.current;
      if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) cancelPress();
    },
    onPointerUp: cancelPress,
    onPointerCancel: cancelPress,
    onPointerLeave: cancelPress,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    title: 'Tekan lama untuk menyesuaikan saldo',
  };

  const amountText = formatRupiah(summary.remainingBalance);
  const statusWord = !hasIncome
    ? null
    : ahead
      ? 'lebih hemat dari jadwal'
      : 'lebih cepat dari jadwal';

  return (
    <section
      aria-label="Ringkasan sisa dana, pemasukan, pengeluaran, dan tabungan"
      className={`rk-hero ${hasIncome ? (ahead ? 'is-ahead' : 'is-behind') : ''}`}
    >
      <div className="rk-hero-head">
        <div className="rk-k">
          {label ?? (period.isActive ? 'Sisa sampai gajian' : 'Sisa akhir periode')}
          {statusWord && (
            <span className={`rk-status ${ahead ? 'st-ok' : 'st-over'}`}>{statusWord}</span>
          )}
        </div>
        {period.isActive && onAdjustBalance && (
          <button type="button" className="rk-adjust rk-press" onClick={onAdjustBalance}>
            Sesuaikan saldo
          </button>
        )}
      </div>

      <div
        className={`rk-big ${amountText.length > 13 ? 'is-long' : ''} ${period.isActive && onAdjustBalance ? 'is-pressable' : ''}`}
        {...(period.isActive && onAdjustBalance ? longPress : {})}
      >
        {hidden ? (
          <>
            <span className="sr-only">Nominal disembunyikan</span>
            <span aria-hidden="true" className="rk-blur">
              <GrainAmount value={summary.remainingBalance} />
            </span>
          </>
        ) : (
          <GrainAmount value={summary.remainingBalance} rollOnMount roll />
        )}
      </div>

      <div className="rk-cap">
        {period.isActive ? (
          <>
            Aman dipakai <b><PrivacyAmount amount={summary.dailySafeSpend} compact /></b> per hari,{' '}
            {Math.max(0, period.remainingDays)} hari lagi
            {period.nextPaydayReason && (
              <span className="block" style={{ marginTop: 4, fontSize: 12 }} title={period.nextPaydayReason}>
                Gajian {formatShortDateId(period.nextEstimatedPayday)}. {period.nextPaydayReason}
              </span>
            )}
          </>
        ) : (
          <>Gajian berikutnya {formatShortDateId(period.nextEstimatedPayday)}</>
        )}
      </div>

      {period.isActive && summary.salaryIncome === 0 && (
        <button type="button" onClick={onQuickAddSalary} className="rk-ghost rk-press">
          Catat gaji
        </button>
      )}

      <div
        ref={ruasRef}
        className="rk-ruas"
        data-swipe-ignore="true"
        data-pull-ignore="true"
        role="img"
        aria-label={`Pengeluaran per hari, ${period.totalDays} hari periode ini`}
        onPointerDown={(e) => {
          window.clearTimeout(clearTimer.current);
          e.currentTarget.setPointerCapture(e.pointerId);
          pickAt(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' || e.buttons) pickAt(e.clientX);
        }}
        onPointerUp={(e) => {
          if (e.pointerType !== 'mouse') clearTimer.current = window.setTimeout(resetCap, 1400);
        }}
        onPointerCancel={resetCap}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') resetCap();
        }}
      >
        {series.values.map((v, i) => {
          const future = i >= series.elapsed;
          const today = period.isActive && i === series.elapsed - 1;
          const h = Math.max(3 / 44, v / max);
          return (
            <span
              key={i}
              className={`${future ? 'is-future' : ''} ${today ? 'is-today' : ''}`}
              style={{ ['--h' as string]: h.toFixed(3), ['--i' as string]: i } as React.CSSProperties}
            >
              <b />
            </span>
          );
        })}
      </div>
      <div className="rk-ruas-cap" aria-live="polite">
        <span ref={capLeftRef}>{capLeft}</span>
        <span ref={capRightRef}>{capRight}</span>
      </div>

      <div className="rk-trio">
        <button
          type="button"
          onClick={(e) => onOpenFlow?.('income', e.currentTarget)}
          aria-label="Lihat sumber pemasukan"
          className="rk-press"
        >
          <span>Masuk</span>
          <strong>
            <PrivacyAmount animate amount={summary.totalIncome} compact />
          </strong>
        </button>
        <button
          type="button"
          onClick={(e) => onOpenFlow?.('expense', e.currentTarget)}
          aria-label="Lihat pengeluaran per kategori"
          className="rk-press"
        >
          <span>Keluar</span>
          <strong>
            <PrivacyAmount animate amount={summary.totalExpense} compact />
          </strong>
        </button>
        <button
          type="button"
          onClick={(e) => onOpenSavings?.(e.currentTarget)}
          aria-label="Lihat tabungan"
          className="rk-press"
          disabled={!onOpenSavings}
        >
          <span>Ditabung</span>
          <strong>
            <PrivacyAmount animate amount={summary.totalSavings} compact />
          </strong>
        </button>
      </div>
    </section>
  );
};
