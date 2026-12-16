import React, { useEffect, useRef, useState } from 'react';
import { ModalPortal } from '../common/ModalPortal';
import { lockPageScroll } from '../common/scrollLock';
import { AppIcon } from '../icons/Icons';
import { useAppStore } from '../../store/useAppStore';
import type { AiTransactionDraft } from '../../engine/financeAi';
import { discoverGeminiModels, modelLabel } from '../../engine/geminiModels';
import { GROQ_MODELS, saveGroqApiKey, testGroqKey } from '../../engine/groqAi';
import { AiVisuals } from './AiVisuals';
import { RekaDots, RekaWaitLine } from './RekaThinking';
import {
  sanitizeGeminiApiKey,
  saveLocalGeminiApiKey,
  testGeminiApiConnection,
  type ModelCheckState,
} from '../../engine/receiptScanner';
import {
  startVoiceRecording,
  supportsVoiceRecording,
  type VoiceClip,
  type VoiceRecording,
} from '../../engine/voiceRecorder';
import { RekaBuddy, type RekaMood } from './RekaBuddy';
import { DraftCard, ModelText, useAiChat } from './useAiChat';

const SUGGESTIONS = [
  'Rekap pengeluaranku minggu ini',
  'Sisa uangku cukup sampai gajian?',
  'Kategori mana yang paling boros?',
  'Bandingkan dengan periode lalu',
  'Tagihan apa yang belum dibayar?',
  'Makan siang 20rb',
];

const ENTER_MS = 320;

interface AiAssistantScreenProps {
  open: boolean;
  onClose: () => void;
  onEditDraft: (draft: AiTransactionDraft) => void;
}

