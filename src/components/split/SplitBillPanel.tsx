import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  SplitBillItem,
  SplitBillRecord,
  SplitParticipant,
} from '../../types/finance';
import {
  buildGroupWaMessage,
  buildIndividualWaMessage,
  buildWaDeepLink,
  computeSplitBill,
  looksLikeSharedFeeItem,
  normalizeWaPhone,
  parseReceiptTextOffline,
} from '../../engine/splitBill';
import {
  maskApiKeyPreview,
  readLocalGeminiApiKey,
  sanitizeGeminiApiKey,
  saveLocalGeminiApiKey,
  scanReceiptScreenshotWithGemini,
  testGeminiApiConnection,
} from '../../engine/receiptScanner';
import { formatMediumDateId, formatRupiah } from '../../engine/date';
import { generateId } from '../../storage/db';
import { useAppStore } from '../../store/useAppStore';
import { AppIcon } from '../icons/Icons';
import { ConfirmDialog } from '../modals/ConfirmDialog';

type SplitSection = 'builder' | 'contacts' | 'history';

const ME_PARTICIPANT: SplitParticipant = {
  id: 'me',
  name: 'Saya',
  phoneWa: '',
  isMe: true,
};

export const SplitBillPanel: React.FC = () => {
  const {
    state,
    todayIso,
    updateSettings,
    saveSplitContact,
    deleteSplitContact,
    saveSplitBill,
    deleteSplitBill,
    toggleSplitBillParticipantPaid,
    recordMySplitShareAsExpense,
    showToast,
  } = useAppStore();

  const [section, setSection] = useState<SplitSection>('builder');

  // Active Split Bill Draft state
  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [billDate, setBillDate] = useState(todayIso);
  const [finalTotalInput, setFinalTotalInput] = useState('');
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>([]);
  const [items, setItems] = useState<SplitBillItem[]>([]);
  const [expenseCategoryId, setExpenseCategoryId] = useState(
    state.settings.defaultExpenseCategoryId || 'cat_konsumsi'
  );

  // Quick add friend inline
  const [friendName, setFriendName] = useState('');
  const [friendWa, setFriendWa] = useState('');

  // Quick add item inline
  const [newItemName, setNewItemName] = useState('');
  const [newItemPrice, setNewItemPrice] = useState('');
  const [newItemQty, setNewItemQty] = useState('1');
  const [newItemShared, setNewItemShared] = useState(false);

  // AI Receipt Scanner & Offline Paste Text drawers
  const [showGeminiConfig, setShowGeminiConfig] = useState(false);
  const [geminiKeyInput, setGeminiKeyInput] = useState(
    () =>
      sanitizeGeminiApiKey(state.settings.geminiApiKey) ||
      readLocalGeminiApiKey()
  );
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [geminiTestBusy, setGeminiTestBusy] = useState(false);
  const [geminiTestStatus, setGeminiTestStatus] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanStatus, setScanStatus] = useState<{ ok: boolean; text: string } | null>(
    null
  );
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteText, setPasteText] = useState('');

  // Keep local Gemini key synced whenever store hydrates or updates
  const savedGeminiKey = useMemo(
    () =>
      sanitizeGeminiApiKey(state.settings.geminiApiKey) ||
      readLocalGeminiApiKey(),
    [state.settings.geminiApiKey]
  );

  useEffect(() => {
    if (savedGeminiKey && !geminiKeyInput) {
      setGeminiKeyInput(savedGeminiKey);
    }
  }, [savedGeminiKey, geminiKeyInput]);

  // Payment note ("Transfer ke: ...")
  const [paymentNote, setPaymentNote] = useState(
    state.settings.splitPaymentNote || ''
  );
  const [showPaymentNoteEdit, setShowPaymentNoteEdit] = useState(false);

  // Contacts tab form
  const [contactEditId, setContactEditId] = useState<string | null>(null);
  const [contactName, setContactName] = useState('');
  const [contactWa, setContactWa] = useState('');

  // Expanded history record
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => void;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const geminiInputRef = useRef<HTMLInputElement>(null);

  const savedContacts = useMemo(
    () =>
      state.splitContacts
        .filter((c) => !c.deletedAt)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [state.splitContacts]
  );

  const savedBills = useMemo(
    () =>
      state.splitBills
        .filter((b) => !b.deletedAt)
        .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt)),
    [state.splitBills]
  );

  const expenseCategories = useMemo(
    () =>
      state.categories
        .filter((c) => c.kind === 'expense' && !c.deletedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [state.categories]
  );

  const participants: SplitParticipant[] = useMemo(() => {
    const friends: SplitParticipant[] = selectedContactIds
      .map((cid) => savedContacts.find((c) => c.id === cid))
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .map((c) => ({
        id: c.id,
        name: c.name,
        phoneWa: c.phoneWa,
      }));
    return [ME_PARTICIPANT, ...friends];
  }, [savedContacts, selectedContactIds]);

  const parsedFinalTotal = useMemo(() => {
    const num = Number(finalTotalInput.replace(/[^0-9]/g, ''));
    return Number.isFinite(num) && num > 0 ? num : 0;
  }, [finalTotalInput]);

  const calc = useMemo(
    () => computeSplitBill(participants, items, parsedFinalTotal),
    [participants, items, parsedFinalTotal]
  );

  const activeRecord = useMemo(
    () => (editingBillId ? savedBills.find((b) => b.id === editingBillId) ?? null : null),
    [editingBillId, savedBills]
  );

  const handleResetDraft = () => {
    setEditingBillId(null);
    setTitle('');
    setBillDate(todayIso);
    setFinalTotalInput('');
    setItems([]);
    setScanStatus(null);
  };

  const resolveCurrentGeminiKey = () =>
    sanitizeGeminiApiKey(geminiInputRef.current?.value) ||
    sanitizeGeminiApiKey(geminiKeyInput) ||
    savedGeminiKey;

  const commitGeminiKeySave = (clean: string) => {
    saveLocalGeminiApiKey(clean);
    setGeminiKeyInput(clean);
    updateSettings({ geminiApiKey: clean }, false);
    setScanStatus(null);
    setGeminiTestStatus({
      ok: true,
      text: `API Key tersimpan (${maskApiKeyPreview(clean)}). Ketuk Tes Koneksi untuk memastikan aktif.`,
    });
    showToast('Gemini API Key disimpan lokal di HP.', 'success');
  };

  const handleSaveGeminiKey = () => {
    const clean =
      sanitizeGeminiApiKey(geminiInputRef.current?.value) ||
      sanitizeGeminiApiKey(geminiKeyInput);
    if (!clean) {
      setGeminiTestStatus({
        ok: false,
        text: 'Kolom Gemini API Key masih kosong. Tempel key dari Google AI Studio dulu.',
      });
      showToast('Tempel Gemini API Key dulu sebelum klik Simpan.', 'danger');
      return;
    }
    if (savedGeminiKey && clean !== savedGeminiKey) {
      setPendingConfirm({
        title: 'Ganti Gemini API Key yang tersimpan?',
        description: `Key lama (${maskApiKeyPreview(savedGeminiKey)}) akan diganti dengan key baru (${maskApiKeyPreview(clean)}).`,
        confirmLabel: 'Ya, Ganti Key',
        onConfirm: () => {
          setPendingConfirm(null);
          commitGeminiKeySave(clean);
        },
      });
      return;
    }
    commitGeminiKeySave(clean);
  };

  const handleTestGeminiConnection = async () => {
    const clean = resolveCurrentGeminiKey();
    if (!clean) {
      setGeminiTestStatus({
        ok: false,
        text: 'Masukkan Gemini API Key terlebih dahulu sebelum tes koneksi.',
      });
      showToast('Masukkan Gemini API Key dulu.', 'danger');
      return;
    }
    // Persist synchronously before testing so key is never lost
    saveLocalGeminiApiKey(clean);
    setGeminiKeyInput(clean);
    if (clean !== state.settings.geminiApiKey) {
      updateSettings({ geminiApiKey: clean }, false);
    }

    setGeminiTestBusy(true);
    setGeminiTestStatus(null);
    const res = await testGeminiApiConnection(clean);
    setGeminiTestBusy(false);
    setGeminiTestStatus({ ok: res.ok, text: res.message });
    if (res.ok) {
      setScanStatus(null);
    }
    showToast(res.message, res.ok ? 'success' : 'danger');
  };

  const handleTriggerReceiptUpload = () => {
    const effectiveKey = resolveCurrentGeminiKey();
    if (!effectiveKey) {
      setShowGeminiConfig(true);
      setScanStatus({
        ok: false,
        text: 'Masukkan dan simpan Gemini API Key dulu sebelum memilih screenshot struk.',
      });
      showToast('Masukkan Gemini API Key terlebih dahulu.', 'danger');
      return;
    }
    // Ensure key is flushed synchronously before Android launches the external Gallery Picker
    saveLocalGeminiApiKey(effectiveKey);
    if (effectiveKey !== state.settings.geminiApiKey) {
      updateSettings({ geminiApiKey: effectiveKey }, false);
    }
    setScanStatus(null);
    fileInputRef.current?.click();
  };

  const handleUploadReceiptFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const cleanKey =
      sanitizeGeminiApiKey(geminiKeyInput) ||
      sanitizeGeminiApiKey(state.settings.geminiApiKey) ||
      readLocalGeminiApiKey();
    if (!cleanKey) {
      setShowGeminiConfig(true);
      setScanStatus({
        ok: false,
        text: 'Masukkan Gemini API Key gratis dari Google AI Studio dulu agar screenshot struk bisa dibaca otomatis.',
      });
      return;
    }

    saveLocalGeminiApiKey(cleanKey);
    if (cleanKey !== state.settings.geminiApiKey) {
      updateSettings({ geminiApiKey: cleanKey }, false);
    }

    setScanBusy(true);
    setScanStatus(null);
    const res = await scanReceiptScreenshotWithGemini(file, cleanKey);
    setScanBusy(false);

    if (!res.ok || !res.draft) {
      setScanStatus({ ok: false, text: res.message });
      showToast(res.message, 'danger');
      return;
    }

    if (res.draft.merchant && !title.trim()) {
      setTitle(res.draft.merchant);
    }
    if (res.draft.finalTotal > 0) {
      setFinalTotalInput(String(res.draft.finalTotal));
    }

    const mappedItems: SplitBillItem[] = res.draft.items.map((it) => ({
      id: generateId('sbi'),
      name: it.name,
      unitPrice: it.unitPrice,
      qty: it.qty,
      mode: it.isShared ? 'shared_equal' : 'assigned',
      assigneeIds: [],
    }));
    setItems(mappedItems);
    setScanStatus({ ok: true, text: res.message });
    showToast(res.message, 'success');
  };

  const handleParseOfflineText = () => {
    const draft = parseReceiptTextOffline(pasteText);
    if (draft.items.length === 0) {
      showToast(
        'Belum ada baris item + harga yang terbaca. Format contoh: "Kopi Mantan 19.000".',
        'danger'
      );
      return;
    }
    if (draft.merchant && !title.trim()) setTitle(draft.merchant);
    if (draft.finalTotal > 0) setFinalTotalInput(String(draft.finalTotal));
    setItems((prev) => [
      ...prev,
      ...draft.items.map((it) => ({
        id: generateId('sbi'),
        name: it.name,
        unitPrice: it.unitPrice,
        qty: it.qty,
        mode: (it.isShared ? 'shared_equal' : 'assigned') as
          | 'shared_equal'
          | 'assigned',
        assigneeIds: [],
      })),
    ]);
    setPasteText('');
    setShowPasteBox(false);
    showToast(`${draft.items.length} item berhasil dimasukkan dari teks.`, 'success');
  };

  const handleQuickAddFriend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendName.trim()) return;
    const saved = saveSplitContact({
      name: friendName.trim(),
      phoneWa: friendWa.trim(),
    });
    setSelectedContactIds((prev) =>
      prev.includes(saved.id) ? prev : [...prev, saved.id]
    );
    setFriendName('');
    setFriendWa('');
  };

  const handleToggleParticipant = (contactId: string) => {
    setSelectedContactIds((prev) => {
      const exists = prev.includes(contactId);
      const next = exists
        ? prev.filter((id) => id !== contactId)
        : [...prev, contactId];
      if (exists) {
        // Also remove deleted participant from item assignments
        setItems((cur) =>
          cur.map((it) => ({
            ...it,
            assigneeIds: it.assigneeIds.filter((pid) => pid !== contactId),
          }))
        );
      }
      return next;
    });
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newItemName.trim();
    const priceNum = Math.round(Number(newItemPrice.replace(/[^0-9]/g, '')));
    const qtyNum = Math.max(1, Math.round(Number(newItemQty) || 1));
    if (!cleanName || !Number.isFinite(priceNum) || priceNum <= 0) return;

    const autoShared = newItemShared || looksLikeSharedFeeItem(cleanName);
    setItems((prev) => [
      ...prev,
      {
        id: generateId('sbi'),
        name: cleanName,
        unitPrice: priceNum,
        qty: qtyNum,
        mode: autoShared ? 'shared_equal' : 'assigned',
        assigneeIds: [],
      },
    ]);
    setNewItemName('');
    setNewItemPrice('');
    setNewItemQty('1');
    setNewItemShared(false);
  };

  const handleToggleItemAssignee = (itemId: string, participantId: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const exists = it.assigneeIds.includes(participantId);
        return {
          ...it,
          mode: 'assigned',
          assigneeIds: exists
            ? it.assigneeIds.filter((id) => id !== participantId)
            : [...it.assigneeIds, participantId],
        };
      })
    );
  };

  const handleToggleItemMode = (itemId: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === itemId
          ? {
              ...it,
              mode: it.mode === 'shared_equal' ? 'assigned' : 'shared_equal',
            }
          : it
      )
    );
  };

  // Splits a qty > 1 line into individual 1x lines so different people can claim each cup/plate easily
  const handleSplitQuantityItem = (itemId: string) => {
    setItems((prev) => {
      const out: SplitBillItem[] = [];
      for (const it of prev) {
        if (it.id !== itemId || it.qty <= 1) {
          out.push(it);
          continue;
        }
        for (let k = 0; k < it.qty; k += 1) {
          out.push({
            ...it,
            id: k === 0 ? it.id : generateId('sbi'),
            qty: 1,
            assigneeIds: k === 0 ? it.assigneeIds : [],
          });
        }
      }
      return out;
    });
  };

  const persistCurrentBill = (): SplitBillRecord | null => {
    if (items.length === 0) {
      showToast('Tambahkan minimal 1 item struk terlebih dahulu.', 'danger');
      return null;
    }
    const saved = saveSplitBill(
      {
        title: title.trim() || 'Patungan',
        date: billDate,
        participants,
        items,
        finalPaidAmount: calc.finalPaidAmount,
        paidParticipantIds: activeRecord?.paidParticipantIds ?? ['me'],
        myExpenseTxId: activeRecord?.myExpenseTxId ?? null,
      },
      editingBillId ?? undefined
    );
    setEditingBillId(saved.id);
    return saved;
  };

  const handleRecordMyShare = () => {
    const meBreakdown = calc.breakdowns.find((b) => b.participant.isMe);
    if (!meBreakdown || meBreakdown.finalAmount <= 0) {
      showToast('Pilih minimal 1 item milik "Saya" terlebih dahulu.', 'danger');
      return;
    }
    const saved = persistCurrentBill();
    if (!saved) return;
    recordMySplitShareAsExpense({
      billId: saved.id,
      amount: meBreakdown.finalAmount,
      title: saved.title,
      date: saved.date,
      categoryId: expenseCategoryId,
    });
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} berhasil disalin.`, 'success');
    } catch {
      showToast('Gagal menyalin otomatis ke clipboard.', 'danger');
    }
  };

  const handleLoadBillIntoBuilder = (rec: SplitBillRecord) => {
    setEditingBillId(rec.id);
    setTitle(rec.title);
    setBillDate(rec.date);
    setFinalTotalInput(String(rec.finalPaidAmount));
    setSelectedContactIds(
      rec.participants.filter((p) => !p.isMe).map((p) => p.id)
    );
    setItems(rec.items);
    setSection('builder');
  };

  const handleSaveContactForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!contactName.trim()) return;
    saveSplitContact(
      { name: contactName.trim(), phoneWa: contactWa.trim() },
      contactEditId ?? undefined
    );
    setContactEditId(null);
    setContactName('');
    setContactWa('');
  };

  return (
    <div className="animate-fade space-y-3.5">
      {/* Compact Sub-Nav: Buat Baru | Kontak WA | Riwayat */}
      <div
        className="grid grid-cols-3 gap-1.5 rounded-2xl border p-1"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {(
          [
            { id: 'builder', label: editingBillId ? 'Edit Patungan' : 'Buat Baru' },
            { id: 'contacts', label: `Kontak WA (${savedContacts.length})` },
            { id: 'history', label: `Riwayat (${savedBills.length})` },
          ] as const
        ).map((tab) => {
          const active = section === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className="pressable min-h-[38px] rounded-xl px-2 text-[11.5px] font-bold transition-colors"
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

      {/* SECTION 1: SPLIT BILL BUILDER */}
      {section === 'builder' && (
        <div className="space-y-3.5">
          {/* Step 1: Upload SS Struk (AI Vision) or Paste Text + Final Paid Total */}
          <section
            className="space-y-3 rounded-[22px] border p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold">
                  1. Struk & Total Final After Diskon
                </h2>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Upload screenshot pesanan atau input item. Hitungan eksak Rp0 selisih.
                </p>
              </div>
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setPendingConfirm({
                      title: 'Kosongkan draft Split Bill ini?',
                      description:
                        'Daftar item dan pembagian yang belum disimpan akan dibersihkan untuk mulai tagihan baru.',
                      confirmLabel: 'Ya, Mulai Baru',
                      danger: true,
                      onConfirm: () => {
                        setPendingConfirm(null);
                        handleResetDraft();
                      },
                    })
                  }
                  className="pressable shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold"
                  style={{
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  Baru
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={scanBusy}
                onClick={handleTriggerReceiptUpload}
                className="pressable flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold disabled:opacity-60"
                style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
              >
                <AppIcon name="camera" size={16} />
                <span>{scanBusy ? 'Membaca SS...' : 'Scan SS Struk'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowPasteBox((v) => !v)}
                className="pressable flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <AppIcon name="copy" size={15} />
                <span>Tempel Teks</span>
              </button>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadReceiptFile}
              className="hidden"
            />

            {/* Gemini API Key toggle (stored locally only) */}
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span
                className="truncate"
                style={{
                  color: savedGeminiKey ? 'var(--safe-fg)' : 'var(--text-muted)',
                  fontWeight: savedGeminiKey ? 600 : 400,
                }}
              >
                {savedGeminiKey
                  ? `Gemini aktif (${maskApiKeyPreview(savedGeminiKey)})`
                  : 'Butuh Gemini API Key gratis untuk scan gambar'}
              </span>
              <button
                type="button"
                onClick={() => setShowGeminiConfig((v) => !v)}
                className="shrink-0 font-bold underline"
                style={{ color: 'var(--text-primary)' }}
              >
                {showGeminiConfig ? 'Tutup' : 'Atur API Key'}
              </button>
            </div>

            {showGeminiConfig && (
              <div
                className="space-y-2.5 rounded-2xl border p-3"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="gemini-api-key"
                    className="text-[11px] font-bold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Gemini API Key (Disimpan Lokal di HP Saja)
                  </label>
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] font-semibold underline"
                    style={{ color: 'var(--safe-fg)' }}
                  >
                    Ambil Gratis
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
                      setGeminiTestStatus(null);
                    }}
                    onInput={(e) => {
                      setGeminiKeyInput((e.target as HTMLInputElement).value);
                    }}
                    placeholder="AIzaSy..."
                    className="min-h-[40px] flex-1 rounded-xl border px-3 text-xs"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowGeminiKey((v) => !v)}
                    aria-label="Lihat atau sembunyikan Gemini Key"
                    className="flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-xl border"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <AppIcon name={showGeminiKey ? 'eye-off' : 'eye'} size={15} />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleSaveGeminiKey}
                    className="pressable min-h-[40px] rounded-xl px-3 text-xs font-bold"
                    style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                  >
                    Simpan Key
                  </button>
                  <button
                    type="button"
                    disabled={geminiTestBusy}
                    onClick={handleTestGeminiConnection}
                    className="pressable flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold disabled:opacity-60"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <AppIcon name="sync" size={14} />
                    <span>{geminiTestBusy ? 'Menguji...' : 'Tes Koneksi'}</span>
                  </button>
                </div>

                {geminiTestStatus && (
                  <div
                    role="status"
                    className="rounded-xl px-3 py-2 text-[11px] font-medium"
                    style={{
                      backgroundColor: geminiTestStatus.ok
                        ? 'var(--safe-bg)'
                        : 'var(--danger-bg)',
                      color: geminiTestStatus.ok
                        ? 'var(--safe-fg)'
                        : 'var(--danger-fg)',
                    }}
                  >
                    {geminiTestStatus.text}
                  </div>
                )}
              </div>
            )}

            {showPasteBox && (
              <div
                className="space-y-2 rounded-2xl border p-3"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <label
                  htmlFor="paste-receipt-text"
                  className="block text-[11px] font-bold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Tempel Teks Struk (100% Offline)
                </label>
                <textarea
                  id="paste-receipt-text"
                  rows={4}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={'Kopi Kenangan\nKopi Mantan 19.000\nRoti Coklat 9.000\nTake Away 2.000\nTotal 24.500'}
                  className="w-full rounded-xl border p-2.5 text-xs"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="button"
                  onClick={handleParseOfflineText}
                  className="pressable min-h-[40px] w-full rounded-xl text-xs font-bold"
                  style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                >
                  Masukkan Item dari Teks
                </button>
              </div>
            )}

            {scanStatus && (
              <div
                role="status"
                className="rounded-xl px-3 py-2 text-[11.5px] font-medium"
                style={{
                  backgroundColor: scanStatus.ok
                    ? 'var(--safe-bg)'
                    : 'var(--danger-bg)',
                  color: scanStatus.ok ? 'var(--safe-fg)' : 'var(--danger-fg)',
                }}
              >
                {scanStatus.text}
              </div>
            )}

            {/* Merchant Title, Date, and Final Paid Total */}
            <div className="grid grid-cols-12 gap-2">
              <div className="col-span-7">
                <label
                  htmlFor="split-title"
                  className="mb-1 block text-[11px] font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Nama Pesanan / Toko
                </label>
                <input
                  id="split-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Misal: Kopi Kenangan"
                  className="min-h-[42px] w-full rounded-xl border px-3 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              <div className="col-span-5">
                <label
                  htmlFor="split-date"
                  className="mb-1 block text-[11px] font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Tanggal
                </label>
                <input
                  id="split-date"
                  type="date"
                  value={billDate}
                  onChange={(e) => setBillDate(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border px-2 text-xs font-medium"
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
                htmlFor="split-final-total"
                className="mb-1 block text-[11px] font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Harga Final Dibayar After Diskon (Rp)
              </label>
              <input
                id="split-final-total"
                type="number"
                inputMode="numeric"
                min="0"
                step="1"
                value={finalTotalInput}
                onChange={(e) => setFinalTotalInput(e.target.value)}
                placeholder={
                  calc.grossSubtotal > 0
                    ? `Subtotal ${calc.grossSubtotal.toLocaleString('id-ID')} (isi jika ada diskon/ongkir)`
                    : 'Misal: 90200'
                }
                className="num-tabular min-h-[46px] w-full rounded-xl border px-3 text-base font-bold"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
              {calc.grossSubtotal > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
                  <span
                    className="rounded-full px-2.5 py-0.5"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    Subtotal item: {formatRupiah(calc.grossSubtotal)}
                  </span>
                  {calc.netAdjustment < 0 && (
                    <span
                      className="rounded-full px-2.5 py-0.5"
                      style={{
                        backgroundColor: 'var(--safe-bg)',
                        color: 'var(--safe-fg)',
                      }}
                    >
                      Diskon {formatRupiah(Math.abs(calc.netAdjustment))} (
                      {Math.abs(calc.effectiveDiscountRate * 100).toFixed(1)}%)
                    </span>
                  )}
                  {calc.netAdjustment > 0 && (
                    <span
                      className="rounded-full px-2.5 py-0.5"
                      style={{
                        backgroundColor: 'var(--warn-bg)',
                        color: 'var(--warn-fg)',
                      }}
                    >
                      Tambahan +{formatRupiah(calc.netAdjustment)}
                    </span>
                  )}
                  {calc.sharedSubtotal > 0 && (
                    <span
                      className="rounded-full px-2.5 py-0.5"
                      style={{
                        backgroundColor: 'var(--info-bg)',
                        color: 'var(--info-fg)',
                      }}
                    >
                      Take Away/Bersama {formatRupiah(calc.sharedSubtotal)} bagi rata
                    </span>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Step 2: Peserta Patungan & Mapping No WA */}
          <section
            className="space-y-3 rounded-[22px] border p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div>
              <h2 className="font-display text-sm font-bold">
                2. Peserta Patungan & Mapping WA
              </h2>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Ketuk nama teman dari kontak tersimpan, atau tambah baru langsung beserta No WA.
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <span
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-xs font-bold text-white"
                style={{ backgroundColor: '#157A4C' }}
              >
                <AppIcon name="check" size={13} />
                <span>Saya</span>
              </span>

              {savedContacts.map((c) => {
                const picked = selectedContactIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleToggleParticipant(c.id)}
                    className="pressable inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors"
                    style={
                      picked
                        ? {
                            backgroundColor: 'var(--fab-bg)',
                            borderColor: 'var(--fab-bg)',
                            color: 'var(--fab-fg)',
                          }
                        : {
                            backgroundColor: 'var(--bg-surface-2)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }
                    }
                  >
                    {picked && <AppIcon name="check" size={12} />}
                    <span>{c.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Quick inline Add Friend + WA number */}
            <form onSubmit={handleQuickAddFriend} className="grid grid-cols-12 gap-1.5">
              <input
                type="text"
                aria-label="Nama teman patungan"
                value={friendName}
                onChange={(e) => setFriendName(e.target.value)}
                placeholder="Nama teman (misal: Andi)"
                className="col-span-5 min-h-[40px] rounded-xl border px-2.5 text-xs"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <input
                type="tel"
                aria-label="Nomor WhatsApp teman"
                value={friendWa}
                onChange={(e) => setFriendWa(e.target.value)}
                placeholder="No WA: 0812..."
                className="col-span-5 min-h-[40px] rounded-xl border px-2.5 text-xs"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="submit"
                aria-label="Simpan teman ke kontak dan peserta"
                className="pressable col-span-2 flex min-h-[40px] items-center justify-center rounded-xl text-xs font-bold"
                style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
              >
                <AppIcon name="plus" size={15} />
              </button>
            </form>
          </section>

          {/* Step 3: Daftar Item Struk & Pilih Punya Siapa */}
          <section
            className="space-y-3 rounded-[22px] border p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold">
                  3. Pilih Item Punya Siapa ({items.length})
                </h2>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Ketuk nama pemilik di tiap item. Item Take Away/Ongkir otomatis bisa dibagi rata.
                </p>
              </div>
            </div>

            {items.length > 0 && (
              <div className="space-y-2">
                {items.map((item) => {
                  const lineTotal = item.unitPrice * item.qty;
                  const unassigned =
                    item.mode === 'assigned' && item.assigneeIds.length === 0;
                  return (
                    <div
                      key={item.id}
                      className="space-y-2 rounded-2xl border p-3"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: unassigned
                          ? 'var(--warn-fg)'
                          : 'var(--border-subtle)',
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold leading-snug">
                            {item.name}
                          </div>
                          <div
                            className="num-tabular text-[11px]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {item.qty > 1
                              ? `${item.qty}x ${formatRupiah(item.unitPrice)} = ${formatRupiah(lineTotal)}`
                              : formatRupiah(lineTotal)}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          {item.qty > 1 && (
                            <button
                              type="button"
                              onClick={() => handleSplitQuantityItem(item.id)}
                              className="pressable rounded-lg border px-2 py-1 text-[10px] font-bold"
                              style={{
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              Pecah 1-1
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleItemMode(item.id)}
                            className="pressable rounded-lg px-2 py-1 text-[10px] font-bold"
                            style={
                              item.mode === 'shared_equal'
                                ? {
                                    backgroundColor: 'var(--info-bg)',
                                    color: 'var(--info-fg)',
                                  }
                                : {
                                    backgroundColor: 'var(--bg-surface-2)',
                                    color: 'var(--text-secondary)',
                                  }
                            }
                          >
                            {item.mode === 'shared_equal'
                              ? 'Bagi Rata'
                              : 'Pribadi'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setItems((prev) =>
                                prev.filter((x) => x.id !== item.id)
                              )
                            }
                            aria-label={`Hapus item ${item.name}`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            <AppIcon name="trash" size={14} />
                          </button>
                        </div>
                      </div>

                      {item.mode === 'shared_equal' ? (
                        <div
                          className="text-[11px] font-semibold"
                          style={{ color: 'var(--info-fg)' }}
                        >
                          Dibagi rata ke semua peserta aktif ({calc.activeParticipantCount}{' '}
                          orang)
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {participants.map((p) => {
                            const selected = item.assigneeIds.includes(p.id);
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => handleToggleItemAssignee(item.id, p.id)}
                                className="pressable min-h-[32px] rounded-full border px-2.5 text-[11px] font-semibold transition-colors"
                                style={
                                  selected
                                    ? {
                                        backgroundColor: p.isMe
                                          ? '#157A4C'
                                          : 'var(--fab-bg)',
                                        borderColor: p.isMe
                                          ? '#157A4C'
                                          : 'var(--fab-bg)',
                                        color: p.isMe
                                          ? '#FFFFFF'
                                          : 'var(--fab-fg)',
                                      }
                                    : {
                                        backgroundColor: 'var(--bg-surface-2)',
                                        borderColor: 'var(--border-subtle)',
                                        color: 'var(--text-secondary)',
                                      }
                                }
                              >
                                {p.name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Inline Quick Add Item Form */}
            <form
              onSubmit={handleAddItem}
              className="space-y-2 rounded-2xl border p-3"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="grid grid-cols-12 gap-1.5">
                <input
                  type="text"
                  aria-label="Nama menu atau biaya"
                  value={newItemName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewItemName(val);
                    if (looksLikeSharedFeeItem(val)) setNewItemShared(true);
                  }}
                  placeholder="Nama menu / Take Away"
                  className="col-span-6 min-h-[40px] rounded-xl border px-2.5 text-xs"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  step="1"
                  aria-label="Harga satuan Rupiah"
                  value={newItemPrice}
                  onChange={(e) => setNewItemPrice(e.target.value)}
                  placeholder="Harga (Rp)"
                  className="num-tabular col-span-4 min-h-[40px] rounded-xl border px-2.5 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  aria-label="Jumlah qty"
                  value={newItemQty}
                  onChange={(e) => setNewItemQty(e.target.value)}
                  className="num-tabular col-span-2 min-h-[40px] rounded-xl border px-1.5 text-center text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-2 text-[11.5px] font-medium">
                  <input
                    type="checkbox"
                    checked={newItemShared}
                    onChange={(e) => setNewItemShared(e.target.checked)}
                    className="h-4 w-4 accent-blue-600"
                  />
                  <span>Bagi rata semua (Take Away / Ongkir)</span>
                </label>
                <button
                  type="submit"
                  className="pressable min-h-[36px] rounded-xl px-3.5 text-xs font-bold"
                  style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                >
                  + Tambah
                </button>
              </div>
            </form>
          </section>

          {/* Step 4: Exact Breakdown & 1-Tap Kirim WA */}
          {items.length > 0 && (
            <section
              className="space-y-3 rounded-[22px] border p-4"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-bold">
                    4. Tagihan Final & Kirim WA
                  </h2>
                  <div className="num-tabular mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
                    Total terbagi: <strong>{formatRupiah(calc.sumOfShares)}</strong> /{' '}
                    {formatRupiah(calc.finalPaidAmount)}
                  </div>
                </div>
                <span
                  className="shrink-0 rounded-full px-2.5 py-1 text-[10.5px] font-bold"
                  style={
                    calc.exactMatch
                      ? { backgroundColor: 'var(--safe-bg)', color: 'var(--safe-fg)' }
                      : { backgroundColor: 'var(--warn-bg)', color: 'var(--warn-fg)' }
                  }
                >
                  {calc.exactMatch
                    ? 'Pas Rp0 selisih'
                    : `${calc.unassignedItems.length} belum dipilih`}
                </span>
              </div>

              {/* Payment Note (Rekening / QRIS / E-Wallet for WA message) */}
              <div>
                <div className="flex items-center justify-between text-[11px]">
                  <span style={{ color: 'var(--text-muted)' }}>
                    {paymentNote.trim()
                      ? `Info transfer di pesan WA: ${paymentNote}`
                      : 'Tambahkan info rekening / e-wallet agar otomatis tertulis di pesan WA'}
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
                  <div className="mt-1.5 flex gap-1.5">
                    <input
                      type="text"
                      aria-label="Info transfer rekening atau e-wallet"
                      value={paymentNote}
                      onChange={(e) => setPaymentNote(e.target.value)}
                      placeholder="Contoh: Blu / BCA 123456 a.n. Reza"
                      className="min-h-[38px] flex-1 rounded-xl border px-3 text-xs"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        updateSettings({ splitPaymentNote: paymentNote.trim() });
                        setShowPaymentNoteEdit(false);
                        showToast('Info transfer tersimpan untuk semua pesan WA.', 'success');
                      }}
                      className="pressable min-h-[38px] rounded-xl px-3 text-xs font-bold"
                      style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                    >
                      Simpan
                    </button>
                  </div>
                )}
              </div>

              {/* Individual Person Cards */}
              <div className="space-y-2.5">
                {calc.breakdowns
                  .filter((b) => b.finalAmount > 0 || b.items.length > 0)
                  .map((person) => {
                    const waMsg = buildIndividualWaMessage({
                      title,
                      date: billDate,
                      person,
                      calc,
                      paymentNote,
                    });
                    const waLink = buildWaDeepLink(person.participant.phoneWa, waMsg);
                    const hasPhone = Boolean(normalizeWaPhone(person.participant.phoneWa));

                    return (
                      <div
                        key={person.participant.id}
                        className="space-y-2 rounded-2xl border p-3.5"
                        style={{
                          backgroundColor: 'var(--bg-canvas)',
                          borderColor: person.participant.isMe
                            ? '#157A4C'
                            : 'var(--border-subtle)',
                        }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-display text-sm font-bold">
                                {person.participant.name}
                              </span>
                              {person.participant.isMe && (
                                <span
                                  className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                                  style={{
                                    backgroundColor: 'var(--safe-bg)',
                                    color: 'var(--safe-fg)',
                                  }}
                                >
                                  Porsi Kamu
                                </span>
                              )}
                            </div>
                            {!person.participant.isMe && (
                              <div
                                className="text-[11px]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {hasPhone
                                  ? `WA: +${normalizeWaPhone(person.participant.phoneWa)}`
                                  : 'Belum ada No WA (bisa pilih kontak saat buka WA)'}
                              </div>
                            )}
                          </div>
                          <div className="num-tabular text-right font-display text-lg font-bold">
                            {formatRupiah(person.finalAmount)}
                          </div>
                        </div>

                        {/* Itemized details */}
                        <div
                          className="space-y-0.5 text-[11px]"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          {person.items.map((it) => (
                            <div
                              key={`${person.participant.id}_${it.itemId}`}
                              className="flex justify-between gap-2"
                            >
                              <span className="truncate">
                                {it.name}
                                {it.shareCount > 1 ? ` (1/${it.shareCount})` : ''}
                              </span>
                              <span className="num-tabular shrink-0">
                                {formatRupiah(it.rawPrice)}
                              </span>
                            </div>
                          ))}
                          {person.discountOrFeeShare !== 0 && (
                            <div
                              className="flex justify-between gap-2 font-semibold"
                              style={{
                                color:
                                  person.discountOrFeeShare < 0
                                    ? 'var(--safe-fg)'
                                    : 'var(--warn-fg)',
                              }}
                            >
                              <span>
                                {person.discountOrFeeShare < 0
                                  ? 'Diskon proporsional'
                                  : 'Biaya/pajak proporsional'}
                              </span>
                              <span className="num-tabular">
                                {person.discountOrFeeShare < 0 ? '-' : '+'}
                                {formatRupiah(Math.abs(person.discountOrFeeShare))}
                              </span>
                            </div>
                          )}
                          {person.sharedFeeShare > 0 && (
                            <div
                              className="flex justify-between gap-2 font-semibold"
                              style={{ color: 'var(--info-fg)' }}
                            >
                              <span>Take Away / biaya bersama</span>
                              <span className="num-tabular">
                                +{formatRupiah(person.sharedFeeShare)}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Action Row */}
                        {person.participant.isMe ? (
                          <div className="space-y-2 pt-1">
                            <div className="flex items-center gap-1.5">
                              <select
                                aria-label="Kategori pengeluaran porsi saya"
                                value={expenseCategoryId}
                                onChange={(e) => setExpenseCategoryId(e.target.value)}
                                className="min-h-[38px] flex-1 rounded-xl border px-2.5 text-xs font-semibold"
                                style={{
                                  backgroundColor: 'var(--bg-surface)',
                                  borderColor: 'var(--border-subtle)',
                                  color: 'var(--text-primary)',
                                }}
                              >
                                {expenseCategories.map((c) => (
                                  <option key={c.id} value={c.id}>
                                    Catat ke: {c.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={handleRecordMyShare}
                                className="pressable min-h-[38px] shrink-0 rounded-xl px-3 text-xs font-bold text-white"
                                style={{ backgroundColor: '#157A4C' }}
                              >
                                {activeRecord?.myExpenseTxId
                                  ? 'Catat Lagi'
                                  : 'Catat Porsi Saya'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-12 gap-1.5 pt-1">
                            <a
                              href={waLink}
                              target="_blank"
                              rel="noreferrer"
                              className="pressable col-span-8 flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold text-white"
                              style={{
                                backgroundColor: '#157A4C',
                              }}
                            >
                              <AppIcon name="send" size={14} />
                              <span>Kirim WA ke {person.participant.name}</span>
                            </a>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyText(
                                  waMsg,
                                  `Rincian ${person.participant.name}`
                                )
                              }
                              className="pressable col-span-4 flex min-h-[40px] items-center justify-center gap-1 rounded-xl border px-2 text-xs font-semibold"
                              style={{
                                backgroundColor: 'var(--bg-surface-2)',
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-primary)',
                              }}
                            >
                              <AppIcon name="copy" size={13} />
                              <span>Salin</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>

              {/* Group Recap Copy + Save History */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(
                      buildGroupWaMessage({ title, date: billDate, calc, paymentNote }),
                      'Rekap grup WA'
                    )
                  }
                  className="pressable flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <AppIcon name="copy" size={14} />
                  <span>Salin Rekap Grup</span>
                </button>
                <button
                  type="button"
                  onClick={persistCurrentBill}
                  className="pressable flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold"
                  style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                >
                  <AppIcon name="check" size={14} />
                  <span>{editingBillId ? 'Perbarui Riwayat' : 'Simpan Riwayat'}</span>
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {/* SECTION 2: BUKU KONTAK WA */}
      {section === 'contacts' && (
        <section
          className="space-y-3 rounded-[22px] border p-4"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div>
            <h2 className="font-display text-sm font-bold">
              Buku Kontak WhatsApp Patungan
            </h2>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Simpan nama dan nomor WA teman sekali saja agar tinggal ketuk saat split bill.
            </p>
          </div>

          <form onSubmit={handleSaveContactForm} className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                required
                aria-label="Nama kontak WA"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Nama (misal: Budi)"
                className="min-h-[42px] rounded-xl border px-3 text-xs"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <input
                type="tel"
                aria-label="Nomor WA kontak"
                value={contactWa}
                onChange={(e) => setContactWa(e.target.value)}
                placeholder="081234567890"
                className="min-h-[42px] rounded-xl border px-3 text-xs"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                className="pressable min-h-[42px] flex-1 rounded-xl text-xs font-bold"
                style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
              >
                {contactEditId ? 'Simpan Perubahan Kontak' : '+ Tambah Kontak WA'}
              </button>
              {contactEditId && (
                <button
                  type="button"
                  onClick={() => {
                    setContactEditId(null);
                    setContactName('');
                    setContactWa('');
                  }}
                  className="pressable min-h-[42px] rounded-xl border px-3 text-xs font-semibold"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  Batal
                </button>
              )}
            </div>
          </form>

          {savedContacts.length === 0 ? (
            <div
              className="rounded-2xl border p-4 text-center text-xs"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              Belum ada kontak WA tersimpan. Tambahkan nama teman dan nomor WA di atas.
            </div>
          ) : (
            <div className="space-y-1.5">
              {savedContacts.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border px-3 py-2.5"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold">{c.name}</div>
                    <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {c.phoneWa ? `+${normalizeWaPhone(c.phoneWa)}` : 'Belum ada nomor WA'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setContactEditId(c.id);
                        setContactName(c.name);
                        setContactWa(c.phoneWa);
                      }}
                      aria-label={`Ubah kontak ${c.name}`}
                      className="pressable flex h-8 w-8 items-center justify-center rounded-lg border"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      <AppIcon name="edit" size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingConfirm({
                          title: `Hapus kontak WA "${c.name}"?`,
                          description:
                            'Kontak ini akan dihapus dari buku kontak Split Bill. Riwayat patungan lama tetap aman.',
                          confirmLabel: 'Ya, Hapus',
                          danger: true,
                          onConfirm: () => {
                            setPendingConfirm(null);
                            deleteSplitContact(c.id);
                          },
                        })
                      }
                      aria-label={`Hapus kontak ${c.name}`}
                      className="pressable flex h-8 w-8 items-center justify-center rounded-lg"
                      style={{ color: 'var(--danger-fg)' }}
                    >
                      <AppIcon name="trash" size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SECTION 3: RIWAYAT SPLIT BILL & PELACAK LUNAS */}
      {section === 'history' && (
        <section className="space-y-2.5">
          {savedBills.length === 0 ? (
            <div
              className="rounded-[22px] border p-5 text-center text-xs"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              Belum ada riwayat Split Bill tersimpan. Simpan hasil hitungan dari tab Buat Baru untuk melacak siapa yang sudah transfer.
            </div>
          ) : (
            savedBills.map((rec) => {
              const recCalc = computeSplitBill(
                rec.participants,
                rec.items,
                rec.finalPaidAmount
              );
              const friendShares = recCalc.breakdowns.filter(
                (b) => !b.participant.isMe && b.finalAmount > 0
              );
              const paidFriends = friendShares.filter((b) =>
                rec.paidParticipantIds.includes(b.participant.id)
              ).length;
              const isOpen = expandedHistoryId === rec.id;

              return (
                <div
                  key={rec.id}
                  className="overflow-hidden rounded-[22px] border"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedHistoryId(isOpen ? null : rec.id)
                    }
                    className="flex w-full items-center justify-between gap-3 p-4 text-left"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-display text-sm font-bold">
                        {rec.title}
                      </div>
                      <div
                        className="mt-0.5 text-[11px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {formatMediumDateId(rec.date)} · {friendShares.length} teman
                        {rec.myExpenseTxId ? ' · Porsi saya tercatat' : ''}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="num-tabular font-display text-sm font-bold">
                        {formatRupiah(rec.finalPaidAmount)}
                      </div>
                      <span
                        className="mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold"
                        style={
                          paidFriends === friendShares.length && friendShares.length > 0
                            ? {
                                backgroundColor: 'var(--safe-bg)',
                                color: 'var(--safe-fg)',
                              }
                            : {
                                backgroundColor: 'var(--warn-bg)',
                                color: 'var(--warn-fg)',
                              }
                        }
                      >
                        {paidFriends}/{friendShares.length} lunas
                      </span>
                    </div>
                  </button>

                  {isOpen && (
                    <div
                      className="space-y-2 border-t p-3.5"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      {friendShares.map((b) => {
                        const isPaid = rec.paidParticipantIds.includes(
                          b.participant.id
                        );
                        const waMsg = buildIndividualWaMessage({
                          title: rec.title,
                          date: rec.date,
                          person: b,
                          calc: recCalc,
                          paymentNote: state.settings.splitPaymentNote,
                        });
                        return (
                          <div
                            key={b.participant.id}
                            className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2"
                            style={{
                              backgroundColor: 'var(--bg-canvas)',
                              borderColor: 'var(--border-subtle)',
                            }}
                          >
                            <div className="min-w-0">
                              <div className="truncate text-xs font-bold">
                                {b.participant.name}
                              </div>
                              <div className="num-tabular text-xs font-semibold">
                                {formatRupiah(b.finalAmount)}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {!isPaid && (
                                <a
                                  href={buildWaDeepLink(b.participant.phoneWa, waMsg)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="pressable rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-white"
                                  style={{ backgroundColor: '#157A4C' }}
                                >
                                  Tagih WA
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  toggleSplitBillParticipantPaid(
                                    rec.id,
                                    b.participant.id
                                  )
                                }
                                className="pressable rounded-lg border px-2.5 py-1.5 text-[11px] font-bold"
                                style={
                                  isPaid
                                    ? {
                                        backgroundColor: 'var(--safe-bg)',
                                        borderColor: 'transparent',
                                        color: 'var(--safe-fg)',
                                      }
                                    : {
                                        backgroundColor: 'var(--bg-surface-2)',
                                        borderColor: 'var(--border-subtle)',
                                        color: 'var(--text-primary)',
                                      }
                                }
                              >
                                {isPaid ? 'Lunas' : 'Tandai Lunas'}
                              </button>
                            </div>
                          </div>
                        );
                      })}

                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleLoadBillIntoBuilder(rec)}
                          className="pressable min-h-[38px] flex-1 rounded-xl border text-xs font-semibold"
                          style={{
                            backgroundColor: 'var(--bg-surface-2)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          Buka / Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingConfirm({
                              title: `Hapus riwayat "${rec.title}"?`,
                              description:
                                'Catatan split bill dan status lunas teman untuk transaksi ini akan dihapus.',
                              confirmLabel: 'Ya, Hapus',
                              danger: true,
                              onConfirm: () => {
                                setPendingConfirm(null);
                                deleteSplitBill(rec.id);
                              },
                            })
                          }
                          className="pressable min-h-[38px] rounded-xl px-3 text-xs font-semibold"
                          style={{
                            backgroundColor: 'var(--danger-bg)',
                            color: 'var(--danger-fg)',
                          }}
                        >
                          Hapus
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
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
