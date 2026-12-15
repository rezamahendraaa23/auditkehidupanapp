import { Capacitor, registerPlugin } from '@capacitor/core';

// The Android splash (MainActivity) stays up until this is called, then plays its exit
// animation over the app that is already drawn underneath.
const AppSplash = registerPlugin<{ ready(): Promise<void> }>('AppSplash');

let reported = false;

export function dismissSplash(): void {
  if (reported || !Capacitor.isNativePlatform()) return;
  reported = true;
  // Two frames: the first real screen has been painted, not only committed
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      AppSplash.ready().catch(() => {
        // Native side also gives up waiting on its own after a few seconds
      });
    });
  });
}
