import React, { useEffect, useRef, useState } from 'react';
import type { Transaction } from '../../types/finance';
import { formatRupiah } from '../../engine/date';
import { useAppStore } from '../../store/useAppStore';
import { NumberField } from '../common/NumberField';
import { ModalPortal } from '../common/ModalPortal';
import { useSheetMotion } from '../common/useSheetMotion';
import { AppIcon } from '../icons/Icons';
import { ConfirmDialog } from '../modals/ConfirmDialog';
import './family.css';

export interface TransferInitial {
  fromId?: string;
  toId?: string;
  amount?: number;
  note?: string;
}

interface TransferSheetProps {
  open: boolean;
  onClose: () => void;
  /** An existing transfer to change */
  editing?: Transaction | null;
  initial?: TransferInitial;
}

/**
 * Pindahkan uang: money one family member hands to another (Abah gives Ambu 8jt to run the
 * house). Only who holds the money changes; the family's totals stay the same. An anggota
 * moves only their own money; the pengelola may record it for anyone.
 */
export const TransferSheet: React.FC<TransferSheetProps> = ({ open, onClose, editing, initial }) => {
  const { familyMembers, familyMe, familyLink, saveTransaction, deleteTransaction, todayIso } = useAppStore();
  const isPengelola = familyLink?.role === 'pengelola';

  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayIso);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Filled in once as the sheet opens. The member list is rebuilt on every family sync
  // (every 45 s and on return to the app), which must not wipe a half-filled form.
  const wasOpen = useRef(false);
  useEffect(() => {
    const opening = open && !wasOpen.current;
    wasOpen.current = open;
    if (!opening) return;
    setError(null);
    setConfirmDelete(false);
    const me = familyMe?.id ?? '';
    const from = editing?.memberId ?? initial?.fromId ?? me;
    const firstOther = familyMembers.find((m) => m.id !== from)?.id ?? '';
    setFromId(from);
    setToId(editing?.toMemberId ?? initial?.toId ?? firstOther);
    setAmount(editing ? String(editing.amount) : initial?.amount ? String(Math.round(initial.amount)) : '');
    setDate(editing?.date ?? todayIso);
    setNote(editing?.note ?? initial?.note ?? '');
  }, [open, editing, initial, familyMe?.id, familyMembers, todayIso]);

  const sheet = useSheetMotion(open, onClose);
  if (!sheet.mounted) return null;

  const nameOf = (id: string) =>
    id === familyMe?.id ? 'Kamu' : familyMembers.find((m) => m.id === id)?.name ?? 'Anggota';

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const value = Math.round(Number(amount));
    if (!fromId || !toId || fromId === toId) {
      setError('Pilih dari siapa dan ke siapa uangnya dipindahkan.');
      return;
    }
    if (!isPengelola && fromId !== familyMe?.id) {
      setError('Kamu cuma bisa memindahkan uangmu sendiri.');
      return;
    }
    if (!(value > 0)) {
      setError('Isi jumlah uang yang dipindahkan.');
      return;
    }
    if (!date) {
      setError('Pilih tanggalnya.');
      return;
    }
    saveTransaction(
      {
        type: 'transfer',
        amount: value,
        date,
        categoryId: '',
        goalId: null,
        billId: null,
        billPeriodId: null,
        // Left empty, the list shows "Abah ke Ambu" in each reader's own words
        note: note.trim(),
        memberId: fromId,
        toMemberId: toId,
      },
      editing?.id
    );
    onClose();
  };

  const pick = (
    label: string,
    value: string,
    set: (id: string) => void,
    disabledId: string | null,
    lockedTo: string | null
  ) => (
    <div>
      <div className="mb-0.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
        {label}
      </div>
      <div className="fm-pick" role="group" aria-label={label}>
        {familyMembers.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={value === m.id}
            disabled={m.id === disabledId || (lockedTo !== null && m.id !== lockedTo)}
            onClick={() => {
              set(m.id);
              setError(null);
            }}
          >
            <span aria-hidden="true" className="fm-dot" style={{ backgroundColor: m.color }} />
            {m.id === familyMe?.id ? `${m.name} (kamu)` : m.name}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="transfer-title"
      >
        <div ref={sheet.overlayRef} aria-hidden="true" className="absolute inset-0 bg-black/70" style={sheet.overlayStyle} onClick={onClose} />
        <form
          onSubmit={submit}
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
            <h2 id="transfer-title" className="font-display text-lg font-medium">
              {editing ? 'Ubah pindah uang' : 'Pindahkan uang'}
            </h2>
            <div className="flex items-center gap-1.5">
              {editing && (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="Hapus catatan pindah uang"
                  className="pressable flex h-11 w-11 items-center justify-center rounded-full"
                  style={{ backgroundColor: 'var(--danger-bg)', color: 'var(--danger-fg)' }}
                >
                  <AppIcon name="trash" size={18} />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup"
                className="pressable flex h-11 w-11 items-center justify-center rounded-full"
                style={{ backgroundColor: 'var(--bg-surface-2)', color: 'var(--text-primary)' }}
              >
                <AppIcon name="close" size={18} />
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-4 pb-4">
            <p className="text-[12.5px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Saldo yang memberi berkurang, saldo yang menerima bertambah. Total uang keluarga, anggaran, dan
              target tabungan tidak berubah.
            </p>
            {pick(
              'Dari',
              fromId,
              (id) => {
                setFromId(id);
                if (id === toId) setToId(familyMembers.find((m) => m.id !== id)?.id ?? '');
              },
              null,
              isPengelola ? null : familyMe?.id ?? null
            )}
            {pick('Ke', toId, setToId, fromId, null)}

            <label className="fm-field">
              <span>Jumlah (Rp)</span>
              <NumberField
                value={amount}
                onValueChange={(_n, raw) => {
                  setAmount(raw);
                  setError(null);
                }}
                placeholder="8.000.000"
                className="fm-input num-tabular"
              />
            </label>
            <label className="fm-field">
              <span>Tanggal</span>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="fm-input" />
            </label>
            <label className="fm-field">
              <span>Catatan (boleh kosong)</span>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Uang belanja bulan ini"
                autoComplete="off"
                className="fm-input"
              />
            </label>
            {error && (
              <p className="fm-error" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="border-t px-4 py-3" style={{ borderColor: 'var(--border-subtle)' }}>
            <button type="submit" className="fm-primary">
              {Number(amount) > 0 && fromId && toId && fromId !== toId
                ? `Pindahkan ${formatRupiah(Math.round(Number(amount)), true)} ke ${nameOf(toId)}`
                : 'Pindahkan uang'}
            </button>
          </div>
        </form>

        <ConfirmDialog
          open={confirmDelete}
          title="Hapus catatan pindah uang ini?"
          description="Saldo kedua anggota kembali seperti sebelum uangnya dipindahkan."
          confirmLabel="Ya, hapus"
          danger
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            if (editing) deleteTransaction(editing.id);
            setConfirmDelete(false);
            onClose();
          }}
        />
      </div>
    </ModalPortal>
  );
};
