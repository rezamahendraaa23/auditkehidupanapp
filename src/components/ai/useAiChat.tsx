import React, { useMemo, useSyncExternalStore } from 'react';
import { useAppStore } from '../../store/useAppStore';
import {
  askFinanceAi,
  buildFinanceContext,
  normalizeAiTransactions,
  type AiChatTurn,
  type AiTransactionDraft,
  type AiVisuals,
} from '../../engine/financeAi';
import { readLocalGeminiApiKey, sanitizeGeminiApiKey } from '../../engine/receiptScanner';
import { readGroqApiKey } from '../../engine/groqAi';
import { parseQuickExpenses, quickExpenseReply } from '../../engine/quickExpense';
import { removePendingPayments } from '../../engine/paymentBridge';
import type { VoiceClip } from '../../engine/voiceRecorder';
import { formatRupiah, formatShortDateId } from '../../engine/date';
import { AppIcon } from '../icons/Icons';
import { buildFamilyAiContext } from '../family/familyAiContext';

/**
 * One Tanya AI conversation shared by the quick drop-down panel and the full chat
 * screen, so "Buka chat" continues what was just said in the panel. Lives for the
 * app session (module state), not in storage.
 */

export type DraftState = 'pending' | 'saved' | 'dismissed';

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  voice?: boolean;
  thinking?: boolean;
  error?: boolean;
  drafts?: AiTransactionDraft[];
  draftState?: DraftState;
  visuals?: AiVisuals;
  retry?: SendPayload;
  /** Payment-notification ids behind each draft, same order as drafts */
  sourceIds?: string[];
}

export interface SendPayload {
  text?: string;
  audio?: VoiceClip;
  /** The text came from live speech recognition, so show it as said */
  spoken?: boolean;
}

interface ChatSnapshot {
  messages: ChatMessage[];
  busy: boolean;
}

let snapshot: ChatSnapshot = { messages: [], busy: false };
let controller: AbortController | null = null;
let lastActivityAt = 0;
const listeners = new Set<() => void>();

