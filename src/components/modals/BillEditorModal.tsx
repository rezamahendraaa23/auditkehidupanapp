import React, { useEffect, useMemo, useState } from 'react';
import type { IconName, RecurringBill } from '../../types/finance';
import { PASS_COLORS } from '../../data/defaults';
import { useAppStore } from '../../store/useAppStore';
import { AppIcon } from '../icons/Icons';
import { ConfirmDialog } from './ConfirmDialog';

interface BillEditorModalProps {
  open: boolean;
  editingBill: RecurringBill | null;
  onClose: () => void;
}

const BILL_ICONS: IconName[] = ['bill', 'subscription', 'home', 'health', 'transport'];

export const BillEditorModal: React.FC<BillEditorModalProps> = ({
  open,
  editingBill,
  onClose,
}) => {
  const { state, saveRecurringBill, deleteRecurringBill } = useAppStore();

  const expenseCategories = useMemo(
    () =>
      state.categories
        .filter((c) => c.kind === 'expense' && !c.deletedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [state.categories]
  );

  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDay, setDueDay] = useState('10');
  const [categoryId, setCategoryId] = useState('cat_tagihan');
  const [color, setColor] = useState<string>(PASS_COLORS[2].hex);
  const [icon, setIcon] = useState<IconName>('bill');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    if (editingBill) {
      setName(editingBill.name);
      setAmount(String(editingBill.amount));
      setDueDay(String(editingBill.dueDay));
      setCategoryId(editingBill.categoryId);
      setColor(editingBill.color);
      setIcon(editingBill.icon);
    } else {
      setName('');
      setAmount('');
      setDueDay('10');
      setCategoryId(
        expenseCategories.find((c) => c.id === 'cat_tagihan')?.id ??
          expenseCategories[0]?.id ??
          'cat_tagihan'
      );
      setColor(PASS_COLORS[2].hex);
      setIcon('bill');
    }
  }, [open, editingBill, expenseCategories]);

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
    const numAmount = Number(amount);
    const numDay = Math.min(31, Math.max(1, Math.round(Number(dueDay) || 1)));

    if (!trimmed) {
      setError('Nama tagihan wajib diisi.');
      return;
    }
    if (Number.isNaN(numAmount) || numAmount <= 0) {
      setError('Masukkan nominal tagihan lebih dari Rp0.');
      return;
    }

    saveRecurringBill(
      {
        name: trimmed,
        amount: Math.round(numAmount),
        dueDay: numDay,
        categoryId,
        color,
        icon,
        active: true,
      },
      editingBill?.id
    );
    onClose();
  };

  return (
    <div
      className="animate-fade fixed inset-0 z-40 flex items-end justify-center bg-black/70 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bill-modal-title"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet flex max-h-[90dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[26px] border sm:rounded-[26px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          paddingBottom: 'var(--safe-bottom)',
        }}
      >
        <div className="flex items-center justify-between px-4 pb-2 pt-4">
          <h2 id="bill-modal-title" className="font-display text-lg font-bold">
            {editingBill ? 'Ubah Tagihan Rutin' : 'Tambah Tagihan Rutin'}
          </h2>
          <div className="flex items-center gap-1.5">
            {editingBill && (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Hapus tagihan rutin"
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
              htmlFor="bill-name"
              className="mb-1 block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Nama Tagihan
            </label>
            <input
              id="bill-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Listrik PLN, Internet Rumah, BPJS"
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
                htmlFor="bill-amount"
                className="mb-1 block text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Nominal (Rp)
              </label>
              <input
                id="bill-amount"
                type="number"
                min="0"
                step="5000"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="250000"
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
                htmlFor="bill-due-day"
                className="mb-1 block text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Tanggal Jatuh Tempo (1-31)
              </label>
              <input
                id="bill-due-day"
                type="number"
                min="1"
                max="31"
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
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
              htmlFor="bill-cat"
              className="mb-1 block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Masuk ke Kategori Pengeluaran saat Lunas
            </label>
            <select
              id="bill-cat"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="min-h-[46px] w-full rounded-xl border px-3 text-sm"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {expenseCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="mb-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Ikon & Warna Kartu
            </div>
            <div className="flex gap-1.5">
              {BILL_ICONS.map((ic) => (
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
            {editingBill ? 'Simpan Tagihan' : 'Tambah Tagihan'}
          </button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmDelete}
        title="Hapus tagihan rutin?"
        description="Tagihan ini tidak lagi muncul pada periode mendatang. Transaksi pembayaran yang sudah tercatat sebelumnya tetap tersimpan."
        confirmLabel="Ya, Hapus"
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          if (editingBill) deleteRecurringBill(editingBill.id);
          setConfirmDelete(false);
          onClose();
        }}
      />
    </div>
  );
};
