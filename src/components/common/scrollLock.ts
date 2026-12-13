/**
 * Freezes the page behind a popup. Without this, swiping inside a sheet whose content
 * does not scroll (or has reached its end) scrolled the screen underneath instead.
 * Counted, so two popups open at once (sheet + confirm dialog) unlock only when both close.
 */
let locks = 0;
let savedScrollY = 0;

export function lockPageScroll(): () => void {
  if (typeof document === 'undefined') return () => {};
  if (locks === 0) {
    savedScrollY = window.scrollY;
    const body = document.body;
    // position: fixed is the only lock Android WebView respects for touch scrolling;
    // the offset keeps the page visually where it was
    body.style.position = 'fixed';
    body.style.top = `-${savedScrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.overflow = 'hidden';
  }
  locks += 1;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    locks = Math.max(0, locks - 1);
    if (locks === 0) {
      const body = document.body;
      body.style.position = '';
      body.style.top = '';
      body.style.left = '';
      body.style.right = '';
      body.style.overflow = '';
      window.scrollTo(0, savedScrollY);
    }
  };
}