function setSnapshot(patch: Partial<ChatSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  listeners.forEach((l) => l());
}
function updateMessages(fn: (prev: ChatMessage[]) => ChatMessage[]) {
  setSnapshot({ messages: fn(snapshot.messages) });
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getSnapshot = () => snapshot;

let idSeq = 0;
const newId = () => `ai_${Date.now().toString(36)}_${(idSeq++).toString(36)}`;

export interface SendResult {
  ok: boolean;
  modelId: string;
}

export function useAiChat() {
  const store = useAppStore();
  const { state, todayIso, saveTransaction, showToast } = store;
  const { messages, busy } = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const geminiKey = useMemo(
    () => sanitizeGeminiApiKey(state.settings.geminiApiKey) || readLocalGeminiApiKey(),
    [state.settings.geminiApiKey]
  );
  // Device-only and cheap to read, so it is read fresh on every render
  const groqKey = readGroqApiKey();
  /** Truthy when Réka has any brain to ask */
  const apiKey = groqKey || geminiKey;
  const catById = useMemo(() => new Map(state.categories.map((c) => [c.id, c])), [state.categories]);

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
          return { role: 'model' as const, text: `${m.text}\n[Draf transaksi: ${list}, ${status}]` };
        }
        return { role: m.role, text: m.text };
      });

  /** Asks Gemini. `replaceId` re-asks a failed answer in place. */
  const send = async (
    payload: SendPayload,
    replaceId?: string
  ): Promise<SendResult | null> => {
    const text = payload.text?.trim();
    if (snapshot.busy || (!text && !payload.audio)) return null;

    // Spending is read by the AI (smarter categories, Réka's voice). The on-phone reader
    // is the fallback: no key yet, offline, or the AI failing.
    const quick =
      text && !payload.audio && !replaceId
        ? parseQuickExpenses(
            text,
            state.categories.filter((c) => !c.deletedAt),
            state.savingsGoals.filter((g) => !g.deletedAt),
            state.settings.defaultExpenseCategoryId,
            todayIso
          )
        : null;
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const noteQuickly = (prior: ChatMessage[], intro: string): SendResult => {
      const modelId = newId();
      lastActivityAt = Date.now();
      setSnapshot({
        busy: false,
        messages: [
          ...prior,
          { id: newId(), role: 'user', text: text ?? '', voice: payload.spoken },
          { id: modelId, role: 'model', text: intro, drafts: quick ?? [], draftState: 'pending' },
        ],
      });
      return { ok: true, modelId };
    };
    if (quick?.length && (!apiKey || offline)) return noteQuickly(snapshot.messages, quickExpenseReply(quick));
    if (!apiKey) return null;

    const userId = newId();
    const modelId = newId();
    // A retry drops the failed answer and the question right before it, then asks again
    const failedAt = replaceId ? snapshot.messages.findIndex((m) => m.id === replaceId) : -1;
    const prior =
      failedAt >= 0
        ? snapshot.messages.filter((_, i) => i !== failedAt && i !== failedAt - 1)
        : snapshot.messages;
    const userMsg: ChatMessage = payload.audio
      ? { id: userId, role: 'user', text: 'Pesan suara', voice: true }
      : { id: userId, role: 'user', text: text ?? '', voice: payload.spoken };
    setSnapshot({
      busy: true,
      messages: [...prior, userMsg, { id: modelId, role: 'model', text: '', thinking: true }],
    });

    lastActivityAt = Date.now();
    const ctl = new AbortController();
    controller = ctl;
    let res: Awaited<ReturnType<typeof askFinanceAi>>;
    try {
      res = await askFinanceAi({
        geminiKey,
        groqKey,
        context:
          buildFinanceContext({
            state,
            todayIso,
            periods: store.periods,
            selectedSummary: store.selectedSummary,
            activeBills: store.activeBills,
            goalsProgress: store.goalsProgress,
            question: text,
          }) +
          (store.workspaceMode === 'family' && store.familyLink
            ? buildFamilyAiContext({
                familyName: store.familyLink.familyName,
                members: store.familyMembers,
                me: store.familyMe,
                view: store.familyView,
                todayIso,
                transactions: state.transactions,
                selectedSummary: store.selectedSummary,
                memberSummaries: store.familyMemberSummaries,
              })
            : ''),
        defaultExpenseCategoryId: state.settings.defaultExpenseCategoryId,
        history: historyFor(prior),
        text,
        audio: payload.audio ? { base64: payload.audio.base64, mimeType: payload.audio.mimeType } : undefined,
        signal: ctl.signal,
      });
    } catch {
      // Never leave the chat stuck "thinking"
      res = { ok: false, transcript: '', reply: '', rawTransactions: [], error: 'Réka lagi kesandung. Coba lagi ya.' };
    }
    if (ctl.signal.aborted) return null;
    controller = null;
    lastActivityAt = Date.now();

    if (!res.ok && quick?.length) {
      // The AI could not answer, but the sentence is plain spending: note it anyway.
      // Built from the live chat so anything saved meanwhile keeps its state.
      return noteQuickly(
        snapshot.messages.filter((m) => m.id !== userId && m.id !== modelId),
        `${quickExpenseReply(quick)} (Aku catat cepat dulu, Réka lagi susah dihubungi.)`
      );
    }
    if (!res.ok) {
      setSnapshot({ busy: false });
      updateMessages((prev) =>
        prev.map((m) =>
          m.id === modelId ? { ...m, thinking: false, error: true, text: res.error ?? 'Gagal.', retry: payload } : m
        )
      );
      return { ok: false, modelId };
    }

    const drafts = normalizeAiTransactions(res.rawTransactions, state, todayIso);
    setSnapshot({ busy: false });
    updateMessages((prev) =>
      prev.map((m) => {
        if (m.id === userId && m.voice) return { ...m, text: res.transcript || 'Pesan suara' };
        if (m.id === modelId) {
          return {
            ...m,
            thinking: false,
            text: res.reply || (drafts.length ? 'Ini yang aku tangkap:' : 'Hmm, aku belum paham. Coba ulangi ya.'),
            drafts: drafts.length ? drafts : undefined,
            draftState: drafts.length ? 'pending' : undefined,
            visuals: drafts.length ? undefined : res.visuals,
          };
        }
        return m;
      })
    );
    return { ok: true, modelId };
  };

  const saveDrafts = (msgId: string): boolean => {
    const msg = snapshot.messages.find((m) => m.id === msgId);
    if (!msg?.drafts?.length || msg.draftState !== 'pending') return false;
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
    updateMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, draftState: 'saved' } : m)));
    // Recorded: the payment notifications behind them are done
    if (msg.sourceIds?.length) void removePendingPayments(msg.sourceIds);
    showToast(msg.drafts.length === 1 ? 'Transaksi tersimpan' : `${msg.drafts.length} transaksi tersimpan`, 'success');
    return true;
  };

  /** Drops one draft; returns the payment-notification id behind it, if any */
  const removeDraft = (msgId: string, index: number): string | null => {
    const source = snapshot.messages.find((m) => m.id === msgId)?.sourceIds?.[index] ?? null;
    updateMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId || !m.drafts) return m;
        const drafts = m.drafts.filter((_, i) => i !== index);
        const sourceIds = m.sourceIds?.filter((_, i) => i !== index);
        return drafts.length
          ? { ...m, drafts, sourceIds }
          : { ...m, drafts: undefined, sourceIds: undefined, draftState: 'dismissed' };
      })
    );
    if (source) void removePendingPayments([source]);
    return source;
  };

  /** Takes a draft out to edit it in Quick Add */
  const takeDraft = (msgId: string, index: number): AiTransactionDraft | null => {
    const draft = snapshot.messages.find((m) => m.id === msgId)?.drafts?.[index] ?? null;
    if (draft) removeDraft(msgId, index);
    return draft;
  };

  /** Shows ready-made drafts (from payment notifications) as Réka's message */
  const offerDrafts = (intro: string, drafts: AiTransactionDraft[], sourceIds: string[]): string => {
    const modelId = newId();
    lastActivityAt = Date.now();
    setSnapshot({
      messages: [
        ...snapshot.messages,
        { id: modelId, role: 'model', text: intro, drafts, draftState: 'pending', sourceIds },
      ],
    });
    return modelId;
  };

  const newChat = () => {
    controller?.abort();
    controller = null;
    setSnapshot({ messages: [], busy: false });
  };

  /** A chat left alone this long starts over, so old context does not leak in */
  const resetIfIdle = (ms: number) => {
    if (snapshot.messages.length && !snapshot.busy && Date.now() - lastActivityAt > ms) newChat();
  };

  return { messages, busy, apiKey, geminiKey, groqKey, send, saveDrafts, removeDraft, takeDraft, offerDrafts, newChat, resetIfIdle };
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
export function ModelText({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flush = () => {
    if (!list) return;
    const Tag = list.ordered ? 'ol' : 'ul';
    blocks.push(
      <Tag key={`l${blocks.length}`} className={`space-y-1 pl-5 ${list.ordered ? 'list-decimal' : 'list-disc'}`}>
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
    if (line) blocks.push(<p key={`p${blocks.length}`}>{renderInline(line.replace(/^#+\s*/, ''))}</p>);
  }
  flush();
  return <div className="space-y-2">{blocks}</div>;
}

interface DraftCardProps {
  message: ChatMessage;
  onSave: () => void;
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
}

/** The transactions the AI heard, ready to save with one tap */
export function DraftCard({ message: m, onSave, onEdit, onRemove }: DraftCardProps) {
  const { state, todayIso } = useAppStore();
  if (!m.drafts?.length) return null;
  const catById = new Map(state.categories.map((c) => [c.id, c]));
  const goalById = new Map(state.savingsGoals.map((g) => [g.id, g]));
  return (
    <div>
      <ul className="border-t" style={{ borderColor: 'var(--line)' }}>
        {m.drafts.map((d, i) => {
          const cat = catById.get(d.categoryId);
          const label =
            d.type === 'saving' ? (d.goalId && goalById.get(d.goalId)?.name) || 'Tabungan' : cat?.name ?? 'Lainnya';
          const dot = d.type === 'saving' ? 'var(--accent)' : cat?.color ?? 'var(--text-muted)';
          return (
            <li
              key={i}
              className="flex min-h-[62px] items-center gap-3 border-b py-2.5"
              style={{ borderColor: 'var(--line)' }}
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: `color-mix(in srgb, ${dot} 75%, var(--text-muted))` }}
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[14.5px] font-semibold">{d.note}</div>
                <div className="truncate text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  {label}, {d.date === todayIso ? 'hari ini' : formatShortDateId(d.date)}
                </div>
              </div>
              <span
                className="num-tabular shrink-0 font-display text-[16px]"
                style={{ fontWeight: 400, color: d.type === 'income' ? 'var(--ok)' : 'var(--text-primary)' }}
              >
                {d.type === 'income' ? '+' : d.type === 'expense' ? '-' : ''}
                {formatRupiah(d.amount)}
              </span>
              {m.draftState === 'pending' && (
                <div className="-mr-2 flex shrink-0">
                  <button
                    type="button"
                    onClick={() => onEdit(i)}
                    aria-label={`Ubah ${d.note}`}
                    className="pressable flex h-10 w-9 items-center justify-center rounded-full"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <AppIcon name="edit" size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(i)}
                    aria-label={`Hapus ${d.note}`}
                    className="pressable flex h-10 w-9 items-center justify-center rounded-full"
                    style={{ color: 'var(--text-muted)' }}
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
          onClick={onSave}
          className="pressable mt-4 flex min-h-[52px] w-full items-center justify-center rounded-full text-[14px] font-bold"
          style={{ backgroundColor: 'var(--ink)', color: 'var(--on-ink)' }}
        >
          Simpan{m.drafts.length > 1 ? ` ${m.drafts.length} transaksi` : ''}
        </button>
      ) : (
        <div
          className="mt-3 flex min-h-[40px] items-center justify-center gap-1.5 text-[13px] font-semibold"
          style={{ color: 'var(--ok)' }}
        >
          <AppIcon name="check" size={14} /> Tersimpan
        </div>
      )}
    </div>
  );
}
