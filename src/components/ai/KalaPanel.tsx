import React, { useEffect, useRef, useState } from 'react';
import { ModalPortal } from '../common/ModalPortal';
import { lockPageScroll } from '../common/scrollLock';
import { AppIcon } from '../icons/Icons';
import { KalaBuddy, type KalaMood } from './KalaBuddy';
import { DraftCard, ModelText, useAiChat } from './useAiChat';
import type { AiTransactionDraft } from '../../engine/financeAi';
import {
  startVoiceRecording,
  supportsVoiceRecording,
  type VoiceRecording,
} from '../../engine/voiceRecorder';

type Phase = 'idle' | 'listening' | 'thinking' | 'result' | 'typing' | 'nokey' | 'quiet' | 'micError';

interface KalaPanelProps {
  open: boolean;
  onClose: () => void;
  /** Continue in the full chat screen (also where the Gemini key is set up) */
  onOpenChat: () => void;
  onEditDraft: (draft: AiTransactionDraft) => void;
}

const ENTER_MS = 300;

/**
 * Pull down, let go, talk: a panel drops from the top with the mic already on.
 * A pause sends the voice note; the answer or the transactions to save show right
 * here, without opening the full chat.
 */
export const KalaPanel: React.FC<KalaPanelProps> = ({ open, onClose, onOpenChat, onEditDraft }) => {
  const chat = useAiChat();
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const [phase, setPhase] = useState<Phase>('listening');
  const [resultId, setResultId] = useState<string | null>(null);
  const [micMessage, setMicMessage] = useState('');
  const [text, setText] = useState('');
  const [celebrate, setCelebrate] = useState(false);

  const levelRef = useRef(0);
  const recRef = useRef<Promise<VoiceRecording> | null>(null);
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  const inputRef = useRef<HTMLInputElement>(null);
  const closeTimer = useRef(0);
  const dragRef = useRef<{ y: number; id: number } | null>(null);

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

  const cancelRecording = () => {
    const p = recRef.current;
    recRef.current = null;
    levelRef.current = 0;
    p?.then((r) => r.cancel()).catch(() => {});
  };

  const finishRecording = async () => {
    const p = recRef.current;
    if (!p) return;
    recRef.current = null;
    levelRef.current = 0;
    let rec: VoiceRecording;
    try {
      rec = await p;
    } catch {
      return;
    }
    setPhase('thinking');
    const clip = await rec.stop();
    if (!clip) {
      setPhase('quiet');
      return;
    }
    const res = await chat.send({ audio: clip });
    if (!res) {
      setPhase('quiet');
      return;
    }
    setResultId(res.modelId);
    setPhase('result');
  };

  const startListening = () => {
    if (recRef.current || chat.busy) return;
    if (!chat.apiKey) {
      setPhase('nokey');
      return;
    }
    if (!supportsVoiceRecording()) {
      setPhase('typing');
      return;
    }
    setCelebrate(false);
    setPhase('listening');
    const p = startVoiceRecording({
      stopOnSilence: true,
      onLevel: (l) => {
        levelRef.current = l;
      },
      onAutoStop: () => void finishRecording(),
      onNoSpeech: () => {
        cancelRecording();
        setPhase('quiet');
      },
    });
    recRef.current = p;
    p.catch((err: unknown) => {
      if (recRef.current !== p) return;
      recRef.current = null;
      const name = err instanceof DOMException ? err.name : '';
      setMicMessage(
        name === 'NotAllowedError'
          ? 'Kala belum boleh pakai mikrofon. Izinkan mikrofon untuk Audit Kehidupan di pengaturan HP, atau ketik aja.'
          : 'Mikrofonnya lagi nggak bisa dipakai. Ketik aja dulu ya.'
      );
      setPhase('micError');
    });
  };

  // Every open starts fresh with the mic on
  useEffect(() => {
    if (!open) {
      cancelRecording();
      window.clearTimeout(closeTimer.current);
      return;
    }
    setResultId(null);
    setText('');
    setCelebrate(false);
    if (!chat.apiKey) setPhase('nokey');
    else startListening();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => () => cancelRecording(), []);

  useEffect(() => {
    if (phase === 'typing') inputRef.current?.focus();
  }, [phase]);

  const tapKala = () => {
    const p = phaseRef.current;
    if (p === 'listening') void finishRecording();
    else if (p !== 'thinking' && p !== 'nokey') startListening();
  };

  const submitText = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText('');
    setPhase('thinking');
    const res = await chat.send({ text: t });
    if (!res) {
      setPhase('typing');
      return;
    }
    setResultId(res.modelId);
    setPhase('result');
  };

  const handleSave = () => {
    if (!result) return;
    if (chat.saveDrafts(result.id)) {
      setCelebrate(true);
      closeTimer.current = window.setTimeout(onClose, 1300);
    }
  };

  if (!mounted) return null;

  const mood: KalaMood = celebrate
    ? 'happy'
    : phase === 'listening'
      ? 'listening'
      : phase === 'thinking'
        ? 'thinking'
        : phase === 'quiet' || phase === 'micError' || result?.error
          ? 'sad'
          : 'idle';

  const title =
    celebrate
      ? 'Sip, udah kucatat!'
      : phase === 'listening'
        ? 'Kala dengerin...'
        : phase === 'thinking'
          ? 'Bentar, Kala mikir...'
          : phase === 'quiet'
            ? 'Kok sepi?'
            : phase === 'micError'
              ? 'Mikrofonnya nggak nyala'
              : phase === 'nokey'
                ? 'Kenalan dulu sama Kala'
                : phase === 'typing'
                  ? 'Ketik buat Kala'
                  : 'Kala';

  const subtitle =
    phase === 'listening'
      ? 'Bilang aja, misalnya "makan siang 20rb" atau "rekap minggu ini". Diam sebentar = terkirim.'
      : phase === 'thinking'
        ? 'Lagi ngecek catatan keuanganmu.'
        : phase === 'quiet'
          ? 'Aku nggak denger apa-apa. Ketuk aku buat ngomong lagi, atau ketik aja.'
          : phase === 'micError'
            ? micMessage
            : phase === 'nokey'
              ? 'Sambungkan Gemini API Key (gratis) dulu biar Kala bisa bantu.'
              : phase === 'result' && userTurn
                ? `"${userTurn.text}"`
                : phase === 'typing'
                  ? 'Catat pengeluaran atau tanya soal uangmu.'
                  : phase === 'idle'
                    ? 'Ketuk aku atau tombol mic buat ngomong.'
                    : '';

  const listening = phase === 'listening';

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[55]" role="dialog" aria-modal="true" aria-labelledby="kala-title">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-black/55"
          style={{ opacity: shown ? 1 : 0, transition: `opacity ${ENTER_MS}ms ease` }}
          onClick={onClose}
        />
        <div
          className="absolute inset-x-0 top-0 mx-auto w-full max-w-[480px] overflow-hidden rounded-b-[28px] border-x border-b"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
            paddingTop: 'calc(var(--safe-top) + 14px)',
            transform: shown ? 'translate3d(0,0,0)' : 'translate3d(0,-105%,0)',
            transition: `transform ${ENTER_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
            boxShadow: '0 24px 50px rgba(0,0,0,0.45)',
          }}
        >
          {/* Kala and what is happening */}
          <div className="flex items-center gap-3 px-4">
            <KalaBuddy
              mood={mood}
              size={68}
              levelRef={levelRef}
              followPointer
              onTap={tapKala}
              label={listening ? 'Kala, ketuk untuk kirim' : 'Kala, ketuk untuk ngomong'}
            />
            <div className="min-w-0 flex-1" aria-live="polite">
              <h2 id="kala-title" className="font-display text-[17px] font-bold leading-tight">
                {title}
              </h2>
              {subtitle && (
                <p className="mt-0.5 line-clamp-3 text-[12.5px]" style={{ color: 'var(--text-secondary)' }}>
                  {subtitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Kala"
              className="pressable flex h-10 w-10 shrink-0 items-center justify-center self-start rounded-full"
              style={{ backgroundColor: 'var(--bg-surface-2)' }}
            >
              <AppIcon name="chevron-up" size={18} />
            </button>
          </div>

          {/* Answer, or the transactions to save */}
          {phase === 'result' && result && !result.thinking && (
            <div className="mt-3 max-h-[46dvh] space-y-3 overflow-y-auto px-4 text-[14.5px] leading-relaxed">
              {result.error ? (
                <div className="rounded-2xl px-3.5 py-2.5" style={{ backgroundColor: 'var(--danger-bg)', color: 'var(--danger-fg)' }}>
                  {result.text}
                </div>
              ) : (
                <ModelText text={result.text} />
              )}
              <DraftCard
                message={result}
                onSave={handleSave}
                onEdit={(i) => {
                  const d = chat.takeDraft(result.id, i);
                  if (d) onEditDraft(d);
                }}
                onRemove={(i) => chat.removeDraft(result.id, i)}
              />
            </div>
          )}

          {phase === 'typing' && (
            <form onSubmit={submitText} className="mx-4 mt-3 flex items-center gap-2 rounded-full border py-1 pl-4 pr-1" style={{ borderColor: 'var(--border-strong)', backgroundColor: 'var(--bg-canvas)' }}>
              <label htmlFor="kala-input" className="sr-only">
                Pesan untuk Kala
              </label>
              <input
                ref={inputRef}
                id="kala-input"
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="makan siang 20rb"
                autoComplete="off"
                className="min-h-[44px] flex-1 bg-transparent text-[15px] outline-none"
              />
              <button
                type="submit"
                disabled={!text.trim()}
                aria-label="Kirim ke Kala"
                className="pressable flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-50"
                style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
              >
                <AppIcon name="send" size={16} />
              </button>
            </form>
          )}

          {/* Controls */}
          <div className="mt-3 flex items-center justify-between px-4 pb-2">
            <button
              type="button"
              onClick={() => {
                cancelRecording();
                setPhase(phase === 'typing' ? 'idle' : 'typing');
              }}
              disabled={phase === 'thinking' || phase === 'nokey'}
              aria-label={phase === 'typing' ? 'Tutup ketikan' : 'Ketik aja'}
              className="pressable flex h-11 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold disabled:opacity-40"
              style={{ backgroundColor: 'var(--bg-surface-2)' }}
            >
              <AppIcon name={phase === 'typing' ? 'close' : 'edit'} size={14} />
              {phase === 'typing' ? 'Batal' : 'Ketik'}
            </button>

            {phase === 'nokey' ? (
              <button
                type="button"
                onClick={onOpenChat}
                className="pressable flex h-12 items-center gap-2 rounded-full px-5 text-sm font-bold"
                style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
              >
                Sambungkan
              </button>
            ) : (
              <button
                type="button"
                onClick={listening ? () => void finishRecording() : startListening}
                disabled={phase === 'thinking'}
                aria-label={listening ? 'Selesai ngomong, kirim' : 'Ngomong ke Kala'}
                className="pressable flex h-14 w-14 items-center justify-center rounded-full disabled:opacity-50"
                style={{
                  backgroundColor: listening ? 'var(--danger-fg)' : 'var(--fab-bg)',
                  color: listening ? '#fff' : 'var(--fab-fg)',
                  boxShadow: listening ? '0 0 0 6px color-mix(in srgb, var(--danger-fg) 22%, transparent)' : undefined,
                }}
              >
                <AppIcon name={listening ? 'send' : 'mic'} size={22} />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                cancelRecording();
                onOpenChat();
              }}
              aria-label="Buka chat lengkap"
              className="pressable flex h-11 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold"
              style={{ backgroundColor: 'var(--bg-surface-2)' }}
            >
              <AppIcon name="layers" size={14} />
              Chat
            </button>
          </div>

          {/* Swipe up here to put the panel away */}
          <div
            className="flex h-6 items-center justify-center"
            style={{ touchAction: 'none' }}
            onPointerDown={(e) => {
              dragRef.current = { y: e.clientY, id: e.pointerId };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerUp={(e) => {
              const d = dragRef.current;
              dragRef.current = null;
              if (d && d.id === e.pointerId && d.y - e.clientY > 24) onClose();
            }}
            onPointerCancel={() => {
              dragRef.current = null;
            }}
            aria-hidden="true"
          >
            <span className="h-[5px] w-10 rounded-full" style={{ backgroundColor: 'var(--border-strong)' }} />
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
