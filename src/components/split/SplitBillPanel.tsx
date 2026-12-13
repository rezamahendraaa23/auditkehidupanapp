import React, { useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import type { SplitBillItem, SplitBillRecord } from '../../types/finance';
import {
  buildReceiptShareMessage,
  buildWaDeepLink,
  computeItemsAfterDiscount,
  looksLikeSharedFeeItem,
} from '../../engine/splitBill';
import {
  maskApiKeyPreview,
  readLocalGeminiApiKey,
  sanitizeGeminiApiKey,
  saveLocalGeminiApiKey,
  scanReceiptScreenshotWithGemini,
  testGeminiApiConnection,
} from '../../engine/receiptScanner';
import {
  scanReceiptWithOnDeviceOcr,
  supportsNativeReceiptOcr,
} from '../../engine/receiptOcr';
import { formatMediumDateId, formatRupiah } from '../../engine/date';
import { generateId } from '../../storage/db';
import { useAppStore } from '../../store/useAppStore';
import { AppIcon } from '../icons/Icons';
import { ConfirmDialog } from '../modals/ConfirmDialog';
import { NumberField } from '../common/NumberField';

type SplitSection = 'struk' | 'history';

const cardStyle: React.CSSProperties = {
  backgroundColor: 'var(--bg-surface)',
  borderColor: 'var(--border-subtle)',
};

const inputStyle: React.CSSProperties = {
  backgroundColor: 'var(--bg-canvas)',
  borderColor: 'var(--border-subtle)',
  color: 'var(--text-primary)',
};

/**
 * Split Bill: upload a receipt screenshot, Gemini reads items + final paid total,
 * and every menu line is shown at its price after discount. Each friend just finds
 * their own menu, so there is no participant or "whose item" step.
 */
export const SplitBillPanel: React.FC = () => {
  const {
    state,
    todayIso,
    updateSettings,
    saveSplitBill,
    deleteSplitBill,
    showToast,
  } = useAppStore();

  const [section, setSection] = useState<SplitSection>('struk');

  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [billDate, setBillDate] = useState(todayIso);
  const [finalTotalInput, setFinalTotalInput] = useState('');
  const [items, setItems] = useState<SplitBillItem[]>([]);

  const [showAddItem, setShowAddItem] = useState(false);
  const [newItemName, setNewItemName] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [newItemQty, setNewItemQty] = useState('1');

  const savedGeminiKey = useMemo(
    () => sanitizeGeminiApiKey(state.settings.geminiApiKey) || readLocalGeminiApiKey(),
    [state.settings.geminiApiKey]
  );
  const [showGeminiConfig, setShowGeminiConfig] = useState(false);
  const [geminiKeyInput, setGeminiKeyInput] = useState(savedGeminiKey);
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [geminiBusy, setGeminiBusy] = useState(false);
  const [geminiStatus, setGeminiStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const [scanBusy, setScanBusy] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  const [paymentNote, setPaymentNote] = useState(state.settings.splitPaymentNote || '');
  const [showPaymentNoteEdit, setShowPaymentNoteEdit] = useState(false);

  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => void;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const geminiInputRef = useRef<HTMLInputElement>(null);

  const savedBills = useMemo(
    () =>
      state.splitBills
        .filter((b) => !b.deletedAt)
        .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt)),
    [state.splitBills]
  );

  const parsedFinalTotal = useMemo(() => {
    const num = Number(finalTotalInput.replace(/[^0-9]/g, ''));
    return Number.isFinite(num) && num > 0 ? num : 0;
  }, [finalTotalInput]);

  const receipt = useMemo(
    () => computeItemsAfterDiscount(items, parsedFinalTotal),
    [items, parsedFinalTotal]
  );

  const shareMessage = buildReceiptShareMessage({
    title,
    date: billDate,
    receipt,
    paymentNote,
  });

  const resetDraft = () => {
    setEditingBillId(null);
    setTitle('');
    setBillDate(todayIso);
    setFinalTotalInput('');
    setItems([]);
    setScanError(null);
    setShowAddItem(false);
  };

  const currentGeminiKey = () =>
    sanitizeGeminiApiKey(geminiInputRef.current?.value) ||
    sanitizeGeminiApiKey(geminiKeyInput) ||
    savedGeminiKey;

  const persistGeminiKey = (clean: string) => {
    saveLocalGeminiApiKey(clean);
    setGeminiKeyInput(clean);
    if (clean !== state.settings.geminiApiKey) updateSettings({ geminiApiKey: clean }, false);
  };

  const handleSaveGeminiKey = async () => {
    const clean = currentGeminiKey();
    if (!clean) {
      setGeminiStatus({ ok: false, text: 'Tempel API Key dari Google AI Studio dulu.' });
      return;
    }
    persistGeminiKey(clean);
    setGeminiBusy(true);
    setGeminiStatus(null);
    const res = await testGeminiApiConnection(clean);
    setGeminiBusy(false);
    setGeminiStatus({ ok: res.ok, text: res.message });
    if (res.ok) {
      setShowGeminiConfig(false);
      showToast('API Key tersimpan dan aktif.', 'success');
    }
  };

  const nativeOcrAvailable = supportsNativeReceiptOcr();

  const handlePickReceipt = () => {
    const key = currentGeminiKey();
    if (!nativeOcrAvailable && !key) {
      setShowGeminiConfig(true);
      setScanError(
        'OCR offline berjalan di aplikasi Android. Untuk preview browser PC, isi Gemini API Key opsional atau gunakan Isi Manual.'
      );
      return;
    }
    if (key) {
      // Save before Android opens the gallery, which can pause the WebView
      persistGeminiKey(key);
    }
    setScanError(null);
    fileInputRef.current?.click();
  };

  const handleReceiptFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setScanBusy(true);
    setScanError(null);

    let res;
    if (nativeOcrAvailable) {
      res = await scanReceiptWithOnDeviceOcr(file);
    } else {
      const key = currentGeminiKey();
      if (!key) {
        setScanBusy(false);
        return;
      }
      res = await scanReceiptScreenshotWithGemini(file, key);
    }
    setScanBusy(false);

    if (!res.ok || !res.draft) {
      setScanError(res.message);
      return;
    }
    setEditingBillId(null);
    setTitle(res.draft.merchant || 'Patungan');
    setBillDate(todayIso);
    setFinalTotalInput(res.draft.finalTotal > 0 ? String(res.draft.finalTotal) : '');
    setItems(
      res.draft.items.map((it) => ({
        id: generateId('sbi'),
        name: it.name,
        unitPrice: it.unitPrice,
        qty: it.qty,
        mode: it.isShared ? 'shared_equal' : 'assigned',
        assigneeIds: [],
      }))
    );
    setShowAddItem(false);
    if (nativeOcrAvailable) {
      showToast(res.message, 'success');
    }
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newItemName.trim();
    const price = Math.round(Number(newItemPrice.replace(/[^0-9]/g, '')));
    const qty = Math.max(1, Math.round(Number(newItemQty) || 1));
    if (!name || !Number.isFinite(price) || price <= 0) return;
    setItems((prev) => [
      ...prev,
      {
        id: generateId('sbi'),
        name,
        unitPrice: price,
        qty,
        mode: looksLikeSharedFeeItem(name) ? 'shared_equal' : 'assigned',
        assigneeIds: [],
      },
    ]);
    setNewItemName('');
    setNewItemPrice('');
    setNewItemQty('1');
  };

  // A wa.me link always opens whichever WhatsApp is the default (often WA Business).
  // The system share sheet lets the user pick WhatsApp, WA Business, or any other app each time.
  const handleShare = async () => {
    if (Capacitor.isNativePlatform()) {
      try {
        await Share.share({ text: shareMessage, dialogTitle: 'Kirim rincian lewat' });
      } catch {
        // User closed the share sheet without picking an app
      }
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ text: shareMessage });
      } catch {
        // Cancelled
      }
      return;
    }
    window.open(buildWaDeepLink('', shareMessage), '_blank', 'noopener');
  };

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Rincian disalin.', 'success');
    } catch {
      showToast('Gagal menyalin ke clipboard.', 'danger');
    }
  };

  const handleSave = () => {
    if (items.length === 0) return;
    const saved = saveSplitBill(
      {
        title: title.trim() || 'Patungan',
        date: billDate,
        participants: [{ id: 'me', name: 'Saya', phoneWa: '', isMe: true }],
        items,
        finalPaidAmount: receipt.finalPaidAmount,
        paidParticipantIds: ['me'],
        myExpenseTxId: null,
      },
      editingBillId ?? undefined
    );
    setEditingBillId(saved.id);
    showToast('Struk tersimpan di Riwayat.', 'success');
  };

  const openRecord = (rec: SplitBillRecord) => {
    setEditingBillId(rec.id);
    setTitle(rec.title);
    setBillDate(rec.date);
    setFinalTotalInput(String(rec.finalPaidAmount));
    setItems(rec.items);
    setSection('struk');
  };

  const geminiConfig = (
    <div className="space-y-2 rounded-2xl border p-3" style={inputStyle}>
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <label htmlFor="gemini-api-key" className="font-bold" style={{ color: 'var(--text-secondary)' }}>
          Gemini API Key (tersimpan di HP saja)
        </label>
        <a
          href="https://aistudio.google.com/apikey"
          target="_blank"
          rel="noreferrer"
          className="font-semibold underline"
          style={{ color: 'var(--safe-fg)' }}
        >
          Ambil gratis
        </a>
      </div>
      <div className="flex gap-1.5">
        <input
          ref={geminiInputRef}
          id="gemini-api-key"
          type={showGeminiKey ? 'text' : 'password'}
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={geminiKeyInput}
          onChange={(e) => {
            setGeminiKeyInput(e.target.value);
            setGeminiStatus(null);
          }}
          placeholder="AIzaSy..."
          className="min-h-[40px] min-w-0 flex-1 rounded-xl border px-3 text-xs"
          style={{ ...inputStyle, backgroundColor: 'var(--bg-surface)' }}
        />
        <button
          type="button"
          onClick={() => setShowGeminiKey((v) => !v)}
          aria-label="Lihat atau sembunyikan API Key"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
          style={{ backgroundColor: 'var(--bg-surface-2)', borderColor: 'var(--border-subtle)' }}
        >
          <AppIcon name={showGeminiKey ? 'eye-off' : 'eye'} size={15} />
        </button>
        <button
          type="button"
          disabled={geminiBusy}
          onClick={handleSaveGeminiKey}
          className="pressable min-h-[40px] shrink-0 rounded-xl px-3 text-xs font-bold disabled:opacity-60"
          style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
        >
          {geminiBusy ? 'Cek...' : 'Simpan'}
        </button>
      </div>
      {geminiStatus && (
        <div
          role="status"
          className="rounded-xl px-3 py-2 text-[11px] font-medium"
          style={{
            backgroundColor: geminiStatus.ok ? 'var(--safe-bg)' : 'var(--danger-bg)',
            color: geminiStatus.ok ? 'var(--safe-fg)' : 'var(--danger-fg)',
          }}
        >
          {geminiStatus.text}
        </div>
      )}
    </div>
  );

  const addItemForm = (
    <form onSubmit={handleAddItem} className="flex gap-1.5">
      <input
        type="text"
        aria-label="Nama menu"
        autoFocus
        value={newItemName}
        onChange={(e) => setNewItemName(e.target.value)}
        placeholder="Nama menu"
        className="min-h-[38px] min-w-0 flex-[3] rounded-xl border px-2.5 text-xs"
        style={inputStyle}
      />
      <NumberField
        aria-label="Harga satuan"
        value={newItemPrice}
        onValueChange={(_n, raw) => setNewItemPrice(raw)}
        placeholder="Harga"
        className="num-tabular min-h-[38px] min-w-0 flex-[2] rounded-xl border px-2.5 text-xs"
        style={inputStyle}
      />
      <input
        type="text"
        inputMode="numeric"
        aria-label="Jumlah"
        value={newItemQty}
        onChange={(e) => setNewItemQty(e.target.value.replace(/[^0-9]/g, ''))}
        className="num-tabular min-h-[38px] w-10 shrink-0 rounded-xl border text-center text-xs"
        style={inputStyle}
      />
      <button
        type="submit"
        aria-label="Tambah item"
        className="pressable flex min-h-[38px] w-10 shrink-0 items-center justify-center rounded-xl"
        style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
      >
        <AppIcon name="plus" size={15} />
      </button>
    </form>
  );

  return (
    <div className="animate-fade space-y-3">
      <div className="grid grid-cols-2 gap-1.5 rounded-2xl border p-1" style={cardStyle}>
        {(
          [
            { id: 'struk', label: editingBillId ? 'Struk Tersimpan' : 'Struk Baru' },
            { id: 'history', label: `Riwayat (${savedBills.length})` },
          ] as const
        ).map((tab) => {
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className="pressable min-h-[38px] rounded-xl px-2 text-[11.5px] font-bold"
              style={
                active
                  ? { backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }
                  : { backgroundColor: 'transparent', color: 'var(--text-secondary)' }
              }
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleReceiptFile}
        className="hidden"
      />

      {section === 'struk' &&
        (items.length === 0 ? (
          <section className="space-y-3 rounded-[22px] border p-4" style={cardStyle}>
            <button
              type="button"
              disabled={scanBusy}
              onClick={handlePickReceipt}
              className="pressable flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-9 text-center disabled:opacity-70"
              style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-canvas)' }}
            >
              <span
                className="flex h-14 w-14 items-center justify-center rounded-2xl"
                style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
              >
                <AppIcon name="camera" size={26} />
              </span>
              <span className="font-display text-base font-bold">
                {scanBusy ? 'Membaca struk...' : 'Upload foto / SS struk'}
              </span>
              <span className="max-w-[260px] text-xs" style={{ color: 'var(--text-muted)' }}>
                {scanBusy
                  ? 'Menu, diskon, dan total akhir sedang dibaca.'
                  : nativeOcrAvailable
                    ? 'Dibaca langsung di HP lewat OCR offline tanpa API Key.'
                    : 'Harga tiap menu langsung dihitung setelah diskon.'}
              </span>
            </button>

            {scanError && (
              <div
                role="status"
                className="rounded-xl px-3 py-2 text-[11.5px] font-medium"
                style={{ backgroundColor: 'var(--danger-bg)', color: 'var(--danger-fg)' }}
              >
                {scanError}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <button
                type="button"
                onClick={() => setShowAddItem((v) => !v)}
                className="font-semibold underline"
                style={{ color: 'var(--text-secondary)' }}
              >
                Isi manual
              </button>
              {nativeOcrAvailable ? (
                <span
                  className="truncate font-semibold"
                  style={{ color: 'var(--safe-fg)' }}
                >
                  OCR Offline aktif · Tanpa API Key
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowGeminiConfig((v) => !v)}
                  className="truncate font-semibold"
                  style={{ color: savedGeminiKey ? 'var(--safe-fg)' : 'var(--text-muted)' }}
                >
                  {savedGeminiKey
                    ? `Gemini aktif (${maskApiKeyPreview(savedGeminiKey)})`
                    : 'Gemini AI (opsional web)'}
                </button>
              )}
            </div>

            {showGeminiConfig && geminiConfig}
            {showAddItem && addItemForm}
          </section>
        ) : (
          <section className="space-y-3 rounded-[22px] border p-4" style={cardStyle}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <input
                  type="text"
                  aria-label="Nama toko"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Nama toko"
                  className="w-full bg-transparent font-display text-base font-bold outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
                <input
                  type="date"
                  aria-label="Tanggal"
                  value={billDate}
                  onChange={(e) => setBillDate(e.target.value)}
                  className="bg-transparent text-[11px] outline-none"
                  style={{ color: 'var(--text-muted)' }}
                />
              </div>
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  disabled={scanBusy}
                  onClick={handlePickReceipt}
                  aria-label="Scan struk lain"
                  className="pressable flex h-9 w-9 items-center justify-center rounded-xl border disabled:opacity-60"
                  style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-surface-2)' }}
                >
                  <AppIcon name="camera" size={15} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPendingConfirm({
                      title: 'Mulai struk baru?',
                      description: 'Struk yang sedang dibuka dan belum disimpan akan dibuang.',
                      confirmLabel: 'Ya, Baru',
                      danger: true,
                      onConfirm: () => {
                        setPendingConfirm(null);
                        resetDraft();
                      },
                    })
                  }
                  className="pressable h-9 rounded-xl border px-2.5 text-[11px] font-semibold"
                  style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
                >
                  Baru
                </button>
              </div>
            </div>

            {scanBusy && (
              <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                Membaca struk baru...
              </div>
            )}
            {scanError && (
              <div
                role="status"
                className="rounded-xl px-3 py-2 text-[11.5px] font-medium"
                style={{ backgroundColor: 'var(--danger-bg)', color: 'var(--danger-fg)' }}
              >
                {scanError}
              </div>
            )}

            {/* Item list at after-discount prices */}
            <ul className="divide-y rounded-2xl border" style={{ ...inputStyle }}>
              {receipt.lines.map((l) => {
                // Fees are folded in, so only strike the original when the line really got cheaper
                const discounted = l.finalTotal < l.originalTotal;
                return (
                  <li
                    key={l.item.id}
                    className="flex items-center justify-between gap-2 px-3 py-2.5"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold leading-snug">{l.item.name}</div>
                      {l.item.qty > 1 && (
                        <div className="num-tabular text-[11px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                          {l.item.qty} × {formatRupiah(l.unitFinal)}
                          <span style={{ color: 'var(--text-muted)' }}> /pcs</span>
                        </div>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <div className="text-right">
                        <div className="num-tabular text-[13px] font-bold">
                          {formatRupiah(l.finalTotal)}
                        </div>
                        {discounted && (
                          <div
                            className="num-tabular text-[10px] line-through"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {formatRupiah(l.originalTotal)}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setItems((prev) => prev.filter((x) => x.id !== l.item.id))}
                        aria-label={`Hapus ${l.item.name}`}
                        className="flex h-7 w-7 items-center justify-center rounded-md"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        <AppIcon name="close" size={13} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>

            {showAddItem ? (
              addItemForm
            ) : (
              <button
                type="button"
                onClick={() => setShowAddItem(true)}
                className="text-[11px] font-semibold underline"
                style={{ color: 'var(--text-secondary)' }}
              >
                + Menu yang terlewat
              </button>
            )}

            {/* Total paid, editable in case the scan misread it */}
            <div className="rounded-2xl px-3.5 py-3" style={{ backgroundColor: 'var(--bg-canvas)' }}>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="split-final-total" className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                  Total dibayar
                </label>
                {receipt.totalSaving > 0 && (
                  <span
                    className="rounded-full px-2 py-0.5 text-[10.5px] font-bold"
                    style={{ backgroundColor: 'var(--safe-bg)', color: 'var(--safe-fg)' }}
                  >
                    Hemat {formatRupiah(receipt.totalSaving)}
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-1">
                <span className="font-display text-xl font-bold">Rp</span>
                <input
                  id="split-final-total"
                  type="text"
                  inputMode="numeric"
                  value={parsedFinalTotal > 0 ? parsedFinalTotal.toLocaleString('id-ID') : ''}
                  onChange={(e) => setFinalTotalInput(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder={receipt.grossSubtotal.toLocaleString('id-ID')}
                  className="num-tabular w-full bg-transparent font-display text-2xl font-bold outline-none"
                  style={{ color: 'var(--text-primary)' }}
                />
              </div>
              {receipt.sharedNames.length > 0 && (
                <div className="mt-1 text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                  Harga menu sudah termasuk {receipt.sharedNames.join(', ').toLowerCase()}{' '}
                  ({formatRupiah(receipt.sharedSubtotal)}, dibagi rata per porsi)
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="min-w-0 truncate" style={{ color: 'var(--text-muted)' }}>
                {paymentNote.trim() ? `Transfer: ${paymentNote}` : 'Tambah info rekening di pesan'}
              </span>
              <button
                type="button"
                onClick={() => setShowPaymentNoteEdit((v) => !v)}
                className="shrink-0 font-bold underline"
              >
                {showPaymentNoteEdit ? 'Tutup' : 'Atur'}
              </button>
            </div>
            {showPaymentNoteEdit && (
              <div className="flex gap-1.5">
                <input
                  type="text"
                  aria-label="Info transfer"
                  value={paymentNote}
                  onChange={(e) => setPaymentNote(e.target.value)}
                  placeholder="Contoh: BCA 123456 a.n. Reza"
                  className="min-h-[38px] min-w-0 flex-1 rounded-xl border px-3 text-xs"
                  style={inputStyle}
                />
                <button
                  type="button"
                  onClick={() => {
                    updateSettings({ splitPaymentNote: paymentNote.trim() });
                    setShowPaymentNoteEdit(false);
                  }}
                  className="pressable min-h-[38px] rounded-xl px-3 text-xs font-bold"
                  style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                >
                  Simpan
                </button>
              </div>
            )}

            <div className="grid grid-cols-12 gap-1.5">
              <button
                type="button"
                onClick={handleShare}
                className="pressable col-span-6 flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl text-xs font-bold text-white"
                style={{ backgroundColor: '#157A4C' }}
              >
                <AppIcon name="send" size={14} />
                Bagikan
              </button>
              <button
                type="button"
                onClick={() => handleCopy(shareMessage)}
                aria-label="Salin rincian"
                className="pressable col-span-2 flex min-h-[44px] items-center justify-center rounded-xl border"
                style={{ backgroundColor: 'var(--bg-surface-2)', borderColor: 'var(--border-subtle)' }}
              >
                <AppIcon name="copy" size={15} />
              </button>
              <button
                type="button"
                onClick={handleSave}
                className="pressable col-span-4 flex min-h-[44px] items-center justify-center gap-1 rounded-xl text-xs font-bold"
                style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
              >
                <AppIcon name="check" size={14} />
                {editingBillId ? 'Perbarui' : 'Simpan'}
              </button>
            </div>
          </section>
        ))}

      {section === 'history' && (
        <section className="space-y-2">
          {savedBills.length === 0 ? (
            <div className="rounded-[22px] border p-5 text-center text-xs" style={{ ...cardStyle, color: 'var(--text-muted)' }}>
              Belum ada struk tersimpan.
            </div>
          ) : (
            savedBills.map((rec) => (
              <div
                key={rec.id}
                className="flex items-center gap-2 rounded-[18px] border p-3"
                style={cardStyle}
              >
                <button
                  type="button"
                  onClick={() => openRecord(rec)}
                  className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <div className="truncate font-display text-sm font-bold">{rec.title}</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {formatMediumDateId(rec.date)} · {rec.items.length} menu
                    </div>
                  </div>
                  <div className="num-tabular shrink-0 font-display text-sm font-bold">
                    {formatRupiah(rec.finalPaidAmount)}
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Hapus ${rec.title}`}
                  onClick={() =>
                    setPendingConfirm({
                      title: `Hapus "${rec.title}"?`,
                      description: 'Struk ini akan dihapus dari riwayat.',
                      confirmLabel: 'Ya, Hapus',
                      danger: true,
                      onConfirm: () => {
                        setPendingConfirm(null);
                        deleteSplitBill(rec.id);
                        if (editingBillId === rec.id) resetDraft();
                      },
                    })
                  }
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                  style={{ color: 'var(--danger-fg)', backgroundColor: 'var(--danger-bg)' }}
                >
                  <AppIcon name="trash" size={14} />
                </button>
              </div>
            ))
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title ?? ''}
        description={pendingConfirm?.description ?? ''}
        confirmLabel={pendingConfirm?.confirmLabel ?? 'Lanjutkan'}
        danger={pendingConfirm?.danger}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => pendingConfirm?.onConfirm()}
      />
    </div>
  );
};
