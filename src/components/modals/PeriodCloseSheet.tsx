import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { useSheetMotion } from '../common/useSheetMotion';
import { ModalPortal } from '../common/ModalPortal';
import { AppIcon } from '../icons/Icons';
import { GrainAmount, GrainRow, Ruas } from '../reka-ui/RekaUi';
import { RekaBuddy } from '../ai/RekaBuddy';
import { editGroupedInteger, formatNumberInputValue } from '../../engine/numberInput';
import { formatRupiah, formatShortDateId } from '../../engine/date';
import { computeGoalsProgress } from '../../engine/analytics';
import { goalAssetKind } from '../../engine/assets';
import { PrivacyAmount, maskAmounts } from '../common/PrivacyAmount';
import {
  computeCloseReconcile,
  computeReconcile,
  pickSuggestedGoal,
  recommendLeftoverSplit,
  type ReconcileResult,
} from '../../engine/periodClose';
import './periodClose.css';

const rp = (n: number) => formatRupiah(n);

/** Plain digits typed on the phone's number keyboard, regrouped with dots as you type */
const AmountInput: React.FC<{
  id: string;
  digits: string;
  onDigits: (digits: string) => void;
  size?: 'big' | 'small';
  autoFocusDelay?: number;
  label: string;
  /** Typing "-" (where the keyboard has it) flips the sign instead of being dropped */
  onMinus?: (negative: boolean) => void;
}> = ({ id, digits, onDigits, size = 'big', autoFocusDelay, label, onMinus }) => {
  const ref = useRef<HTMLInputElement>(null);
  const caretRef = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const caret = caretRef.current;
    if (!el || caret === null) return;
    caretRef.current = null;
    if (document.activeElement === el) el.setSelectionRange(caret, caret);
  });
  useEffect(() => {
    if (autoFocusDelay === undefined) return;
    const t = window.setTimeout(() => ref.current?.focus(), autoFocusDelay);
    return () => window.clearTimeout(t);
  }, [autoFocusDelay]);
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        ref={ref}
        id={id}
        type="text"
        inputMode="numeric"
        pattern={onMinus ? '-?[0-9.]*' : '[0-9.]*'}
        enterKeyHint="done"
        autoComplete="off"
        placeholder="0"
        value={digits === '' ? '' : formatNumberInputValue(Number(digits))}
        onChange={(e) => {
          const el = e.target;
          if (onMinus && el.value.includes('-')) onMinus(true);
          const next = editGroupedInteger(digits === '0' ? '' : digits, el.value, el.selectionStart ?? el.value.length);
          // A lone 0 is a real answer here (an empty wallet), keep it
          const typedZero = next.digits === '' && /0/.test(el.value);
          caretRef.current = typedZero ? 1 : next.caret;
          onDigits(typedZero ? '0' : next.digits);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
        className={`pc-input num-tabular ${size === 'small' ? 'is-small' : ''}`}
        style={{ fieldSizing: 'content' } as React.CSSProperties}
      />
    </>
  );
};

type Step = 'balance' | 'result' | 'leftover';

/**
 * "Tutup periode lalu" (after a new salary) and "Sesuaikan saldo" (any time).
 * Step 1 matches the books to the real balance; step 2 decides what the leftover does.
 */
