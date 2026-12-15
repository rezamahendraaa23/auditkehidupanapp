// The splash in index.html stays until the app has its data, and long enough (counted from
// page start, so a slow load adds nothing) for the glow and the inhale to finish.
const MIN_VISIBLE_MS = 650;
const FADE_MS = 380;

let dismissed = false;

export function dismissSplash(): void {
  if (dismissed) return;
  dismissed = true;
  const el = document.getElementById('splash');
  if (!el) return;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const wait = reduced ? 0 : Math.max(0, MIN_VISIBLE_MS - performance.now());
  window.setTimeout(() => {
    el.classList.add('is-leaving');
    window.setTimeout(() => el.remove(), FADE_MS);
  }, wait);
}
