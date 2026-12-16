import React, { useEffect, useRef, useState } from 'react';
import { ModalPortal } from '../common/ModalPortal';
import { lockPageScroll } from '../common/scrollLock';
import { AppIcon } from '../icons/Icons';
import { RekaBuddy, type RekaMood } from './RekaBuddy';
import { AiVisuals } from './AiVisuals';
import { RekaDots, RekaEdgeGlow, RekaThinking } from './RekaThinking';
import { DraftCard, ModelText, useAiChat, type SendPayload } from './useAiChat';
import type { AiTransactionDraft } from '../../engine/financeAi';
import {
  startVoiceRecording,
  supportsVoiceRecording,
  type VoiceRecording,
} from '../../engine/voiceRecorder';
import { liveSpeechAvailable, startLiveSpeech, type LiveSpeechSession } from '../../engine/speechListener';

type Phase = 'idle' | 'listening' | 'thinking' | 'result' | 'typing' | 'nokey' | 'quiet' | 'micError';

type Capture =
  | { kind: 'live'; session: LiveSpeechSession }
  | { kind: 'rec'; promise: Promise<VoiceRecording> };

interface RekaPanelProps {
  open: boolean;
  onClose: () => void;
  /** Continue in the full chat screen (also where the Gemini key is set up) */
  onOpenChat: () => void;
  onEditDraft: (draft: AiTransactionDraft) => void;
  /** Open with ready-made drafts (payment notifications) instead of listening */
  offer?: RekaOffer | null;
}

export interface RekaOffer {
  intro: string;
  drafts: AiTransactionDraft[];
  /** Payment-notification id behind each draft */
  ids: string[];
}

const ENTER_MS = 300;
/** A chat untouched this long starts over on the next pull */
const FRESH_AFTER_MS = 15 * 60 * 1000;
const SWIPE_TO_ASK = 50;

/** The phone's recognizer failed in a way a retry won't fix: record voice notes instead */
let preferRecorder = false;
/** Quick live-speech restarts before giving up on this pull */
const LIVE_RETRIES = 3;
/** A recognizer that was told to stop but never answers is given up after this */
const STOP_GRACE_MS = 3000;

const MIC_DENIED =
  'Réka belum boleh pakai mikrofon. Izinkan mikrofon untuk RÉKA di pengaturan HP, atau ketik aja.';

/**
 * Pull down, let go, talk: a panel drops from the top with the mic already on.
 * On Android the words appear while speaking (native recognizer) and a pause sends
 * them; elsewhere the voice note itself goes to Gemini. The answer, its cards, or the
 * transactions to save show right here. Swipe down on Réka to ask a follow-up.
 */
