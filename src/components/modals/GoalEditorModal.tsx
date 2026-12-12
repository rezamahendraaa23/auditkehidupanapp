import React, { useEffect, useState } from 'react';
import type { IconName, SavingsGoal } from '../../types/finance';
import { PASS_COLORS } from '../../data/defaults';
import { useAppStore } from '../../store/useAppStore';
import { AppIcon } from '../icons/Icons';
import { ConfirmDialog } from './ConfirmDialog';

interface GoalEditorModalProps {
  open: boolean;
  editingGoal: SavingsGoal | null;
  onClose: () => void;
}

const GOAL_ICONS: IconName[] = ['shield', 'target', 'plane', 'home', 'saving'];

export const GoalEditorModal: React.FC<GoalEditorModalProps> = ({
  open,
  editingGoal,
  onClose,
}) => {
  const { saveSavingsGoal, deleteSavingsGoal } = useAppStore();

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
      setName(editingGoal.name);
      setTargetAmount(String(editingGoal.targetAmount));
      setInitialSaved(String(editingGoal.initialSaved || ''));
      setTargetDate(editingGoal.targetDate ?? '');
      setColor(editingGoal.color);
      setIcon(editingGoal.icon);
    } else {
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

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    const target = Number(targetAmount);
    const initial = initialSaved ? Number(initialSaved) : 0;

    if (!trimmed) {
      setError('Nama tujuan tabungan wajib diisi.');
      return;
    }
    if (Number.isNaN(target) || target <= 0) {
      setError('Masukkan target nominal tabungan lebih dari Rp0.');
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
      },
      editingGoal?.id
    );
    onClose();
  };

  return (
    <div
      className="animate-fade fixed inset-0 z-40 flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="goal-modal-title"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet flex max-h-[90%] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[26px] border sm:rounded-[26px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          paddingBottom: 'var(--safe-bottom)',
        }}
      >
        <div className="flex items-center justify-between px-4 pb-2 pt-4">
          <h2 id="goal-modal-title" className="font-display text-lg font-bold">
            {editingGoal ? 'Ubah Target Tabungan' : 'Tambah Target Tabungan'}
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
            <label
              htmlFor="goal-name"
              className="mb-1 block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Nama Target
            </label>
            <input
              id="goal-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Dana Darurat 6 Bulan"
              className="min-h-[46px] w-full rounded-xl border px-3.5 text-sm"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="goal-target"
                className="mb-1 block text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Target Nominal (Rp)
              </label>
              <input
                id="goal-target"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={targetAmount}
                onChange={(e) => setTargetAmount(e.target.value)}
                placeholder="30000000"
                className="num-tabular min-h-[46px] w-full rounded-xl border px-3 text-sm font-semibold"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div>
              <label
                htmlFor="goal-initial"
                className="mb-1 block text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Saldo Awal (Rp)
              </label>
              <input
                id="goal-initial"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={initialSaved}
                onChange={(e) => setInitialSaved(e.target.value)}
                placeholder="0"
                className="num-tabular min-h-[46px] w-full rounded-xl border px-3 text-sm font-semibold"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="goal-date"
              className="mb-1 block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Target Tanggal (opsional)
            </label>
            <input
              id="goal-date"
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="min-h-[46px] w-full rounded-xl border px-3.5 text-sm"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <div className="mb-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Ikon & Warna Kartu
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
            className="pressable min-h-[48px] w-full rounded-xl text-sm font-bold"
            style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
          >
            {editingGoal ? 'Simpan Target' : 'Buat Target Tabungan'}
          </button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmDelete}
        title="Hapus target tabungan?"
        description="Riwayat setoran tabungan yang sudah tercatat tetap aman di halaman Riwayat."
        confirmLabel="Ya, Hapus"
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          if (editingGoal) deleteSavingsGoal(editingGoal.id);
          setConfirmDelete(false);
          onClose();
        }}
      />
    </div>
  );
};