export const PeriodCloseSheet: React.FC = () => {
  const {
    state,
    periods,
    todayIso,
    pendingPeriodClose: livePending,
    periodCloseMode,
    dismissPeriodCloseSheet,
    recordBalanceReconcile,
    recordLeftoverPlan,
  } = useAppStore();

  const open = periodCloseMode !== null && (periodCloseMode === 'adjust' || livePending !== null);
  const sheet = useSheetMotion(open, dismissPeriodCloseSheet);

  // Keep the last mode and period on screen while the sheet slides away (closing the
  // period clears the pending one in the same moment)
  const lastModeRef = useRef(periodCloseMode ?? 'adjust');
  if (periodCloseMode) lastModeRef.current = periodCloseMode;
  const mode = periodCloseMode ?? lastModeRef.current;
  const lastPendingRef = useRef(livePending);
  if (livePending) lastPendingRef.current = livePending;
  const pendingPeriodClose = open ? livePending : lastPendingRef.current;
  const isClose = mode === 'close' && pendingPeriodClose !== null;

  const [step, setStep] = useState<Step>('balance');
  const [actualDigits, setActualDigits] = useState('');
  const [negative, setNegative] = useState(false);
  const [reconcile, setReconcile] = useState<ReconcileResult | null>(null);
  const [leftover, setLeftover] = useState(0);
  const [savingsDigits, setSavingsDigits] = useState('');
  const [goalId, setGoalId] = useState<string | null>(null);

  // Fresh start every time the sheet opens
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const openKey = open ? `${mode}:${pendingPeriodClose?.triggerTransactionId ?? ''}` : null;
  if (openKey !== openedFor) {
    setOpenedFor(openKey);
    if (openKey) {
      setStep('balance');
      setActualDigits('');
      setNegative(false);
      setReconcile(null);
      setLeftover(0);
      setSavingsDigits('');
      setGoalId(null);
    }
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissPeriodCloseSheet();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, dismissPeriodCloseSheet]);

  const hidden = state.settings.privacyHidden;
  const mask = (text: string) => maskAmounts(text, hidden);
  /** Big gold-grain amount, or the blurred privacy amount when privacy mode is on */
  const money = (n: number) => (hidden ? <PrivacyAmount amount={n} /> : <GrainAmount value={n} />);

  // Close: the sheet opens after the new salary is saved, so what the user holds now is
  // last period's remaining plus this period's net so far. Adjust: the running period only.
  const active = periods.find((p) => p.period.isActive) ?? periods[periods.length - 1];
  const previousRemaining = isClose ? pendingPeriodClose.previous.remainingBalance : 0;
  const currentRemaining = isClose
    ? pendingPeriodClose.current.remainingBalance
    : active?.remainingBalance ?? 0;
  const expected = previousRemaining + currentRemaining;
  const gapDate = isClose ? pendingPeriodClose.previous.period.endDate : todayIso;

  const goals = useMemo(
    () => computeGoalsProgress(state.savingsGoals, state.transactions, []),
    [state.savingsGoals, state.transactions]
  );
  // Money goals still short of their target, or without one. Gold and stock goals are
  // filled by buying grams or lots, not from here.
  const openGoals = goals.filter(
    (g) => goalAssetKind(g.goal) === 'cash' && (g.remaining > 0 || g.goal.targetAmount <= 0)
  );
  const suggestedGoal = pickSuggestedGoal(goals);

  const prev = isClose ? pendingPeriodClose.previous : null;
  const shortfall =
    prev && state.settings.savingsTargetPercent > 0 && prev.totalIncome > 0 ? prev.savingsGapAmount : 0;
  const plan = recommendLeftoverSplit({
    leftover,
    savingsShortfall: shortfall,
    goalRemaining: suggestedGoal ? suggestedGoal.remaining : null,
  });
  const suggestedSavings = plan.topUp + plan.toGoal;

  // "Urungkan" on the step-1 toast removes the gap record (and the close waits again):
  // step 2 would then split a stale leftover, so go back to step 1
  const triggerId = isClose ? pendingPeriodClose.triggerTransactionId : null;
  const gapStillThere =
    !reconcile?.draft ||
    !triggerId ||
    state.transactions.some((t) => t.periodCloseOf === triggerId && !t.deletedAt);
  useEffect(() => {
    if (step === 'leftover' && !gapStillThere) {
      setReconcile(null);
      setStep('balance');
    }
  }, [step, gapStillThere]);

  if (!sheet.mounted) return null;

  const actual = actualDigits === '' ? null : (negative ? -1 : 1) * Number(actualDigits);
  const preview = actual === null ? null : computeReconcile(expected, actual, gapDate);
  const savings = Math.min(leftover, savingsDigits === '' ? 0 : Number(savingsDigits));
  const carry = leftover - savings;

  const submitBalance = () => {
    if (actual === null) return;
    const result = recordBalanceReconcile(
      expected,
      actual,
      gapDate,
      isClose ? pendingPeriodClose.triggerTransactionId : undefined
    );
    setReconcile(result);
    if (isClose) {
      const left = computeCloseReconcile({
        previousRemaining,
        currentRemaining,
        actualBalance: actual,
        date: gapDate,
      }).leftover;
      setLeftover(left);
      const p = recommendLeftoverSplit({
        leftover: left,
        savingsShortfall: shortfall,
        goalRemaining: suggestedGoal ? suggestedGoal.remaining : null,
      });
      setSavingsDigits(String(p.topUp + p.toGoal));
      setGoalId(suggestedGoal?.goal.id ?? null);
      setStep('leftover');
    } else {
      setStep('result');
    }
  };

  const submitLeftover = () => {
    if (!pendingPeriodClose) return;
    recordLeftoverPlan({
      triggerId: pendingPeriodClose.triggerTransactionId,
      leftover,
      savings,
      shortfall,
      goalId: savings > 0 ? goalId : null,
      date: pendingPeriodClose.current.period.startDate,
      previousDate: pendingPeriodClose.previous.period.endDate,
    });
    dismissPeriodCloseSheet();
  };

  const rekaLine = (r: ReconcileResult | null): string | null => {
    if (!r) return null;
    if (r.kind === 'untracked') {
      return mask(`Ada ${rp(r.gap)} yang lolos tanpa catatan. Santai, dompet juga butuh sedikit misteri. Udah aku catat sebagai "Tidak tercatat" biar bukunya cocok.`);
    }
    if (r.kind === 'surplus') {
      return mask(`Wah, ada ${rp(r.gap)} lebih dari catatan. Rezeki nyelip atau pemasukan yang lupa dicatat? Aku catat sebagai "Selisih lebih", nggak ikut dihitung sebagai pemasukan.`);
    }
    return 'Pas sampai rupiah terakhir. Pencatatanmu rapi banget, aku sampai terharu.';
  };

  const title = isClose ? 'Tutup periode lalu' : 'Sesuaikan saldo';
  const chips: Array<{ id: string; label: string; value: number }> = [
    { id: 'saran', label: 'Saran Réka', value: suggestedSavings },
    { id: 'bawa', label: 'Bawa semua', value: 0 },
    { id: 'separuh', label: 'Separuh', value: Math.floor(leftover / 2) },
    { id: 'tabung', label: 'Tabung semua', value: leftover },
  ];

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="period-close-title"
      >
        <div
          ref={sheet.overlayRef}
          aria-hidden="true"
          className="absolute inset-0 bg-black/60"
          style={sheet.overlayStyle}
          onClick={dismissPeriodCloseSheet}
        />
        <div
          ref={sheet.panelRef as React.Ref<HTMLDivElement>}
          className="pc relative flex max-h-[92%] w-full max-w-[460px] flex-col overflow-hidden rounded-t-[28px] sm:rounded-[28px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            paddingBottom: 'var(--safe-bottom)',
            ...sheet.panelStyle,
          }}
        >
          <div {...sheet.dragHandleProps} className="shrink-0 px-[22px] pb-1 pt-3">
            <div aria-hidden="true" className="mx-auto mb-2 h-1 w-9 rounded-full" style={{ backgroundColor: 'var(--line-2)' }} />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 id="period-close-title" className="font-display text-[17px] font-medium">
                  {title}
                </h2>
                <p className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                  {isClose
                    ? `Periode ${pendingPeriodClose.previous.period.label}`
                    : `Hari ini, ${formatShortDateId(todayIso)}`}
                </p>
              </div>
              <button
                type="button"
                onClick={dismissPeriodCloseSheet}
                aria-label="Tutup"
                className="pressable -mr-3 flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
                style={{ color: 'var(--text-secondary)' }}
              >
                <AppIcon name="close" size={18} />
              </button>
            </div>
            {isClose && (
              <div className="pc-steps" aria-hidden="true">
                <i className="is-on" />
                <i className={step === 'leftover' ? 'is-on' : ''} />
              </div>
            )}
          </div>

          {step === 'balance' && (
            <div key="balance" className="pc-step min-h-0 flex-1 overflow-y-auto px-[22px] pb-2">
              <p className="pc-q">Saldo yang bisa kamu pakai sekarang berapa? (di luar tabungan)</p>
              <p className="pc-hint">
                Gabungan rekening, e-wallet, dan tunai, tanpa uang yang sudah kamu pisahkan sebagai tabungan.
              </p>

              <div className="pc-amount">
                <button
                  type="button"
                  className={`pc-sign ${negative ? 'is-on' : ''}`}
                  aria-pressed={negative}
                  aria-label="Saldo minus"
                  title="Saldo minus"
                  onClick={() => setNegative((v) => !v)}
                >
                  -
                </button>
                <span aria-hidden="true" className="pc-rp">Rp</span>
                <AmountInput
                  id="period-close-actual"
                  label="Saldo yang bisa dipakai (Rp)"
                  digits={actualDigits}
                  onDigits={setActualDigits}
                  onMinus={setNegative}
                  autoFocusDelay={320}
                />
              </div>

              <div className="pc-row">
                <span>Tercatat seharusnya</span>
                <b className="num-tabular">{money(expected)}</b>
              </div>
              {isClose && (
                <p className="pc-break">
                  {mask(`Sisa periode lalu ${rp(previousRemaining)} + periode ini ${rp(currentRemaining)}`)}
                </p>
              )}
              <div className="pc-row">
                <span>Selisih</span>
                <b
                  className={`num-tabular ${preview?.kind === 'untracked' ? 'st-over' : preview?.kind === 'surplus' ? 'st-ok' : ''}`}
                  aria-live="polite"
                >
                  {preview === null
                    ? 'isi saldo dulu'
                    : preview.kind === 'match'
                      ? 'cocok'
                      : mask(`${preview.kind === 'untracked' ? '-' : '+'}${rp(preview.gap)}`)}
                </b>
              </div>
              <p className="pc-note">
                {preview === null
                  ? 'Kalau beda, selisihnya aku catat otomatis supaya buku dan saldo kamu cocok.'
                  : preview.kind === 'untracked'
                    ? `Dicatat sebagai pengeluaran "Tidak tercatat" tanggal ${formatShortDateId(gapDate)}${isClose ? ', masuk periode lalu' : ''}.`
                    : preview.kind === 'surplus'
                      ? `Dicatat sebagai "Selisih lebih" tanggal ${formatShortDateId(gapDate)}${isClose ? ', masuk periode lalu' : ''}, bukan pemasukan baru.`
                      : 'Nggak ada yang perlu dicatat.'}
              </p>
              {actualDigits === '' && (
                <button
                  type="button"
                  className="pc-link"
                  onClick={() => {
                    const v = Math.round(expected);
                    setNegative(v < 0);
                    setActualDigits(String(Math.abs(v)));
                  }}
                >
                  Isi sama dengan catatan
                </button>
              )}
            </div>
          )}

          {step === 'result' && (
            <div key="result" className="pc-step min-h-0 flex-1 overflow-y-auto px-[22px] pb-2">
              <div className="pc-reka">
                <RekaBuddy mood={reconcile?.kind === 'untracked' ? 'idle' : 'happy'} size={34} />
                <p>
                  <b>Réka</b>
                  {rekaLine(reconcile)}
                </p>
              </div>
              <div className="pc-row">
                <span>Sisa sampai gajian sekarang</span>
                <b className="num-tabular">{money(active?.remainingBalance ?? 0)}</b>
              </div>
            </div>
          )}

          {step === 'leftover' && isClose && (
            <div key="leftover" className="pc-step min-h-0 flex-1 overflow-y-auto px-[22px] pb-2">
              {reconcile && (
                <div className="pc-reka">
                  <RekaBuddy mood={reconcile.kind === 'untracked' ? 'idle' : 'happy'} size={34} />
                  <p>
                    <b>Réka</b>
                    {rekaLine(reconcile)}
                  </p>
                </div>
              )}

              {leftover <= 0 ? (
                <div className="pc-reka">
                  <RekaBuddy mood="idle" size={34} />
                  <p>
                    <b>Réka</b>
                    Periode lalu nggak nyisain uang, jadi nggak ada yang perlu dipindah. Yang penting periode ini kita jaga bareng ya.
                  </p>
                </div>
              ) : (
                <>
                  <p className="pc-q">Sisa uang periode lalu mau diapain?</p>
                  <div className="pc-left">{money(leftover)}</div>

                  <ul className="pc-why">
                    {plan.topUp > 0 && (
                      <li>
                        {mask(`Target tabungan periode lalu masih kurang ${rp(shortfall)}. Tutup dulu ${rp(plan.topUp)}, dicatat di periode lalu.`)}
                      </li>
                    )}
                    {plan.toGoal > 0 && suggestedGoal && (
                      <li>{mask(`${rp(plan.toGoal)} ke ${suggestedGoal.goal.name}, biar makin dekat.`)}</li>
                    )}
                    <li>
                      {plan.carry > 0
                        ? mask(`Sisanya ${rp(plan.carry)} dibawa ke periode ini, nambah sisa sampai gajian.`)
                        : 'Semuanya masuk tabungan, periode ini mulai dari gaji saja.'}
                    </li>
                  </ul>

                  <div className="pc-chips" role="group" aria-label="Pilihan cepat pembagian">
                    {chips.map((c) => {
                      const on = savings === c.value;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          aria-pressed={on}
                          className={on ? 'is-on' : ''}
                          onClick={() => setSavingsDigits(String(c.value))}
                        >
                          {c.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="pc-split">
                    <div className="on-surface">
                      <Ruas
                        pct={leftover > 0 ? (savings / leftover) * 100 : 0}
                        tone="ok"
                        label={`${Math.round(leftover > 0 ? (savings / leftover) * 100 : 0)}% ditabung`}
                      />
                    </div>
                    <div className="pc-split-cap">
                      <span>
                        Ditabung
                        <span className="pc-amount is-inline">
                          <span aria-hidden="true" className="pc-rp">Rp</span>
                          <AmountInput
                            id="period-close-savings"
                            label="Jumlah yang ditabung (Rp)"
                            digits={savingsDigits}
                            onDigits={(d) =>
                              setSavingsDigits(d === '' ? '' : String(Math.min(leftover, Number(d))))
                            }
                            size="small"
                          />
                        </span>
                      </span>
                      <span className="pc-carry">
                        Dibawa
                        <b className="num-tabular">
                          <PrivacyAmount amount={carry} />
                        </b>
                      </span>
                    </div>
                  </div>

                  {savings > 0 && (
                    <div className="pc-goals" role="group" aria-label="Tabung ke">
                      <div className="pc-goals-k">Tabung ke</div>
                      {[null, ...openGoals].map((g) => {
                        const id = g ? g.goal.id : null;
                        const on = goalId === id;
                        return (
                          <button
                            key={id ?? 'umum'}
                            type="button"
                            aria-pressed={on}
                            className={`pc-goal ${on ? 'is-on' : ''}`}
                            onClick={() => setGoalId(id)}
                          >
                            <span className="pc-goal-dot" style={{ backgroundColor: g ? `color-mix(in srgb, ${g.goal.color} 72%, var(--text-muted))` : '#82A98E' }} />
                            <span className="pc-goal-t">
                              <b>{g ? g.goal.name : 'Tabungan umum'}</b>
                              <span>
                                {g
                                  ? g.goal.targetAmount > 0
                                    ? mask(`${Math.round(g.percent)}%, kurang ${formatRupiah(g.remaining, true)}`)
                                    : mask(`Terkumpul ${formatRupiah(g.totalSaved, true)}`)
                                  : 'Tanpa target khusus'}
                              </span>
                            </span>
                            {g && g.goal.targetAmount > 0 && (
                              <GrainRow
                                className="pc-goal-grains"
                                filled={Math.round(g.percent / 5)}
                                label={`${Math.round(g.percent)}% terkumpul`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <div className="shrink-0 px-[22px] pb-4 pt-2">
            {step === 'balance' && (
              <button
                type="button"
                disabled={actual === null}
                onClick={submitBalance}
                className="pc-primary pressable"
              >
                {isClose ? 'Cocokkan dan lanjut' : 'Cocokkan saldo'}
              </button>
            )}
            {step === 'result' && (
              <button type="button" onClick={dismissPeriodCloseSheet} className="pc-primary pressable">
                Selesai
              </button>
            )}
            {step === 'leftover' && (
              <button type="button" onClick={submitLeftover} className="pc-primary pressable">
                {leftover <= 0
                  ? 'Tutup periode'
                  : savings === 0
                    ? mask(`Bawa ${formatRupiah(carry, true)} ke periode ini`)
                    : carry === 0
                      ? mask(`Tabung ${formatRupiah(savings, true)}`)
                      : 'Simpan pembagian'}
              </button>
            )}
            {step !== 'result' && (
              <button type="button" onClick={dismissPeriodCloseSheet} className="pc-later">
                {isClose ? 'Nanti saja, bisa dari Ringkasan' : 'Batal'}
              </button>
            )}
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