export const RekaPanel: React.FC<RekaPanelProps> = ({ open, onClose, onOpenChat, onEditDraft, offer }) => {
  const chat = useAiChat();
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const [phase, setPhase] = useState<Phase>('listening');
  const [resultId, setResultId] = useState<string | null>(null);
  const [micMessage, setMicMessage] = useState('');
  const [liveText, setLiveText] = useState('');
  const [text, setText] = useState('');
  const [celebrate, setCelebrate] = useState(false);

  const levelRef = useRef(0);
  const liveTextRef = useRef('');
  /** Quick restarts after the recognizer said it was busy or failed while starting */
  const liveRetriesRef = useRef(0);
  /** The user already tapped send: an error now must not start a new recording */
  const stopAskedRef = useRef(false);
  const captureRef = useRef<Capture | null>(null);
  const startingRef = useRef(false);
  const openRef = useRef(open);
  openRef.current = open;
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  const panelRef = useRef<HTMLDivElement>(null);
  /** The whole overlay: after an answer the panel is short, so a swipe often lands on the dimmed area */
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const closeTimer = useRef(0);
  const handleDragRef = useRef<{ y: number; id: number } | null>(null);
  const swipeRef = useRef<{ y: number; id: number; dy: number } | null>(null);

  const result = resultId ? chat.messages.find((m) => m.id === resultId) ?? null : null;
  const userTurn = result ? chat.messages[chat.messages.indexOf(result) - 1] : null;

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

  const micError = (message: string) => {
    setMicMessage(message);
    setPhase('micError');
  };

  const ask = async (payload: SendPayload) => {
    setPhase('thinking');
    const res = await chat.send(payload);
    if (!res) {
      // Not a plain expense and no AI key yet: asking needs one
      setPhase(!chat.apiKey ? 'nokey' : payload.audio ? 'quiet' : 'typing');
      return;
    }
    setResultId(res.modelId);
    setPhase('result');
  };

  const cancelCapture = () => {
    const c = captureRef.current;
    captureRef.current = null;
    levelRef.current = 0;
    if (!c) return;
    if (c.kind === 'live') c.session.cancel();
    else c.promise.then((r) => r.cancel()).catch(() => {});
  };

  /** Done talking: send what was said */
  const finishCapture = async () => {
    const c = captureRef.current;
    if (!c) return;
    if (c.kind === 'live') {
      // The words heard so far come back through onFinal; some recognizers never answer
      stopAskedRef.current = true;
      c.session.stop();
      window.setTimeout(() => {
        if (captureRef.current !== c) return;
        captureRef.current = null;
        levelRef.current = 0;
        c.session.cancel();
        const heard = liveTextRef.current.trim();
        if (heard) void ask({ text: heard, spoken: true });
        else setPhase('quiet');
      }, STOP_GRACE_MS);
      return;
    }
    captureRef.current = null;
    levelRef.current = 0;
    let rec: VoiceRecording;
    try {
      rec = await c.promise;
    } catch (err) {
      micError(
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? MIC_DENIED
          : 'Mikrofonnya lagi nggak bisa dipakai. Ketik aja dulu ya.'
      );
      return;
    }
    setPhase('thinking');
    const clip = await rec.stop();
    if (!clip) {
      setPhase('quiet');
      return;
    }
    await ask({ audio: clip });
  };

  const startRecorderFallback = () => {
    // A recorded voice note can only be understood by Gemini: type instead
    if (!chat.geminiKey) {
      setPhase('typing');
      return;
    }
    if (!supportsVoiceRecording()) {
      setPhase('typing');
      return;
    }
    const promise = startVoiceRecording({
      stopOnSilence: true,
      onLevel: (l) => {
        levelRef.current = l;
      },
      onAutoStop: () => void finishCapture(),
      onNoSpeech: () => {
        cancelCapture();
        setPhase('quiet');
      },
    });
    captureRef.current = { kind: 'rec', promise };
    promise.catch((err: unknown) => {
      if (captureRef.current?.kind !== 'rec' || captureRef.current.promise !== promise) return;
      captureRef.current = null;
      micError(
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? MIC_DENIED
          : 'Mikrofonnya lagi nggak bisa dipakai. Ketik aja dulu ya.'
      );
    });
  };

  const startListening = async (isBusyRetry = false) => {
    if (captureRef.current || startingRef.current || chat.busy) return;
    if (!isBusyRetry) liveRetriesRef.current = 0;
    stopAskedRef.current = false;
    setCelebrate(false);
    setLiveText('');
    liveTextRef.current = '';
    setPhase('listening');
    startingRef.current = true;

    if (!preferRecorder && (await liveSpeechAvailable())) {
      try {
        const session = await startLiveSpeech({
          onPartial: (t) => {
            liveTextRef.current = t;
            setLiveText(t);
          },
          onLevel: (l) => {
            levelRef.current = l;
          },
          onFinal: (t) => {
            captureRef.current = null;
            levelRef.current = 0;
            liveRetriesRef.current = 0;
            if (!t) {
              setPhase('quiet');
              return;
            }
            setLiveText(t);
            void ask({ text: t, spoken: true });
          },
          onError: (reason) => {
            captureRef.current = null;
            levelRef.current = 0;
            if (stopAskedRef.current) {
              // Already sent by the user: use what was heard rather than listen again
              const heard = liveTextRef.current.trim();
              if (heard) void ask({ text: heard, spoken: true });
              else setPhase('quiet');
            } else if (reason === 'no_speech') setPhase('quiet');
            else if (reason === 'permission') micError(MIC_DENIED);
            else if (reason === 'network')
              micError('Pengenal suara HP butuh internet. Cek koneksi, atau ketik aja.');
            else if (liveRetriesRef.current < (reason === 'busy' ? LIVE_RETRIES : 1)) {
              // Usually the previous session is still being released (very common right
              // after an answer, when you swipe to ask again): wait a little and try again
              liveRetriesRef.current += 1;
              const wait = 400 * liveRetriesRef.current;
              window.setTimeout(() => {
                if (openRef.current && phaseRef.current === 'listening') void startListening(true);
              }, wait);
            } else {
              liveRetriesRef.current = 0;
              // Missing language pack or a broken service: record the voice note instead,
              // until the panel closes (the next pull tries live words again)
              preferRecorder = true;
              if (openRef.current && phaseRef.current === 'listening') startRecorderFallback();
            }
          },
        });
        startingRef.current = false;
        // Closed or switched to typing while the recognizer was starting
        if (!openRef.current || phaseRef.current !== 'listening') {
          session.cancel();
          return;
        }
        captureRef.current = { kind: 'live', session };
        return;
      } catch (err) {
        startingRef.current = false;
        if (err instanceof Error && err.message === 'permission') {
          micError(MIC_DENIED);
          return;
        }
        // Recognizer unusable on this phone: record the voice note instead
      }
    }
    startingRef.current = false;
    if (!openRef.current) return;
    startRecorderFallback();
  };

  // Every pull starts with the mic on; an old idle chat starts over
  useEffect(() => {
    if (!open) {
      cancelCapture();
      window.clearTimeout(closeTimer.current);
      // A recognizer that failed once gets another chance on the next pull
      preferRecorder = false;
      return;
    }
    chat.resetIfIdle(FRESH_AFTER_MS);
    setResultId(null);
    setText('');
    setLiveText('');
    setCelebrate(false);
    if (offer?.drafts.length) {
      // Opened from payment notifications: show them ready to save, no listening
      shownOfferRef.current = offer;
      setResultId(chat.offerDrafts(offer.intro, offer.drafts, offer.ids));
      setPhase('result');
    } else {
      // Noting spending works without any AI key; only questions need one
      void startListening();
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => () => cancelCapture(), []);

  // A payment notification tapped while the panel is already open
  const shownOfferRef = useRef<RekaOffer | null>(null);
  useEffect(() => {
    if (!open || !offer?.drafts.length || offer === shownOfferRef.current) return;
    shownOfferRef.current = offer;
    cancelCapture();
    setResultId(chat.offerDrafts(offer.intro, offer.drafts, offer.ids));
    setPhase('result');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offer]);

  useEffect(() => {
    if (phase === 'typing') inputRef.current?.focus();
  }, [phase]);

  const tapReka = () => {
    const p = phaseRef.current;
    if (p === 'listening') void finishCapture();
    else if (p === 'thinking') return;
    else void startListening();
  };

  const submitText = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText('');
    await ask({ text: t });
  };

  const handleSave = () => {
    if (!result) return;
    if (chat.saveDrafts(result.id)) {
      setCelebrate(true);
      closeTimer.current = window.setTimeout(onClose, 1300);
    }
  };

  // Swipe down anywhere on the panel: it stretches a little, and letting go listens again
  const setStretch = (px: number, animate: boolean) => {
    const panel = panelRef.current;
    if (!panel) return;
    panel.style.transition = animate ? `transform ${ENTER_MS}ms cubic-bezier(0.22, 1, 0.36, 1)` : 'none';
    panel.style.transform = `translate3d(0, ${px}px, 0)`;
  };
  /** A drag that ended on the dimmed area must not count as the tap that closes the panel */
  const draggedAt = useRef(0);
  const finishSwipe = (dy: number) => {
    if (dy > 6) {
      setStretch(0, true);
      draggedAt.current = Date.now();
    }
    const p = phaseRef.current;
    if (dy > SWIPE_TO_ASK && p !== 'listening' && p !== 'thinking') void startListeningRef.current();
  };
  const startListeningRef = useRef(startListening);
  startListeningRef.current = startListening;

  // Touch events anywhere on screen (panel or the dimmed area below it), so the answer area
  // keeps scrolling normally: a drag that starts inside an area scrolled down is that area
  // scrolling back up, not a new question
  useEffect(() => {
    const panel = rootRef.current;
    if (!mounted || !panel) return;
    let start: { x: number; y: number; dy: number; down: boolean | null } | null = null;
    const scrolledAbove = (target: EventTarget | null) => {
      for (let el = target as HTMLElement | null; el && el !== panel; el = el.parentElement) {
        if (el.scrollTop > 0) return true;
      }
      return false;
    };
    const onStart = (e: TouchEvent) => {
      start = null;
      if (e.touches.length !== 1) return;
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select') || scrolledAbove(t)) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY, dy: 0, down: null };
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      if (start.down === null) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        start.down = dy > 0 && Math.abs(dy) > Math.abs(dx);
        if (!start.down) {
          start = null;
          return;
        }
      }
      start.dy = dy;
      if (dy > 6) setStretch(Math.min(44, dy * 0.35), false);
    };
    const onEnd = () => {
      if (!start) return;
      const dy = start.down ? start.dy : 0;
      start = null;
      finishSwipe(dy);
    };
    const onCancel = () => {
      start = null;
      setStretch(0, true);
    };
    panel.addEventListener('touchstart', onStart, { passive: true });
    panel.addEventListener('touchmove', onMove, { passive: true });
    panel.addEventListener('touchend', onEnd, { passive: true });
    panel.addEventListener('touchcancel', onCancel, { passive: true });
    return () => {
      panel.removeEventListener('touchstart', onStart);
      panel.removeEventListener('touchmove', onMove);
      panel.removeEventListener('touchend', onEnd);
      panel.removeEventListener('touchcancel', onCancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted]);

  // The same with a mouse (browser preview)
  const mouseSwipe = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType !== 'mouse' || (e.target as HTMLElement).closest('button, a, input, textarea')) return;
      swipeRef.current = { y: e.clientY, id: e.pointerId, dy: 0 };
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const s = swipeRef.current;
      if (!s || s.id !== e.pointerId) return;
      s.dy = e.clientY - s.y;
      if (s.dy > 6) setStretch(Math.min(44, s.dy * 0.35), false);
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      const s = swipeRef.current;
      swipeRef.current = null;
      if (s && s.id === e.pointerId) finishSwipe(s.dy);
    },
  };

  if (!mounted) return null;

  const listening = phase === 'listening';
  const mood: RekaMood = celebrate
    ? 'happy'
    : listening
      ? 'listening'
      : phase === 'thinking'
        ? 'thinking'
        : phase === 'quiet' || phase === 'micError' || result?.error
          ? 'sad'
          : 'idle';

  const title = celebrate
    ? 'Sip, udah kucatat!'
    : listening
      ? 'Réka dengerin...'
      : phase === 'thinking'
        ? 'Bentar, Réka mikir...'
        : phase === 'quiet'
          ? 'Kok sepi?'
          : phase === 'micError'
            ? 'Mikrofonnya nggak nyala'
            : phase === 'nokey'
              ? 'Kenalan dulu sama Réka'
              : phase === 'typing'
                ? 'Ketik buat Réka'
                : 'Réka';

  const spoken = phase === 'thinking' ? liveText : phase === 'result' && userTurn ? userTurn.text : '';
  // One quiet line under "Réka": what she is doing, or the words she is working on
  const status = celebrate
    ? title
    : spoken
      ? `"${spoken}"`
      : listening
        ? 'Ngomong aja, aku dengerin.'
        : title === 'Réka'
          ? 'Siap bantu.'
          : title;
  // What Réka says in the body when there is no answer to show
  const message =
    phase === 'quiet'
      ? 'Aku nggak denger apa-apa. Ketuk aku buat ngomong lagi, atau ketik aja.'
      : phase === 'micError'
        ? micMessage
        : phase === 'nokey'
          ? 'Buat nanya-nanya, sambungkan API Key gratis (Groq atau Gemini) dulu. Nyatet pengeluaran tetap bisa tanpa key.'
          : phase === 'typing'
            ? 'Catat pengeluaran atau tanya soal uangmu.'
            : phase === 'idle'
              ? 'Ketuk aku atau tombol mic buat ngomong.'
              : '';

  return (
    <ModalPortal>
      <div ref={rootRef} {...mouseSwipe} className="fixed inset-0 z-[55]" role="dialog" aria-modal="true" aria-labelledby="reka-title">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-black/55"
          style={{ opacity: shown ? 1 : 0, transition: `opacity ${ENTER_MS}ms ease` }}
          onClick={() => {
            if (Date.now() - draggedAt.current > 400) onClose();
          }}
        />
        <div
          className="absolute inset-x-0 top-0 mx-auto w-full max-w-[480px]"
          style={{
            transform: shown ? 'translate3d(0,0,0)' : 'translate3d(0,-105%,0)',
            transition: `transform ${ENTER_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
          }}
        >
          <div
            ref={panelRef}
            className="on-surface relative overflow-hidden rounded-b-[30px]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              paddingTop: 'calc(var(--safe-top) + 18px)',
              boxShadow: '0 30px 60px -24px rgba(0,0,0,0.55)',
            }}
          >
            {/* Réka and what is happening; swipe down here to ask again */}
            <div className="flex items-center gap-3 pl-[18px] pr-3">
              <span className="shrink-0" style={{ color: 'var(--text-primary)' }}>
                <RekaBuddy
                  mood={mood}
                  size={44}
                  levelRef={levelRef}
                  followPointer
                  onTap={tapReka}
                  label={listening ? 'Réka, ketuk untuk kirim' : 'Réka, ketuk untuk ngomong'}
                />
              </span>
              <div className="min-w-0 flex-1" aria-live="polite">
                <h2 id="reka-title" className="font-display text-[16px] font-medium leading-tight">
                  <span className="sr-only">{title === 'Réka' ? '' : `${title} `}</span>
                  Réka
                </h2>
                <p className="mt-0.5 truncate text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                  {status}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup Réka"
                className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
                style={{ color: 'var(--text-secondary)' }}
              >
                <AppIcon name="chevron-up" size={20} />
              </button>
            </div>

            {/* While talking: the words so far, over a wave that moves with the voice */}
            {listening && (
              <div className="mt-5 px-[22px]">
                <p
                  className="min-h-[72px] font-display text-[29px] leading-[1.22]"
                  style={{ fontWeight: 300, letterSpacing: '-0.02em', color: liveText ? 'var(--text-primary)' : 'var(--text-muted)' }}
                  aria-live="polite"
                >
                  {liveText || 'Lagi dengerin'}
                  <span
                    className="ai-caret"
                    aria-hidden="true"
                    style={{ width: 1.5, height: '0.95em', borderRadius: 1, background: 'var(--accent)', verticalAlign: '-0.1em' }}
                  />
                </p>
                <div className="mt-3">
                  <RekaDots mode="listening" levelRef={levelRef} size={12} />
                </div>
                {!liveText && (
                  <ul className="mt-4 border-t" style={{ borderColor: 'var(--line)' }} aria-label="Contoh yang bisa kamu bilang">
                    {['makan siang 20rb sama parkir 5rb', 'rekap pengeluaranku minggu ini', 'sisa uangku cukup sampai gajian?'].map((s) => (
                      <li
                        key={s}
                        className="flex min-h-[48px] items-center border-b text-[14px]"
                        style={{ borderColor: 'var(--line)', color: 'var(--text-secondary)' }}
                      >
                        {s}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {phase === 'thinking' && (
              <div className="mt-5">
                <p
                  className="px-[22px] font-display text-[29px] leading-[1.22]"
                  style={{ fontWeight: 300, letterSpacing: '-0.02em', color: 'var(--text-muted)' }}
                >
                  Bentar, aku lihat catatanmu
                </p>
                <RekaThinking />
              </div>
            )}

            {message && (
              <p className="mt-5 px-[22px] text-[16px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {message}
              </p>
            )}

            {/* Answer, its figures, or the transactions to save */}
            {phase === 'result' && result && !result.thinking && (
              <div className="mt-5 max-h-[52dvh] space-y-4 overflow-y-auto overscroll-contain px-[22px] text-[16px] leading-[1.6]">
                {result.error ? (
                  <p style={{ color: 'var(--over)' }}>{result.text}</p>
                ) : (
                  <ModelText text={result.text} />
                )}
                <AiVisuals visuals={result.visuals} />
                <DraftCard
                  message={result}
                  onSave={handleSave}
                  onEdit={(i) => {
                    const d = chat.takeDraft(result.id, i);
                    if (d) onEditDraft(d);
                  }}
                  onRemove={(i) => chat.removeDraft(result.id, i)}
                />
                {!celebrate && (
                  <p className="pb-1 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                    Mau nanya lagi? Swipe ke bawah atau ketuk Réka.
                  </p>
                )}
              </div>
            )}

            {phase === 'typing' && (
              <form
                onSubmit={submitText}
                className="mx-[22px] mt-3 flex items-center gap-2 border-b focus-within:border-[color:var(--accent)]"
                style={{ borderColor: 'var(--line-2)' }}
              >
                <label htmlFor="reka-input" className="sr-only">
                  Pesan untuk Réka
                </label>
                <input
                  ref={inputRef}
                  id="reka-input"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="makan siang 20rb"
                  autoComplete="off"
                  className="min-h-[52px] flex-1 bg-transparent text-[18px] outline-none"
                  style={{ caretColor: 'var(--accent)', outline: 'none' }}
                />
                <button
                  type="submit"
                  disabled={!text.trim()}
                  aria-label="Kirim ke Réka"
                  className="pressable flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-40"
                  style={{ backgroundColor: 'var(--ink)', color: 'var(--on-ink)' }}
                >
                  <AppIcon name="send" size={16} />
                </button>
              </form>
            )}

            {/* Controls */}
            <div className="mt-4 flex items-center justify-between px-[22px] pb-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  cancelCapture();
                  setPhase(phase === 'typing' ? 'idle' : 'typing');
                }}
                disabled={phase === 'thinking'}
                aria-label={phase === 'typing' ? 'Tutup ketikan' : 'Ketik aja'}
                className="pressable flex h-11 min-w-[76px] items-center justify-center rounded-full border px-4 text-[13.5px] font-semibold disabled:opacity-40"
                style={{ borderColor: 'var(--line-2)' }}
              >
                {phase === 'typing' ? 'Batal' : 'Ketik'}
              </button>

              <button
                  type="button"
                  onClick={listening ? () => void finishCapture() : () => void startListening()}
                  disabled={phase === 'thinking'}
                  aria-label={listening ? 'Selesai ngomong, kirim' : 'Ngomong ke Réka'}
                  className="pressable flex h-16 w-16 items-center justify-center rounded-full disabled:opacity-50"
                  style={{
                    backgroundColor: 'var(--ink)',
                    color: 'var(--on-ink)',
                    boxShadow: listening ? '0 0 0 6px var(--bg-surface), 0 0 0 7px var(--accent)' : 'none',
                    transition: 'box-shadow 300ms ease, transform 110ms ease',
                  }}
                >
                  <AppIcon name={listening ? 'send' : 'mic'} size={22} />
                </button>

              <button
                type="button"
                onClick={() => {
                  cancelCapture();
                  onOpenChat();
                }}
                aria-label={phase === 'nokey' ? 'Sambungkan API Key' : 'Buka chat lengkap'}
                className="pressable flex h-11 min-w-[76px] items-center justify-center rounded-full border px-4 text-[13.5px] font-semibold"
                style={{ borderColor: 'var(--line-2)' }}
              >
                {phase === 'nokey' ? 'Sambungkan' : 'Chat'}
              </button>
            </div>

            <RekaEdgeGlow
              mode={listening ? 'listening' : phase === 'thinking' ? 'thinking' : 'idle'}
              levelRef={levelRef}
            />

            {/* Swipe up here to put the panel away */}
            <div
              className="flex h-6 items-center justify-center"
              style={{ touchAction: 'none' }}
              onPointerDown={(e) => {
                handleDragRef.current = { y: e.clientY, id: e.pointerId };
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerUp={(e) => {
                const d = handleDragRef.current;
                handleDragRef.current = null;
                if (d && d.id === e.pointerId && d.y - e.clientY > 24) onClose();
              }}
              onPointerCancel={() => {
                handleDragRef.current = null;
              }}
              aria-hidden="true"
            >
              <span className="h-1 w-9 rounded-full" style={{ backgroundColor: 'var(--line-2)' }} />
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
