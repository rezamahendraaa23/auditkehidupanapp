import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { PaymentNotice } from './paymentNotification';

/**
 * The Android side of "read payment notifications": access status, the local queue of
 * notices waiting to be recorded, and live events. Android only; elsewhere everything
 * reports "not available" and empty.
 */

interface PaymentNotificationsNative {
  getStatus(): Promise<{ listenerEnabled: boolean; postEnabled: boolean }>;
  openListenerSettings(): Promise<void>;
  openAppDetails(): Promise<void>;
  requestPostPermission(): Promise<{ postEnabled: boolean }>;
  getPending(): Promise<{ items: PaymentNotice[]; launchId: string | null }>;
  remove(options: { ids: string[] }): Promise<void>;
  addListener(event: 'suggestion', cb: (n: PaymentNotice) => void): Promise<PluginListenerHandle>;
  addListener(event: 'suggestionRemoved' | 'suggestionTapped', cb: (d: { id: string }) => void): Promise<PluginListenerHandle>;
}

const Native = registerPlugin<PaymentNotificationsNative>('PaymentNotifications');

export const paymentNotificationsSupported = () =>
  Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

export async function getPaymentAccess(): Promise<{ listenerEnabled: boolean; postEnabled: boolean }> {
  if (!paymentNotificationsSupported()) return { listenerEnabled: false, postEnabled: false };
  try {
    return await Native.getStatus();
  } catch {
    return { listenerEnabled: false, postEnabled: false };
  }
}

export async function openPaymentAccessSettings() {
  if (paymentNotificationsSupported()) await Native.openListenerSettings().catch(() => {});
}

/** RÉKA's App info screen, where "Izinkan setelan terbatas" lives on Android 13+ */
export async function openAppDetailsSettings() {
  if (paymentNotificationsSupported()) await Native.openAppDetails().catch(() => {});
}

/** Android 13+ blocks notification access for apps installed outside the Play Store */
export const needsRestrictedSettingsHelp = () => {
  if (!paymentNotificationsSupported()) return false;
  const m = navigator.userAgent.match(/Android (\d+)/);
  return !m || Number(m[1]) >= 13;
};

export async function requestSuggestionNotifications(): Promise<boolean> {
  if (!paymentNotificationsSupported()) return false;
  try {
    return (await Native.requestPostPermission()).postEnabled;
  } catch {
    return false;
  }
}

export async function getPendingPayments(): Promise<{ items: PaymentNotice[]; launchId: string | null }> {
  if (!paymentNotificationsSupported()) return { items: [], launchId: null };
  try {
    const res = await Native.getPending();
    return { items: Array.isArray(res.items) ? res.items : [], launchId: res.launchId ?? null };
  } catch {
    return { items: [], launchId: null };
  }
}

/** Fired inside the app when notices leave the queue, so every list of them updates at once */
export const PAYMENTS_REMOVED_EVENT = 'reka-payments-removed';

export async function removePendingPayments(ids: string[]) {
  if (!ids.length) return;
  // The native removal sends no event back: tell the app's own lists right away
  window.dispatchEvent(new CustomEvent<string[]>(PAYMENTS_REMOVED_EVENT, { detail: ids }));
  if (paymentNotificationsSupported()) await Native.remove({ ids }).catch(() => {});
}

export async function listenPayments(handlers: {
  onNew: (n: PaymentNotice) => void;
  onRemoved: (id: string) => void;
  onTapped: (id: string) => void;
}): Promise<() => void> {
  if (!paymentNotificationsSupported()) return () => {};
  const hs = await Promise.all([
    Native.addListener('suggestion', handlers.onNew),
    Native.addListener('suggestionRemoved', (d) => handlers.onRemoved(d.id)),
    Native.addListener('suggestionTapped', (d) => handlers.onTapped(d.id)),
  ]);
  return () => hs.forEach((h) => void h.remove());
}
