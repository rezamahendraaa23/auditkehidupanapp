// The splash in index.html stays until the app has its data, and for at least the length of
// its intro animation so the logo never flashes for a single frame.
const MIN_VISIBLE_MS = 700;
const FADE_MS = 280;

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
