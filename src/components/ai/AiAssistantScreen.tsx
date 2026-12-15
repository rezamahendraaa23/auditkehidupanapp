import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ModalPortal } from '../common/ModalPortal';
import { lockPageScroll } from '../common/scrollLock';
import { AppIcon } from '../icons/Icons';
import { CategoryGlyph } from '../icons/CategoryGlyph';
import { useAppStore } from '../../store/useAppStore';
import {
  askFinanceAi,
  buildFinanceContext,
  normalizeAiTransactions,
  type AiChatTurn,
  type AiTransactionDraft,
} from '../../engine/financeAi';
import {
  readLocalGeminiApiKey,
  sanitizeGeminiApiKey,
  saveLocalGeminiApiKey,
  testGeminiApiConnection,
} from '../../engine/receiptScanner';
import {
  startVoiceRecording,
  supportsVoiceRecording,
  type VoiceClip,
  type VoiceRecording,
} from '../../engine/voiceRecorder';
import { formatRupiah, formatShortDateId } from '../../engine/date';

type DraftState = 'pending' | 'saved' | 'dismissed';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  voice?: boolean;
  thinking?: boolean;
  error?: boolean;
  drafts?: AiTransactionDraft[];
  draftState?: DraftState;
  retry?: { text?: string; audio?: VoiceClip };
}

// Kept for the app session so closing and pulling down again continues the chat
let sessionMessages: ChatMessage[] = [];

const SUGGESTIONS = [
  'Rekap pengeluaranku minggu ini',
  'Sisa uangku cukup sampai gajian?',
  'Kategori mana yang paling boros?',
  'Bandingkan dengan periode lalu',
  'Tagihan apa yang belum dibayar?',
  'Makan siang 20rb',
];

const ENTER_MS = 320;
let idSeq = 0;
const newId = () => `ai_${Date.now().toString(36)}_${(idSeq++).toString(36)}`;

interface AiAssistantScreenProps {
  open: boolean;
  onClose: () => void;
  onEditDraft: (draft: AiTransactionDraft) => void;
}

