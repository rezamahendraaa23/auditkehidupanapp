import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

// Crisp native tactile feedback on every keypad digit, preset, and key button tap.
// Uses Capacitor Haptics on Android APK and Web Vibration API fallback on Android browsers.
export function triggerKeyHaptic(): void {
  if (Capacitor.isNativePlatform()) {
    Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
    return;
  }
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(10);
    } catch {
      // Ignore if vibration blocked prior to user gesture
    }
  }
}

export function triggerActionHaptic(): void {
  if (Capacitor.isNativePlatform()) {
    Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
    return;
  }
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(16);
    } catch {
      // Ignore
    }
  }
}
