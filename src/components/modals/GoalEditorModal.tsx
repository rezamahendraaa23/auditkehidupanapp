import React, { useEffect, useState } from 'react';
import type { IconName, SavingsAssetKind, SavingsGoal } from '../../types/finance';
import { goalAssetKind } from '../../engine/assets';
import { PASS_COLORS } from '../../data/defaults';
import { useAppStore } from '../../store/useAppStore';
import { AppIcon } from '../icons/Icons';
import { ConfirmDialog } from './ConfirmDialog';
import { NumberField } from '../common/NumberField';
import { useSheetMotion } from '../common/useSheetMotion';
import { ModalPortal } from '../common/ModalPortal';

interface GoalEditorModalProps {
  open: boolean;
  editingGoal: SavingsGoal | null;
  onClose: () => void;
}

const GOAL_ICONS: IconName[] = ['shield', 'target', 'plane', 'home', 'saving'];

const KIND_OPTIONS: { id: SavingsAssetKind; label: string; hint: string }[] = [
  { id: 'cash', label: 'Uang', hint: 'Setoran dicatat dalam Rupiah.' },
  {
    id: 'gold',
    label: 'Emas',
    hint: 'Catat gram dan harga beli tiap setoran. Nilainya dihitung dengan harga buyback Antam hari ini.',
  },
  {
    id: 'stock',
    label: 'Saham',
    hint: 'Bisa beberapa saham sekaligus. Catat kode, lot, dan harga beli. Nilainya mengikuti harga BEI.',
  },
];

