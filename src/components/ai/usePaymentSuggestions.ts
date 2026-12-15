import { useCallback, useEffect, useMemo, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import type { Category } from '../../types/finance';
import { toLocalDateIso, formatRupiah } from '../../engine/date';
import { parsePaymentNotice, type PaymentNotice, type PaymentSuggestion } from '../../engine/paymentNotification';
import {
  getPendingPayments,
  listenPayments,
  paymentNotificationsSupported,
  removePendingPayments,
} from '../../engine/paymentBridge';
import type { RekaOffer } from './RekaPanel';

/**
 * Payment notifications waiting to be recorded: read when the app starts or comes back,
 * kept live while it is open, and turned into drafts Réka can offer. A notice the
 * detailed reader rejects (a promo that slipped through) is dropped from the queue.
 */
export function usePaymentSuggestions(categories: Category[], defaultExpenseCategoryId: string) {
  const [notices, setNotices] = useState<PaymentNotice[]>([]);
  const [launchId, setLaunchId] = useState<string | null>(null);
  /** The queue has been read at least once since the last tap */
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    const res = await getPendingPayments();
    setNotices(res.items);
    if (res.launchId) setLaunchId(res.launchId);
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!paymentNotificationsSupported()) return;
    let active = true;
    let unlisten: (() => void) | null = null;
    void refresh();
    void listenPayments({
      onNew: (n) => setNotices((prev) => (prev.some((p) => p.id === n.id) ? prev : [...prev, n])),
      onRemoved: (id) => setNotices((prev) => prev.filter((p) => p.id !== id)),
      onTapped: (id) => {
        setLaunchId(id);
        setLoaded(false);
        void refresh();
      },
    }).then((u) => {
      if (active) unlisten = u;
      else u();
    });
    const resume = CapApp.addListener('resume', () => void refresh());
    return () => {
      active = false;
      unlisten?.();
      resume.then((h) => h.remove()).catch(() => {});
    };
  }, [refresh]);

  const suggestions = useMemo(() => {
    const out: PaymentSuggestion[] = [];
    for (const n of notices) {
      const s = parsePaymentNotice(n, categories, defaultExpenseCategoryId, (ms) => toLocalDateIso(new Date(ms)));
      if (s) out.push(s);
    }
    return out;
  }, [notices, categories, defaultExpenseCategoryId]);

  // Notices that turned out not to be payments are cleared from the phone's queue
  useEffect(() => {
    const kept = new Set(suggestions.map((s) => s.noticeId));
    const rejected = notices.filter((n) => !kept.has(n.id)).map((n) => n.id);
    if (rejected.length) {
      void removePendingPayments(rejected);
      setNotices((prev) => prev.filter((n) => kept.has(n.id)));
    }
  }, [notices, suggestions]);

  /** Drafts for Réka, the tapped one first */
  const offerFor = useCallback(
    (firstId?: string | null): RekaOffer | null => {
      if (!suggestions.length) return null;
      const ordered = firstId
        ? [...suggestions].sort((a, b) => Number(b.noticeId === firstId) - Number(a.noticeId === firstId))
        : suggestions;
      const one = ordered[0];
      const intro =
        ordered.length === 1
          ? `Ada ${one.type === 'income' ? 'uang masuk' : 'pembayaran'} **${formatRupiah(one.amount)}** lewat ${one.app}${one.method ? ' (QRIS)' : ''}. Mau aku catat?`
          : `Ada **${ordered.length} transaksi** dari notifikasi yang belum dicatat. Cek sebentar, terus simpan ya.`;
      return {
        intro,
        drafts: ordered.map((s) => ({
          type: s.type,
          amount: s.amount,
          categoryId: s.categoryId,
          goalId: null,
          note: s.note,
          date: s.date,
        })),
        ids: ordered.map((s) => s.noticeId),
      };
    },
    [suggestions]
  );

  return { suggestions, launchId, loaded, clearLaunch: () => setLaunchId(null), offerFor };
}
