import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ModalPortal } from '../common/ModalPortal';
import type { IconName, RecurringBill } from '../../types/finance';
import { PASS_COLORS } from '../../data/defaults';
import { useAppStore } from '../../store/useAppStore';
import { AppIcon } from '../icons/Icons';
import { BrandBillBadge } from '../icons/BrandBillBadge';
import {
  searchOfficialAppLogos,
  type AppLogoSearchResult,
} from '../../engine/appLogoSearch';
import { ConfirmDialog } from './ConfirmDialog';
import { NumberField } from '../common/NumberField';
import { useSheetMotion } from '../common/useSheetMotion';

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
  const [customLogoDataUrl, setCustomLogoDataUrl] = useState<string | undefined>(
    undefined
  );
  const [logoQuery, setLogoQuery] = useState('');
  const [logoSearching, setLogoSearching] = useState(false);
  const [logoResults, setLogoResults] = useState<AppLogoSearchResult[]>([]);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmDelete(false);
    setLogoResults([]);
    setLogoError(null);
    if (editingBill) {
      setName(editingBill.name);
      setLogoQuery(editingBill.name);
      setAmount(String(editingBill.amount));
      setDueDay(String(editingBill.dueDay));
      setCategoryId(editingBill.categoryId);
      setColor(editingBill.color);
      setIcon(editingBill.icon);
      setCustomLogoDataUrl(editingBill.customLogoDataUrl);
    } else {
      setName('');
      setLogoQuery('');
      setAmount('');
      setDueDay('10');
      setCategoryId(
        expenseCategories.find((c) => c.id === 'cat_tagihan')?.id ??
          expenseCategories[0]?.id ??
          'cat_tagihan'
      );
      setColor(PASS_COLORS[2].hex);
      setIcon('bill');
      setCustomLogoDataUrl(undefined);
    }
  }, [open, editingBill, expenseCategories]);

  const handleSearchLogo = async () => {
    const q = (logoQuery || name).trim();
    if (!q) {
      setLogoError('Ketik nama aplikasi dulu, misal: PLN Mobile, Netflix, myXL, Mobile JKN.');
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setLogoError('Butuh internet untuk mencari logo App Store, atau gunakan tombol Upload Logo.');
      return;
    }
    setLogoSearching(true);
    setLogoError(null);
    try {
      const results = await searchOfficialAppLogos(q, 'id', 8);
      setLogoResults(results);
      if (results.length === 0) {
        setLogoError(`Tidak menemukan logo "${q}". Coba kata kunci lain atau Upload Logo manual.`);
      }
    } catch (err) {
      setLogoError(
        err instanceof Error ? err.message : 'Gagal mencari logo aplikasi.'
      );
    } finally {
      setLogoSearching(false);
    }
  };

  const handleUploadCustomLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 96;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, size, size);
        const ratio = Math.min(size / img.width, size / img.height);
        const w = img.width * ratio;
        const h = img.height * ratio;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        setCustomLogoDataUrl(canvas.toDataURL('image/png'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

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
        customLogoDataUrl,
        active: true,
      },
      editingBill?.id
    );
    onClose();
  };

  return (
    <ModalPortal>
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bill-modal-title"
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
              onChange={(e) => {
                setName(e.target.value);
                if (!logoQuery || logoQuery === name) {
                  setLogoQuery(e.target.value);
                }
              }}
              placeholder="Contoh: Listrik PLN, Netflix, BPJS, IndiHome"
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
              <NumberField
                id="bill-amount"
                value={amount}
                onValueChange={(_n, raw) => setAmount(raw)}
                placeholder="Contoh: 66.500"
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
            <div className="mb-1.5 flex items-center justify-between">
              <span
                className="text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Logo Layanan & Warna Kartu
              </span>
              <div className="flex items-center gap-1.5">
                {customLogoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setCustomLogoDataUrl(undefined)}
                    className="text-[11px] font-semibold"
                    style={{ color: 'var(--danger-fg)' }}
                  >
                    Hapus Logo
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => logoInputRef.current?.click()}
                  className="pressable rounded-lg border px-2.5 py-1 text-[11px] font-bold"
                  style={{
                    backgroundColor: 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Upload Logo
                </button>
              </div>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                onChange={handleUploadCustomLogo}
                className="hidden"
              />
            </div>

            {/* Live Badge Preview + Real App Store Logo Search + Manual Upload */}
            <div
              className="mb-2.5 flex items-center gap-2.5 rounded-2xl border p-2.5"
              style={{ backgroundColor: color, borderColor: 'rgba(255,255,255,0.2)' }}
            >
              <BrandBillBadge
                title={name || 'Tagihan'}
                icon={icon}
                customLogoDataUrl={customLogoDataUrl}
                size={42}
              />
              <div className="min-w-0 text-white">
                <div className="truncate font-display text-sm font-bold">
                  {name || 'Pratinjau Kartu Tagihan'}
                </div>
                <div className="text-[11px] text-white/80">
                  {customLogoDataUrl
                    ? 'Logo aplikasi resmi / galeri terpasang'
                    : 'Cari logo resmi App Store atau upload manual'}
                </div>
              </div>
            </div>

            <div className="flex gap-1.5">
              <input
                type="search"
                aria-label="Cari logo aplikasi resmi"
                value={logoQuery}
                onChange={(e) => setLogoQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSearchLogo();
                  }
                }}
                placeholder="Cari logo resmi: PLN Mobile, Netflix, myXL, JKN..."
                className="min-h-[40px] flex-1 rounded-xl border px-3 text-xs"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="button"
                disabled={logoSearching}
                onClick={handleSearchLogo}
                className="pressable min-h-[40px] shrink-0 rounded-xl px-3.5 text-xs font-bold disabled:opacity-60"
                style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
              >
                {logoSearching ? 'Cari...' : 'Cari'}
              </button>
            </div>

            {logoError && (
              <p className="mt-1.5 text-[11px] font-medium" style={{ color: 'var(--warn-fg)' }}>
                {logoError}
              </p>
            )}

            {logoResults.length > 0 && (
              <div className="mt-2 flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {logoResults.map((app) => {
                  const picked = customLogoDataUrl === app.iconUrl;
                  return (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => setCustomLogoDataUrl(app.iconUrl)}
                      className="pressable flex w-[68px] shrink-0 flex-col items-center gap-1 rounded-xl border p-1.5 text-center"
                      style={{
                        backgroundColor: picked
                          ? 'var(--bg-surface-2)'
                          : 'var(--bg-canvas)',
                        borderColor: picked
                          ? 'var(--text-primary)'
                          : 'var(--border-subtle)',
                      }}
                    >
                      <img
                        src={app.iconUrl}
                        alt={app.name}
                        className="h-10 w-10 rounded-[10px] object-cover shadow-xs"
                      />
                      <span className="line-clamp-1 w-full text-[9.5px] font-semibold">
                        {app.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="mt-2.5 flex gap-1.5">
              {BILL_ICONS.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => {
                    setCustomLogoDataUrl(undefined);
                    setIcon(ic);
                  }}
                  aria-label={`Ikon ${ic}`}
                  className="pressable flex h-9 w-9 items-center justify-center rounded-xl border"
                  style={
                    icon === ic && !customLogoDataUrl
                      ? { backgroundColor: color, borderColor: color, color: '#FFFFFF' }
                      : {
                          backgroundColor: 'var(--bg-surface-2)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }
                  }
                >
                  <AppIcon name={ic} size={16} />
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
    </ModalPortal>
  );
};
