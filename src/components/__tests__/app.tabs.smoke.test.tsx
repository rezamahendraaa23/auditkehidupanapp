// @vitest-environment jsdom
/**
 * Boots the whole app with sample data and visits every tab twice. Tabs are kept alive
 * inside <Activity> since v1.2.0, so this checks that hiding and re-showing a screen
 * (effects torn down and re-run, amounts replaying their count-up) does not crash.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { App } from '../../App';
import { buildOptInSampleData, createEmptyDatabaseState } from '../../data/defaults';

if (!window.matchMedia) {
  window.matchMedia = ((q: string) => ({
    matches: false,
    media: q,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}
window.scrollTo = (() => {}) as typeof window.scrollTo;
if (!('IntersectionObserver' in window)) {
  (window as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    observe() {}
    disconnect() {}
    unobserve() {}
  };
}

const wait = (ms: number) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

beforeEach(() => {
  // No IndexedDB in jsdom: the store falls back to this localStorage key
  const base = createEmptyDatabaseState();
  const sample = buildOptInSampleData('2026-12-13');
  localStorage.setItem(
    'audit_kehidupan_state_v1',
    JSON.stringify({
      ...base,
      ...sample,
      settings: { ...base.settings, onboardingCompleted: true },
    })
  );
  // Update check hits the network; keep the test offline
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

it('visits every tab twice without crashing', async () => {
  const errors: unknown[] = [];
  const spy = vi.spyOn(console, 'error').mockImplementation((...args) => errors.push(args));

  render(<App />);
  await wait(100);

  for (const round of [1, 2]) {
    for (const label of ['Anggaran', 'Kalender', 'Riwayat', 'Ringkasan']) {
      const tab = screen.getAllByRole('button', { name: new RegExp(`^${label}`, 'i') })[0];
      await act(async () => {
        tab.click();
      });
      await wait(30);
      expect(document.querySelector('main')?.textContent?.length, `${label} round ${round}`).toBeGreaterThan(0);
    }
  }

  spy.mockRestore();
  const fatal = errors.filter((e) => String(e).match(/hook|Rendered (more|fewer)|Uncaught|is not a function/i));
  expect(fatal).toEqual([]);
}, 30000);
