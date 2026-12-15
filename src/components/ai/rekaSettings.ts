import { useEffect, useSyncExternalStore } from 'react';
import { startWakeWord } from '../../engine/speechListener';

/**
 * Device-only Réka preferences. "Halo Réka" is off until the user turns it on: it keeps
 * the microphone listening while the app is open.
 */
const WAKE_KEY = 'reka_wake_enabled_v1';
const EVENT = 'reka-settings-changed';

export function getWakeEnabled(): boolean {
  try {
    return localStorage.getItem(WAKE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setWakeEnabled(on: boolean) {
  try {
    if (on) localStorage.setItem(WAKE_KEY, '1');
    else localStorage.removeItem(WAKE_KEY);
  } catch {
    // Storage unavailable: the setting just won't stick
  }
  window.dispatchEvent(new Event(EVENT));
}

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};

export function useWakeEnabled(): boolean {
  return useSyncExternalStore(subscribe, getWakeEnabled, () => false);
}

/**
 * Listens for "Halo Réka" while `active` (setting on, app idle on a main tab). Hearing
 * it stops the loop; it starts again the next time `active` turns true.
 */
// Native wake state is global, so starts and stops are queued: a late stop from an old
// effect can never land after a newer start
let wakeQueue: Promise<void> = Promise.resolve();

export function useWakeWord(active: boolean, onWake: () => void, onError: (reason: string) => void) {
  useEffect(() => {
    if (!active) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    // A failed start must not jam the queue for every later start
    wakeQueue = wakeQueue
      .then(async () => {
        if (cancelled) return;
        stop = await startWakeWord({ onWake, onError });
      })
      .catch(() => onError('other'));
    return () => {
      cancelled = true;
      wakeQueue = wakeQueue
        .then(() => {
          stop?.();
          stop = null;
        })
        .catch(() => {});
    };
    // Handlers are read when listening starts; restarting on every render would reset the mic
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}