/** Bold (**x**) inside one line of model text */
function renderInline(line: string): React.ReactNode[] {
  return line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

/** Small markdown subset the model is asked to use: paragraphs, "- " / "1. " lists, bold */
function ModelText({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? 'ol' : 'ul';
    blocks.push(
      <Tag
        key={`l${blocks.length}`}
        className={`space-y-1 pl-5 ${list.ordered ? 'list-decimal' : 'list-disc'}`}
      >
        {list.items.map((it, i) => (
          <li key={i}>{renderInline(it)}</li>
        ))}
      </Tag>
    );
    list = null;
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    const numbered = line.match(/^\d+[.)]\s+(.*)$/);
    if (bullet || numbered) {
      const ordered = !!numbered;
      if (list && list.ordered !== ordered) flush();
      if (!list) list = { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]);
      continue;
    }
    flush();
    if (line) {
      blocks.push(
        <p key={`p${blocks.length}`}>{renderInline(line.replace(/^#+\s*/, ''))}</p>
      );
    }
  }
  flush();
  return <div className="space-y-2">{blocks}</div>;
}

export const AiAssistantScreen: React.FC<AiAssistantScreenProps> = ({ open, onClose, onEditDraft }) => {
  const store = useAppStore();
  const { state, updateSettings, saveTransaction, showToast, todayIso } = store;

  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const [messages, setMessagesState] = useState<ChatMessage[]>(sessionMessages);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [latched, setLatched] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [keyInput, setKeyInput] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyStatus, setKeyStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [showKeySetup, setShowKeySetup] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const recRef = useRef<{ promise: Promise<VoiceRecording>; startedAt: number } | null>(null);
  const latchedRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  const apiKey = useMemo(
    () => sanitizeGeminiApiKey(state.settings.geminiApiKey) || readLocalGeminiApiKey(),
    [state.settings.geminiApiKey]
  );
  const needsKey = !apiKey || showKeySetup;
  const catById = useMemo(() => new Map(state.categories.map((c) => [c.id, c])), [state.categories]);
  const goalById = useMemo(() => new Map(state.savingsGoals.map((g) => [g.id, g])), [state.savingsGoals]);

  const setMessages = (updater: (prev: ChatMessage[]) => ChatMessage[]) => {
    setMessagesState((prev) => {
      const next = updater(prev);
      sessionMessages = next;
      return next;
    });
  };

  // Slide down from the top on open, back up on close
  useEffect(() => {
    if (open) {
      setMounted(true);
      let r2 = 0;
      const r1 = requestAnimationFrame(() => {
        r2 = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(r1);
        cancelAnimationFrame(r2);
      };
    }
    setShown(false);
    const t = window.setTimeout(() => setMounted(false), ENTER_MS);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!mounted) return;
    return lockPageScroll();
  }, [mounted]);

  useEffect(() => {
    if (!open) {
      cancelRecording();
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, onClose]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, mounted]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const historyFor = (msgs: ChatMessage[]): AiChatTurn[] =>
    msgs
      .filter((m) => !m.thinking && !m.error && m.text.trim())
      .map((m) => {
        if (m.role === 'model' && m.drafts?.length) {
          const list = m.drafts
            .map((d) => `${d.type} ${formatRupiah(d.amount)} ${catById.get(d.categoryId)?.name ?? ''} "${d.note}"`)
            .join('; ');
          const status =
            m.draftState === 'saved' ? 'sudah disimpan' : m.draftState === 'dismissed' ? 'dibatalkan' : 'belum disimpan';
          return { role: 'model' as const, text: `${m.text}\n[Draf transaksi: ${list} — ${status}]` };
        }
        return { role: m.role, text: m.text };
      });

  const send = async (payload: { text?: string; audio?: VoiceClip }, replaceId?: string) => {
    const text = payload.text?.trim();
    if (busy || (!text && !payload.audio)) return;
    if (!apiKey) {
      setShowKeySetup(true);
      return;
    }
    setNotice(null);
    setBusy(true);

    const userId = newId();
    const modelId = newId();
    const previous = (replaceId ? messages.filter((m) => m.id !== replaceId) : messages).slice();
    // A retried message drops its failed answer and is asked again
    const prior = replaceId ? previous.slice(0, -1) : previous;
    const userMsg: ChatMessage = payload.audio
      ? { id: userId, role: 'user', text: 'Pesan suara', voice: true }
      : { id: userId, role: 'user', text: text ?? '' };
    setMessages(() => [...prior, userMsg, { id: modelId, role: 'model', text: '', thinking: true }]);

    const controller = new AbortController();
    abortRef.current = controller;
    const res = await askFinanceAi({
      apiKey,
      context: buildFinanceContext({
        state,
        todayIso,
        periods: store.periods,
        selectedSummary: store.selectedSummary,
        activeBills: store.activeBills,
        goalsProgress: store.goalsProgress,
      }),
      defaultExpenseCategoryId: state.settings.defaultExpenseCategoryId,
      history: historyFor(prior),
      text,
      audio: payload.audio ? { base64: payload.audio.base64, mimeType: payload.audio.mimeType } : undefined,
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    abortRef.current = null;
    setBusy(false);

    if (!res.ok) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === modelId
            ? { ...m, thinking: false, error: true, text: res.error ?? 'Gagal.', retry: payload }
            : m
        )
      );
      return;
    }

    const drafts = normalizeAiTransactions(res.rawTransactions, state, todayIso);
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id === userId && m.voice) return { ...m, text: res.transcript || 'Pesan suara' };
        if (m.id === modelId) {
          return {
            ...m,
            thinking: false,
            text: res.reply || (drafts.length ? 'Ini yang aku tangkap:' : 'Hmm, aku belum paham. Coba ulangi ya.'),
            drafts: drafts.length ? drafts : undefined,
            draftState: drafts.length ? 'pending' : undefined,
          };
        }
        return m;
      })
    );
  };

  const saveDrafts = (msgId: string) => {
    const msg = messages.find((m) => m.id === msgId);
    if (!msg?.drafts?.length || msg.draftState !== 'pending') return;
    for (const d of msg.drafts) {
      saveTransaction({
        type: d.type,
        amount: d.amount,
        date: d.date,
        categoryId: d.categoryId,
        goalId: d.goalId,
        billId: null,
        billPeriodId: null,
        note: d.note,
      });
    }
    setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, draftState: 'saved' } : m)));
    showToast(
      msg.drafts.length === 1 ? 'Transaksi tersimpan' : `${msg.drafts.length} transaksi tersimpan`,
      'success'
    );
  };

  const removeDraft = (msgId: string, index: number) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId || !m.drafts) return m;
        const drafts = m.drafts.filter((_, i) => i !== index);
        return drafts.length ? { ...m, drafts } : { ...m, drafts: undefined, draftState: 'dismissed' };
      })
    );
  };

  const editDraft = (msgId: string, index: number) => {
    const draft = messages.find((m) => m.id === msgId)?.drafts?.[index];
    if (!draft) return;
    removeDraft(msgId, index);
    onEditDraft(draft);
  };

  // --- Voice: hold to talk, or tap once to start and tap again to send ---
  function cancelRecording() {
    const cur = recRef.current;
    recRef.current = null;
    latchedRef.current = false;
    setRecording(false);
    setLatched(false);
    cur?.promise.then((r) => r.cancel()).catch(() => {});
  }

  const finishRecording = async () => {
    const cur = recRef.current;
    if (!cur) return;
    recRef.current = null;
    latchedRef.current = false;
    setRecording(false);
    setLatched(false);
    let rec: VoiceRecording;
    try {
      rec = await cur.promise;
    } catch {
      return;
    }
    const clip = await rec.stop();
    if (!clip) {
      setNotice('Suaranya terlalu singkat. Tahan tombol mic sambil bicara.');
      return;
    }
    void send({ audio: clip });
  };

  const onMicDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    if (busy) return;
    if (recRef.current) {
      if (latchedRef.current) void finishRecording();
      return;
    }
    if (!apiKey) {
      setShowKeySetup(true);
      return;
    }
    if (!supportsVoiceRecording()) {
      setNotice('Perekam suara tidak didukung di sini. Ketik saja pesannya.');
      return;
    }
    setNotice(null);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const promise = startVoiceRecording(() => void finishRecording());
    recRef.current = { promise, startedAt: performance.now() };
    setRecording(true);
    promise.catch((err: unknown) => {
      if (recRef.current?.promise !== promise) return;
      recRef.current = null;
      latchedRef.current = false;
      setRecording(false);
      setLatched(false);
      const name = err instanceof DOMException ? err.name : '';
      setNotice(
        name === 'NotAllowedError'
          ? 'Izin mikrofon ditolak. Izinkan mikrofon untuk Audit Kehidupan di pengaturan HP.'
          : 'Mikrofon tidak bisa dipakai. Ketik saja pesannya.'
      );
    });
  };

  const onMicUp = () => {
    const cur = recRef.current;
    if (!cur || latchedRef.current) return;
    if (performance.now() - cur.startedAt < 350) {
      latchedRef.current = true;
      setLatched(true);
      return;
    }
    void finishRecording();
  };

  const handleSaveKey = async () => {
    const clean = sanitizeGeminiApiKey(keyInput);
    if (!clean) {
      setKeyStatus({ ok: false, text: 'Tempel API Key dari Google AI Studio dulu.' });
      return;
    }
    setKeyBusy(true);
    setKeyStatus(null);
    const res = await testGeminiApiConnection(clean);
    setKeyBusy(false);
    if (!res.ok) {
      setKeyStatus({ ok: false, text: res.message });
      return;
    }
    saveLocalGeminiApiKey(clean);
    updateSettings({ geminiApiKey: clean }, false);
    setKeyInput('');
    setShowKeySetup(false);
    setKeyStatus(null);
  };

  const newChat = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setNotice(null);
    setMessages(() => []);
  };

  if (!mounted) return null;

  const orbState = recording ? 'listening' : busy ? 'thinking' : 'idle';
  const empty = messages.length === 0;

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-title"
        className="fixed inset-0 z-[55] flex justify-center"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          transform: shown ? 'translate3d(0,0,0)' : 'translate3d(0,-100%,0)',
          opacity: shown ? 1 : 0.4,
          transition: `transform ${ENTER_MS}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${ENTER_MS}ms ease`,
          willChange: 'transform',
        }}
      >
        <div
          className="flex h-full w-full max-w-[480px] flex-col"
          style={{ paddingTop: 'var(--safe-top)', paddingBottom: 'var(--safe-bottom)' }}
        >
          {/* Header */}
          <div className="flex items-center gap-3 px-4 pb-2 pt-3">
            <div className="ai-orb h-9 w-9 shrink-0" data-state={orbState} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <h2 id="ai-title" className="font-display text-lg font-bold leading-tight">
                Tanya AI
              </h2>
              <p className="truncate text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                {recording
                  ? 'Mendengarkan...'
                  : busy
                    ? 'Sedang mikir...'
                    : 'Catat lewat suara atau tanya soal keuanganmu'}
              </p>
            </div>
            {!empty && (
              <button
                type="button"
                onClick={newChat}
                aria-label="Mulai chat baru"
                className="pressable flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-bold"
                style={{ backgroundColor: 'var(--bg-surface-2)' }}
              >
                <AppIcon name="edit" size={14} />
                Baru
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Tanya AI"
              className="pressable flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
              style={{ backgroundColor: 'var(--bg-surface-2)' }}
            >
              <AppIcon name="chevron-up" size={18} />
            </button>
          </div>

          {/* Conversation */}
          <div ref={listRef} className="flex-1 overflow-y-auto px-4 pb-3" aria-live="polite">
            {needsKey ? (
              <div className="mx-auto mt-6 max-w-[380px] space-y-3">
                <div className="flex justify-center">
                  <div className="ai-orb h-20 w-20" data-state="idle" aria-hidden="true" />
                </div>
                <h3 className="text-center font-display text-lg font-bold">Sambungkan Gemini</h3>
                <p className="text-center text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                  Gratis dari Google. Buka <strong>aistudio.google.com/apikey</strong>, buat API key, lalu
                  tempel di sini. Key ini juga dipakai untuk scan struk Split Bill.
                </p>
                <label htmlFor="ai-key" className="sr-only">
                  Gemini API Key
                </label>
                <input
                  id="ai-key"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="AIza..."
                  value={keyInput}
                  onChange={(e) => {
                    setKeyInput(e.target.value);
                    setKeyStatus(null);
                  }}
                  className="min-h-[48px] w-full rounded-xl border px-3 text-sm"
                  style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)' }}
                />
                {keyStatus && (
                  <p
                    className="rounded-xl px-3 py-2 text-xs"
                    style={{
                      backgroundColor: keyStatus.ok ? 'var(--safe-bg)' : 'var(--danger-bg)',
                      color: keyStatus.ok ? 'var(--safe-fg)' : 'var(--danger-fg)',
                    }}
                  >
                    {keyStatus.text}
                  </p>
                )}
                <button
                  type="button"
                  disabled={keyBusy}
                  onClick={handleSaveKey}
                  className="pressable min-h-[48px] w-full rounded-xl text-sm font-bold disabled:opacity-70"
                  style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                >
                  {keyBusy ? 'Mengecek key...' : 'Simpan & sambungkan'}
                </button>
                {apiKey && (
                  <button
                    type="button"
                    onClick={() => setShowKeySetup(false)}
                    className="pressable min-h-[44px] w-full rounded-xl text-sm font-bold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Batal
                  </button>
                )}
                <p className="text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Saat bertanya, ringkasan data keuanganmu dikirim ke Google Gemini untuk dijawab.
                </p>
              </div>
            ) : empty ? (
              <div className="flex min-h-full flex-col items-center justify-center pb-6 text-center">
                <div className="ai-orb h-28 w-28" data-state={orbState} aria-hidden="true" />
                <h3 className="mt-6 font-display text-xl font-bold">Mau catat atau tanya apa?</h3>
                <p className="mt-1 max-w-[300px] text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                  Tahan tombol mic lalu bilang misalnya <strong>"makan siang 20rb"</strong>, atau tanya
                  rekap keuanganmu.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void send({ text: s })}
                      className="pressable rounded-full border px-3.5 py-2 text-[12.5px] font-semibold"
                      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <ul className="space-y-3 pt-2">
                {messages.map((m) => (
                  <li key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    {m.role === 'user' ? (
                      <div
                        className="max-w-[82%] rounded-[20px] rounded-br-md px-3.5 py-2.5 text-[14px]"
                        style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                      >
                        {m.voice && (
                          <span className="mb-0.5 flex items-center gap-1 text-[10.5px] font-bold opacity-70">
                            <AppIcon name="mic" size={11} /> Suara
                          </span>
                        )}
                        {m.text}
                      </div>
                    ) : (
                      <div className="w-full max-w-[92%] space-y-2">
                        <div
                          className="rounded-[20px] rounded-bl-md border px-3.5 py-2.5 text-[14px] leading-relaxed"
                          style={{
                            backgroundColor: m.error ? 'var(--danger-bg)' : 'var(--bg-surface)',
                            borderColor: m.error ? 'transparent' : 'var(--border-subtle)',
                            color: m.error ? 'var(--danger-fg)' : undefined,
                          }}
                        >
                          {m.thinking ? (
                            <span className="ai-dots inline-flex py-1" style={{ color: 'var(--text-muted)' }} aria-label="AI sedang menjawab">
                              <span />
                              <span />
                              <span />
                            </span>
                          ) : (
                            <ModelText text={m.text} />
                          )}
                          {m.error && m.retry && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void send(m.retry!, m.id)}
                              className="pressable mt-2 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold"
                              style={{ backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }}
                            >
                              <AppIcon name="sync" size={13} /> Coba lagi
                            </button>
                          )}
                        </div>

                        {m.drafts && m.drafts.length > 0 && (
                          <div
                            className="overflow-hidden rounded-[20px] border"
                            style={{ backgroundColor: 'var(--bg-surface)', borderColor: m.draftState === 'saved' ? 'var(--safe-fg)' : 'var(--border-strong)' }}
                          >
                            <ul>
                              {m.drafts.map((d, i) => {
                                const cat = catById.get(d.categoryId);
                                const label =
                                  d.type === 'saving'
                                    ? (d.goalId && goalById.get(d.goalId)?.name) || 'Tabungan'
                                    : cat?.name ?? 'Lainnya';
                                const color =
                                  d.type === 'income' ? 'var(--info-fg)' : d.type === 'saving' ? 'var(--safe-fg)' : 'var(--danger-fg)';
                                return (
                                  <li
                                    key={i}
                                    className="flex items-center gap-2.5 border-b px-3 py-2.5 last:border-b-0"
                                    style={{ borderColor: 'var(--border-subtle)' }}
                                  >
                                    <span
                                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white"
                                      style={{ backgroundColor: cat?.color ?? '#2B2E38' }}
                                    >
                                      <CategoryGlyph icon={cat?.icon ?? 'saving'} imageUrl={cat?.customIconDataUrl} size={16} />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <div className="truncate text-sm font-bold">{d.note}</div>
                                      <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
                                        {label} · {d.date === todayIso ? 'Hari ini' : formatShortDateId(d.date)}
                                      </div>
                                    </div>
                                    <span className="num-tabular shrink-0 text-sm font-bold" style={{ color }}>
                                      {d.type === 'income' ? '+' : d.type === 'expense' ? '-' : ''}
                                      {formatRupiah(d.amount)}
                                    </span>
                                    {m.draftState === 'pending' && (
                                      <div className="flex shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => editDraft(m.id, i)}
                                          aria-label={`Ubah ${d.note}`}
                                          className="pressable flex h-9 w-9 items-center justify-center rounded-full"
                                          style={{ color: 'var(--text-secondary)' }}
                                        >
                                          <AppIcon name="edit" size={15} />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => removeDraft(m.id, i)}
                                          aria-label={`Hapus ${d.note}`}
                                          className="pressable flex h-9 w-9 items-center justify-center rounded-full"
                                          style={{ color: 'var(--text-secondary)' }}
                                        >
                                          <AppIcon name="close" size={15} />
                                        </button>
                                      </div>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                            {m.draftState === 'pending' ? (
                              <button
                                type="button"
                                onClick={() => saveDrafts(m.id)}
                                className="pressable flex min-h-[46px] w-full items-center justify-center gap-2 text-sm font-bold"
                                style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                              >
                                <AppIcon name="check" size={16} />
                                Simpan{m.drafts.length > 1 ? ` ${m.drafts.length} transaksi` : ''}
                              </button>
                            ) : (
                              <div
                                className="flex min-h-[40px] items-center justify-center gap-1.5 text-xs font-bold"
                                style={{ backgroundColor: 'var(--safe-bg)', color: 'var(--safe-fg)' }}
                              >
                                <AppIcon name="check" size={14} /> Tersimpan
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Composer */}
          {!needsKey && (
            <div className="px-3 pb-3 pt-1">
              {notice && (
                <p
                  className="mb-2 rounded-xl px-3 py-2 text-xs"
                  style={{ backgroundColor: 'var(--warn-bg)', color: 'var(--warn-fg)' }}
                  role="status"
                >
                  {notice}
                </p>
              )}
              <form
                className="flex items-end gap-2 rounded-[26px] border py-1.5 pl-4 pr-1.5"
                style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-strong)' }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const t = input;
                  setInput('');
                  void send({ text: t });
                }}
              >
                {recording ? (
                  <div key="rec" className="flex min-h-[44px] flex-1 items-center gap-2.5">
                    <div className="ai-orb h-8 w-8 shrink-0" data-state="listening" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold">Mendengarkan...</div>
                      <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                        {latched ? 'Ketuk tombol merah untuk kirim' : 'Lepas untuk kirim'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={cancelRecording}
                      aria-label="Batal rekam"
                      className="pressable flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                      style={{ backgroundColor: 'var(--bg-surface-2)' }}
                    >
                      <AppIcon name="close" size={16} />
                    </button>
                  </div>
                ) : (
                  <React.Fragment key="type">
                    <label htmlFor="ai-input" className="sr-only">
                      Pesan untuk AI
                    </label>
                    <textarea
                      id="ai-input"
                      rows={1}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          e.currentTarget.form?.requestSubmit();
                        }
                      }}
                      placeholder="Ketik atau tahan mic..."
                      className="max-h-28 min-h-[44px] flex-1 resize-none bg-transparent py-2.5 text-[15px] outline-none"
                      style={{ fieldSizing: 'content' } as React.CSSProperties}
                    />
                  </React.Fragment>
                )}
                {input.trim() && !recording ? (
                  <button
                    key="send"
                    type="submit"
                    disabled={busy}
                    aria-label="Kirim"
                    className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-60"
                    style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                  >
                    <AppIcon name="send" size={18} />
                  </button>
                ) : (
                  // Same element while idle and recording, so the finger that started a
                  // hold still lifts off this button and sends the voice note
                  <button
                    key="mic"
                    type="button"
                    disabled={busy && !recording}
                    onPointerDown={onMicDown}
                    onPointerUp={onMicUp}
                    onPointerCancel={() => {
                      if (!latchedRef.current) cancelRecording();
                    }}
                    onContextMenu={(e) => e.preventDefault()}
                    aria-label={recording ? 'Kirim pesan suara' : 'Tahan untuk bicara'}
                    className="pressable flex h-11 w-11 shrink-0 select-none items-center justify-center rounded-full disabled:opacity-60"
                    style={{
                      backgroundColor: recording ? 'var(--danger-fg)' : 'var(--fab-bg)',
                      color: recording ? '#fff' : 'var(--fab-fg)',
                      touchAction: 'none',
                    }}
                  >
                    <AppIcon name={recording && latched ? 'send' : 'mic'} size={19} />
                  </button>
                )}
              </form>
            </div>
          )}
        </div>
      </div>
    </ModalPortal>
  );
};