/** Full Réka chat: the whole conversation, the key setup, typing and hold-to-talk */
export const AiAssistantScreen: React.FC<AiAssistantScreenProps> = ({ open, onClose, onEditDraft }) => {
  const { updateSettings } = useAppStore();
  const chat = useAiChat();
  const { messages, busy, apiKey } = chat;

  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const [input, setInput] = useState('');
  const [recording, setRecording] = useState(false);
  const [latched, setLatched] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [keyInput, setKeyInput] = useState('');
  const [keyBusy, setKeyBusy] = useState(false);
  const [keyStatus, setKeyStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [showKeySetup, setShowKeySetup] = useState(false);
  /** Which brain the key form is for; Groq is the fast default */
  const [provider, setProvider] = useState<'groq' | 'gemini'>('groq');
  const [modelChecks, setModelChecks] = useState<Partial<Record<string, ModelCheckState>>>({});
  const [checkModels, setCheckModels] = useState<string[]>([]);
  const [findingModels, setFindingModels] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const recRef = useRef<{ promise: Promise<VoiceRecording>; startedAt: number } | null>(null);
  const latchedRef = useRef(false);
  const levelRef = useRef(0);

  const needsKey = !apiKey || showKeySetup;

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

  const send = async (payload: { text?: string; audio?: VoiceClip }, replaceId?: string) => {
    if (!apiKey) {
      setShowKeySetup(true);
      return;
    }
    setNotice(null);
    await chat.send(payload, replaceId);
  };

  const editDraft = (msgId: string, index: number) => {
    const draft = chat.takeDraft(msgId, index);
    if (draft) onEditDraft(draft);
  };

  // --- Voice: hold to talk, or tap once to start and tap again to send ---
  function cancelRecording() {
    const cur = recRef.current;
    recRef.current = null;
    latchedRef.current = false;
    setRecording(false);
    setLatched(false);
    levelRef.current = 0;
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
    if (!chat.geminiKey) {
      setNotice('Pesan suara di sini butuh key Gemini. Tarik layar ke bawah buat ngomong lewat panel, atau ketik aja.');
      return;
    }
    if (!supportsVoiceRecording()) {
      setNotice('Perekam suara tidak didukung di sini. Ketik saja pesannya.');
      return;
    }
    setNotice(null);
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const promise = startVoiceRecording({
      onAutoStop: () => void finishRecording(),
      onLevel: (l) => {
        levelRef.current = l;
      },
    });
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
          ? 'Izin mikrofon ditolak. Izinkan mikrofon untuk RÉKA di pengaturan HP.'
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

  const finishKeySetup = (afterSave: () => void) => {
    // Leave the finished checklist on screen for a moment before moving on
    window.setTimeout(() => {
      afterSave();
      setKeyBusy(false);
      setKeyInput('');
      setShowKeySetup(false);
      setKeyStatus(null);
      setModelChecks({});
      setCheckModels([]);
    }, 900);
  };

  const handleSaveKey = async () => {
    if (provider === 'groq') {
      setKeyBusy(true);
      setKeyStatus(null);
      setCheckModels([...GROQ_MODELS]);
      setModelChecks(Object.fromEntries(GROQ_MODELS.map((m) => [m, 'checking' as const])));
      const res = await testGroqKey(keyInput);
      if (!res.ok) {
        setKeyBusy(false);
        setModelChecks(Object.fromEntries(GROQ_MODELS.map((m) => [m, 'failed' as const])));
        setKeyStatus({ ok: false, text: res.message });
        return;
      }
      setModelChecks(
        Object.fromEntries(GROQ_MODELS.map((m) => [m, res.models?.includes(m) ? ('ok' as const) : ('missing' as const)]))
      );
      saveGroqApiKey(keyInput);
      setKeyStatus({ ok: true, text: `${res.message} Réka siap ngebut!` });
      finishKeySetup(() => {});
      return;
    }
    const clean = sanitizeGeminiApiKey(keyInput);
    if (!clean) {
      setKeyStatus({ ok: false, text: 'Tempel API Key dari Google AI Studio dulu.' });
      return;
    }
    setKeyBusy(true);
    setKeyStatus(null);
    setModelChecks({});
    setCheckModels([]);
    setFindingModels(true);
    // Ask Google which Flash models this key has now, then check them one by one
    const models = await discoverGeminiModels(clean, { fresh: true });
    setFindingModels(false);
    setCheckModels(models);
    const res = await testGeminiApiConnection(clean, {
      models,
      onProgress: (model, st) => setModelChecks((prev) => ({ ...prev, [model]: st })),
    });
    if (!res.ok) {
      setKeyBusy(false);
      setKeyStatus({ ok: false, text: res.message });
      return;
    }
    saveLocalGeminiApiKey(clean);
    setKeyStatus({ ok: true, text: 'Key valid. Réka siap ngobrol!' });
    finishKeySetup(() => updateSettings({ geminiApiKey: clean }, false));
  };

  if (!mounted) return null;

  const mood: RekaMood = recording ? 'listening' : busy ? 'thinking' : 'idle';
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
          <div className="flex items-center gap-3 pb-2 pl-[18px] pr-3 pt-4">
            <span className="shrink-0" style={{ color: 'var(--text-primary)' }}>
              <RekaBuddy mood={mood} size={40} levelRef={levelRef} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 id="ai-title" className="font-display text-[16px] font-medium leading-tight">
                Réka
              </h2>
              <p className="truncate text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                {recording
                  ? 'Réka dengerin...'
                  : busy
                    ? 'Réka lagi mikir...'
                    : 'Partner keuanganmu. Catat lewat suara atau tanya apa aja soal uang.'}
              </p>
            </div>
            {!empty && (
              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  chat.newChat();
                }}
                aria-label="Mulai chat baru"
                className="pressable flex h-10 items-center rounded-full border px-4 text-[13px] font-semibold"
                style={{ borderColor: 'var(--line-2)' }}
              >
                Baru
              </button>
            )}
            {!needsKey && (
              <button
                type="button"
                onClick={() => setShowKeySetup(true)}
                aria-label="Atur API Key Réka"
                className="pressable flex h-11 w-10 shrink-0 items-center justify-center rounded-full"
                style={{ color: 'var(--text-secondary)' }}
              >
                <AppIcon name="settings" size={18} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Réka"
              className="pressable flex h-11 w-10 shrink-0 items-center justify-center rounded-full"
              style={{ color: 'var(--text-secondary)' }}
            >
              <AppIcon name="chevron-up" size={20} />
            </button>
          </div>

          {/* Conversation */}
          <div ref={listRef} className="flex-1 overflow-y-auto px-[22px] pb-3" aria-live="polite">
            {needsKey ? (
              <div className="mx-auto mt-6 max-w-[380px] space-y-4">
                <div className="flex justify-center" style={{ color: 'var(--text-primary)' }}>
                  <RekaBuddy mood="idle" size={88} followPointer />
                </div>
                <h3 className="text-center font-display text-[24px]" style={{ fontWeight: 300, letterSpacing: '-0.02em' }}>
                  Sambungkan otak Réka
                </h3>
                <div
                  role="tablist"
                  aria-label="Pilih penyedia AI"
                  className="grid grid-cols-2 border-b"
                  style={{ borderColor: 'var(--line)' }}
                >
                  {(['groq', 'gemini'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      role="tab"
                      aria-selected={provider === p}
                      disabled={keyBusy}
                      onClick={() => {
                        setProvider(p);
                        setKeyInput('');
                        setKeyStatus(null);
                        setModelChecks({});
                        setCheckModels([]);
                      }}
                      className="-mb-px min-h-[46px] border-b-2 text-[14px] font-semibold"
                      style={{
                        borderColor: provider === p ? 'var(--accent)' : 'transparent',
                        color: provider === p ? 'var(--text-primary)' : 'var(--text-muted)',
                      }}
                    >
                      {p === 'groq' ? 'Groq, paling cepat' : 'Gemini'}
                    </button>
                  ))}
                </div>
                <p className="text-center text-[13px]" style={{ color: 'var(--text-secondary)' }}>
                  {provider === 'groq' ? (
                    <>
                      Gratis, tanpa kartu kredit, jawabannya ngebut. Buka <strong>console.groq.com/keys</strong>,
                      buat API key, lalu tempel di sini.
                    </>
                  ) : (
                    <>
                      Gratis dari Google. Buka <strong>aistudio.google.com/apikey</strong>, buat API key, lalu
                      tempel di sini. Gemini juga dipakai buat scan struk Split Bill dan jadi cadangan kalau
                      Groq lagi penuh.
                    </>
                  )}
                </p>
                <label htmlFor="ai-key" className="sr-only">
                  {provider === 'groq' ? 'Groq API Key' : 'Gemini API Key'}
                </label>
                <input
                  id="ai-key"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={provider === 'groq' ? 'gsk_...' : 'AIza...'}
                  value={keyInput}
                  onChange={(e) => {
                    setKeyInput(e.target.value);
                    setKeyStatus(null);
                  }}
                  className="min-h-[48px] w-full border-b bg-transparent text-[15px] outline-none focus:border-[color:var(--accent)]"
                  style={{ borderColor: 'var(--line-2)', caretColor: 'var(--accent)', outline: 'none' }}
                />
                {findingModels && (
                  <p className="flex items-center gap-2 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                    <span className="ai-spinner" aria-hidden="true" /> Mencari model Gemini terbaru...
                  </p>
                )}
                {checkModels.length > 0 && (
                  <ul
                    className="space-y-1.5 border-y py-2.5"
                    style={{ borderColor: 'var(--line)' }}
                    aria-label="Pengecekan model Gemini"
                  >
                    {checkModels.map((model) => {
                      const st = modelChecks[model];
                      const text =
                        st === 'checking'
                          ? 'Mengecek...'
                          : st === 'ok'
                            ? 'Tersedia'
                            : st === 'missing'
                              ? 'Tidak tersedia'
                              : st === 'failed'
                                ? 'Gagal'
                                : 'Menunggu';
                      const color =
                        st === 'ok'
                          ? 'var(--ok)'
                          : st === 'failed'
                            ? 'var(--over)'
                            : 'var(--text-muted)';
                      return (
                        <li key={model} className="flex items-center gap-2.5 text-[13px]" style={{ opacity: st ? 1 : 0.5 }}>
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center" style={{ color }}>
                            {st === 'checking' ? (
                              <span className="ai-spinner" aria-hidden="true" />
                            ) : st === 'ok' ? (
                              <span className="animate-pop flex"><AppIcon name="check" size={16} /></span>
                            ) : st === 'missing' || st === 'failed' ? (
                              <AppIcon name="close" size={14} />
                            ) : (
                              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'currentColor' }} />
                            )}
                          </span>
                          <span className="flex-1 font-semibold">{model.startsWith('openai/gpt-oss-') ? `GPT OSS ${model.slice('openai/gpt-oss-'.length).toUpperCase()}` : modelLabel(model)}</span>
                          <span className="text-[11.5px] font-semibold" style={{ color }}>
                            {text}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {keyStatus && (
                  <p
                    className="text-[13px] font-medium"
                    style={{ color: keyStatus.ok ? 'var(--ok)' : 'var(--over)' }}
                  >
                    {keyStatus.text}
                  </p>
                )}
                <button
                  type="button"
                  disabled={keyBusy}
                  onClick={handleSaveKey}
                  className="pressable min-h-[52px] w-full rounded-full text-[14px] font-bold disabled:opacity-70"
                  style={{ backgroundColor: 'var(--ink)', color: 'var(--on-ink)' }}
                >
                  {keyBusy ? 'Mengecek key...' : 'Simpan & sambungkan'}
                </button>
                {provider === 'groq' && chat.groqKey && !keyBusy && (
                  <button
                    type="button"
                    onClick={() => {
                      saveGroqApiKey('');
                      setKeyStatus({ ok: true, text: 'Key Groq dihapus dari HP ini.' });
                    }}
                    className="pressable min-h-[44px] w-full rounded-full text-[13.5px] font-semibold"
                    style={{ color: 'var(--over)' }}
                  >
                    Hapus key Groq
                  </button>
                )}
                {apiKey && (
                  <button
                    type="button"
                    onClick={() => setShowKeySetup(false)}
                    className="pressable min-h-[44px] w-full rounded-full text-[13.5px] font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Batal
                  </button>
                )}
                <p className="text-center text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Saat kamu bertanya, ringkasan data keuanganmu dikirim ke {provider === 'groq' ? 'Groq' : 'Google Gemini'} untuk dijawab. Nyatet pengeluaran biasa diproses di HP, tanpa dikirim. Key cuma disimpan di HP ini.
                </p>
              </div>
            ) : empty ? (
              <div className="flex min-h-full flex-col justify-center pb-6">
                <div style={{ color: 'var(--text-primary)' }}>
                  <RekaBuddy mood={mood} size={72} levelRef={levelRef} followPointer onTap={() => {}} label="Réka, ketuk buat nyapa" />
                </div>
                <h3 className="mt-4 font-display text-[29px] leading-[1.22]" style={{ fontWeight: 300, letterSpacing: '-0.02em' }}>
                  Hai, aku Réka.
                </h3>
                <p className="mt-2 max-w-[320px] text-[14px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  Partner keuanganmu. Tahan mic lalu bilang <strong>"makan siang 20rb"</strong>, atau tanya
                  apa aja soal uangmu.
                </p>
                <div className="mt-6 border-t" style={{ borderColor: 'var(--line)' }}>
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => void send({ text: s })}
                      className="pressable block min-h-[50px] w-full border-b text-left text-[14px]"
                      style={{ borderColor: 'var(--line)', color: 'var(--text-secondary)' }}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <ul className="space-y-5 pt-3">
                {messages.map((m) => (
                  <li key={m.id}>
                    {m.role === 'user' ? (
                      <div
                        className="font-display text-[22px] leading-[1.25]"
                        style={{ fontWeight: 300, letterSpacing: '-0.015em', color: 'var(--text-primary)' }}
                      >
                        {m.voice && (
                          <span
                            className="mb-1 flex items-center gap-1 text-[11.5px] font-semibold"
                            style={{ color: 'var(--text-muted)', fontFamily: 'var(--font-body)', letterSpacing: 0 }}
                          >
                            <AppIcon name="mic" size={11} /> Suara
                          </span>
                        )}
                        {m.text}
                      </div>
                    ) : (
                      <div className="w-full space-y-4">
                        <div
                          className="text-[15.5px] leading-[1.6]"
                          style={{ color: m.error ? 'var(--over)' : undefined }}
                        >
                          {m.thinking ? (
                            <>
                              <RekaDots mode="thinking" size={9} />
                              <span className="sr-only">Réka sedang menjawab</span>
                              <RekaWaitLine />
                            </>
                          ) : (
                            <ModelText text={m.text} />
                          )}
                          {m.error && m.retry && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void send(m.retry!, m.id)}
                              className="pressable mt-1 flex min-h-[40px] items-center gap-1.5 text-[13.5px] font-bold underline underline-offset-4"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              <AppIcon name="sync" size={13} /> Coba lagi
                            </button>
                          )}
                        </div>

                        {!m.thinking && !m.error && <AiVisuals visuals={m.visuals} />}
                        <DraftCard
                          message={m}
                          onSave={() => chat.saveDrafts(m.id)}
                          onEdit={(i) => editDraft(m.id, i)}
                          onRemove={(i) => chat.removeDraft(m.id, i)}
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Composer */}
          {!needsKey && (
            <div className="px-[22px] pb-3 pt-1">
              {notice && (
                <p className="mb-2 text-[12.5px]" style={{ color: 'var(--warn)' }} role="status">
                  {notice}
                </p>
              )}
              <form
                className="flex items-end gap-2 border-t pt-2"
                style={{ borderColor: 'var(--line)' }}
                onSubmit={(e) => {
                  e.preventDefault();
                  const t = input;
                  setInput('');
                  void send({ text: t });
                }}
              >
                {recording ? (
                  <div key="rec" className="flex min-h-[44px] flex-1 items-center gap-2.5">
                    <span className="shrink-0" style={{ color: 'var(--text-primary)' }}>
                      <RekaBuddy mood="listening" size={34} levelRef={levelRef} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <RekaDots mode="listening" levelRef={levelRef} size={7} />
                      <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                        {latched ? 'Ketuk tombol bulat untuk kirim' : 'Lepas untuk kirim'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={cancelRecording}
                      aria-label="Batal rekam"
                      className="pressable flex h-10 w-10 shrink-0 items-center justify-center rounded-full"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <AppIcon name="close" size={16} />
                    </button>
                  </div>
                ) : (
                  <React.Fragment key="type">
                    <label htmlFor="ai-input" className="sr-only">
                      Pesan untuk Réka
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
                      className="max-h-28 min-h-[44px] flex-1 resize-none bg-transparent py-2.5 text-[15.5px] outline-none"
                      style={{ fieldSizing: 'content', caretColor: 'var(--accent)', outline: 'none' } as React.CSSProperties}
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
                    style={{ backgroundColor: 'var(--ink)', color: 'var(--on-ink)' }}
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
                      backgroundColor: 'var(--ink)',
                      color: 'var(--on-ink)',
                      boxShadow: recording ? '0 0 0 4px var(--bg-canvas), 0 0 0 5px var(--accent)' : 'none',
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