export const GoalEditorModal: React.FC<GoalEditorModalProps> = ({
  open,
  editingGoal,
  onClose,
}) => {
  const { saveSavingsGoal, deleteSavingsGoal, state, familyKeepsNewRecords } = useAppStore();

  const [kind, setKind] = useState<SavingsAssetKind>('cash');
  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [initialSaved, setInitialSaved] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [color, setColor] = useState<string>(PASS_COLORS[0].hex);
  const [icon, setIcon] = useState<IconName>('shield');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    if (editingGoal) {
      setKind(goalAssetKind(editingGoal));
      setName(editingGoal.name);
      setTargetAmount(editingGoal.targetAmount > 0 ? String(editingGoal.targetAmount) : '');
      setInitialSaved(String(editingGoal.initialSaved || ''));
      setTargetDate(editingGoal.targetDate ?? '');
      setColor(editingGoal.color);
      setIcon(editingGoal.icon);
    } else {
      setKind('cash');
      setName('');
      setTargetAmount('');
      setInitialSaved('');
      setTargetDate('');
      setColor(PASS_COLORS[0].hex);
      setIcon('shield');
    }
  }, [open, editingGoal]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmDelete) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, confirmDelete, onClose]);

  const sheet = useSheetMotion(open, onClose);
  if (!sheet.mounted) return null;

  // Once savings are in, the kind stays: grams or lots would no longer fit the records
  const hasSavings =
    Boolean(editingGoal) &&
    state.transactions.some((t) => !t.deletedAt && t.type === 'saving' && t.goalId === editingGoal?.id);
  // A money goal with a starting balance would lose it as gold or shares (it has no grams)
  const hasStartBalance = goalAssetKind(editingGoal) === 'cash' && (editingGoal?.initialSaved ?? 0) > 0;
  const kindLocked = hasSavings || hasStartBalance;
  const isAsset = kind !== 'cash';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    const target = Number(targetAmount);
    const initial = initialSaved && !isAsset ? Number(initialSaved) : 0;

    if (!trimmed) {
      setError('Nama tujuan tabungan wajib diisi.');
      return;
    }
    // No target is fine: then it is just savings
    if (Number.isNaN(target) || target < 0) {
      setError('Target nominal tidak valid. Kosongkan saja kalau tidak pakai target.');
      return;
    }

    saveSavingsGoal(
      {
        name: trimmed,
        targetAmount: Math.round(target),
        initialSaved: Math.max(0, Math.round(initial || 0)),
        targetDate: targetDate || null,
        color,
        icon,
        // Plain money goals stay without the field, as they always were
        ...(isAsset || editingGoal?.assetKind ? { assetKind: kind } : {}),
      },
      editingGoal?.id
    );
    onClose();
  };

  return (
    <ModalPortal>
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="goal-modal-title"
    >
      <div ref={sheet.overlayRef} aria-hidden="true" className="absolute inset-0 bg-black/70" style={sheet.overlayStyle} onClick={onClose} />
      <form
        onSubmit={handleSubmit}
        ref={sheet.panelRef as never}
        className="relative flex max-h-[90%] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[26px] border sm:rounded-[26px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          paddingBottom: 'var(--safe-bottom)',
          ...sheet.panelStyle,
        }}
      >
        <div aria-hidden="true" className="mx-auto mt-2 h-[5px] w-10 shrink-0 rounded-full" style={{ backgroundColor: 'var(--border-strong)' }} />
        <div {...sheet.dragHandleProps} className="flex items-center justify-between px-4 pb-2 pt-2">
          <h2 id="goal-modal-title" className="font-display text-lg font-medium">
            {editingGoal ? 'Ubah target tabungan' : 'Tambah target tabungan'}
          </h2>
          <div className="flex items-center gap-1.5">
            {editingGoal && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Hapus target tabungan"
                className="pressable flex h-11 w-11 items-center justify-center rounded-full"
                style={{
                  backgroundColor: 'var(--danger-bg)',
                  color: 'var(--danger-fg)',
                }}
              >
                <AppIcon name="trash" size={18} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="pressable flex h-11 w-11 items-center justify-center rounded-full"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                color: 'var(--text-primary)',
              }}
            >
              <AppIcon name="close" size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto px-4 pb-4">
          <div>
            <div id="goal-kind-label" className="mb-1 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Jenis tabungan
            </div>
            <div role="radiogroup" aria-labelledby="goal-kind-label" className="flex gap-2">
              {KIND_OPTIONS.map((opt) => {
                const on = kind === opt.id;
                // The family's Apps Script must keep grams and lots before they can be recorded
                const blocked = opt.id !== 'cash' && !familyKeepsNewRecords;
                const disabled = (kindLocked && !on) || (blocked && !on);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={disabled}
                    onClick={() => setKind(opt.id)}
                    className="pressable min-h-[44px] flex-1 rounded-xl border text-sm font-semibold disabled:opacity-40"
                    style={{
                      borderColor: on ? 'var(--text-primary)' : 'var(--line-2)',
                      color: on ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {kindLocked
                ? hasSavings
                  ? 'Jenis tabungan tidak bisa diganti karena sudah ada setoran.'
                  : 'Jenis tabungan tidak bisa diganti karena sudah ada saldo awal. Buat tujuan baru untuk emas atau saham.'
                : !familyKeepsNewRecords
                  ? 'Emas dan saham bisa dipakai setelah pengelola memperbarui Apps Script di Google Sheet keluarga.'
                  : KIND_OPTIONS.find((o) => o.id === kind)?.hint}
            </p>
          </div>

          <div>
            <label
              htmlFor="goal-name"
              className="mb-1 block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Nama target
            </label>
            <input
              id="goal-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                kind === 'gold' ? 'Contoh: Emas Antam' : kind === 'stock' ? 'Contoh: Saham jangka panjang' : 'Contoh: Dana Darurat 6 Bulan'
              }
              className="min-h-[46px] w-full rounded-xl border px-3.5 text-sm"
              style={{
                backgroundColor: 'transparent',
                borderColor: 'var(--line-2)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className={isAsset ? '' : 'grid grid-cols-2 gap-2.5'}>
            <div>
              <label
                htmlFor="goal-target"
                className="mb-1 block text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Target Rp (boleh kosong)
              </label>
              <NumberField
                id="goal-target"
                value={targetAmount}
                onValueChange={(_n, raw) => setTargetAmount(raw)}
                placeholder="30.000.000"
                className="num-tabular min-h-[46px] w-full rounded-xl border px-3 text-sm font-semibold"
                style={{
                  backgroundColor: 'transparent',
                  borderColor: 'var(--line-2)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            {!isAsset && (
            <div>
              <label
                htmlFor="goal-initial"
                className="mb-1 block text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Saldo awal (Rp)
              </label>
              <NumberField
                id="goal-initial"
                value={initialSaved}
                onValueChange={(_n, raw) => setInitialSaved(raw)}
                placeholder="0"
                className="num-tabular min-h-[46px] w-full rounded-xl border px-3 text-sm font-semibold"
                style={{
                  backgroundColor: 'transparent',
                  borderColor: 'var(--line-2)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
            )}
          </div>
          {isAsset && !editingGoal && (
            <p className="-mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {kind === 'gold' ? 'Emas' : 'Saham'} yang sudah kamu punya dicatat sebagai setoran pertama, dengan
              tanggal dan harga belinya.
            </p>
          )}

          <div>
            <label
              htmlFor="goal-date"
              className="mb-1 block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Target tanggal (opsional)
            </label>
            <input
              id="goal-date"
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="min-h-[46px] w-full rounded-xl border px-3.5 text-sm"
              style={{
                backgroundColor: 'transparent',
                borderColor: 'var(--line-2)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <div className="mb-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Ikon dan warna
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {GOAL_ICONS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setIcon(ic)}
                    aria-label={`Ikon ${ic}`}
                    className="pressable flex h-10 w-10 items-center justify-center rounded-xl border"
                    style={
                      icon === ic
                        ? { backgroundColor: color, borderColor: color, color: '#FFFFFF' }
                        : {
                            backgroundColor: 'var(--bg-surface-2)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }
                    }
                  >
                    <AppIcon name={ic} size={18} />
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-2">
              {PASS_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColor(c.hex)}
                  aria-label={`Warna ${c.label}`}
                  className="pressable flex h-9 w-9 items-center justify-center rounded-full border-2"
                  style={{
                    backgroundColor: c.hex,
                    borderColor: color === c.hex ? 'var(--text-primary)' : 'transparent',
                    color: '#FFFFFF',
                  }}
                >
                  {color === c.hex && <AppIcon name="check" size={15} />}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="text-xs font-semibold" style={{ color: 'var(--danger-fg)' }}>
              {error}
            </p>
          )}
        </div>

        <div
          className="border-t px-4 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="submit"
            className="pressable min-h-[48px] w-full rounded-full text-sm font-semibold"
            style={{ backgroundColor: 'var(--ink)', color: 'var(--on-ink)' }}
          >
            {editingGoal ? 'Simpan target' : 'Buat target tabungan'}
          </button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmDelete}
        title="Hapus target tabungan?"
        description="Riwayat setoran tabungan yang sudah tercatat tetap aman di halaman Riwayat."
        confirmLabel="Ya, hapus"
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          if (editingGoal) deleteSavingsGoal(editingGoal.id);
          setConfirmDelete(false);
          onClose();
        }}
      />
    </div>
    </ModalPortal>
  );
};
