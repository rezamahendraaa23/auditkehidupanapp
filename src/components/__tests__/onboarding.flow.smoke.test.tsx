// @vitest-environment jsdom
/**
 * Onboarding asks Pribadi or Keluarga first. Walks each branch far enough to check the
 * steps it shows, and that the Google Sheet step blocks "Lanjut" when making a family.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { App } from '../../App';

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

const wait = (ms: number) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

const click = async (el: HTMLElement) => {
  await act(async () => {
    el.click();
  });
  await wait(20);
};

const button = (name: RegExp) => screen.getAllByRole('button', { name })[0];
const lanjut = () => button(/^Lanjut$/) as HTMLButtonElement;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))));
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
});

async function start() {
  render(<App />);
  await wait(100);
  await click(button(/^Mulai$/));
  expect(screen.getByRole('heading', { name: /untuk siapa/i })).toBeTruthy();
  expect(lanjut().disabled).toBe(true);
}

it('Pribadi goes on to the usual payday step', async () => {
  await start();
  await click(button(/^Pribadi/));
  await click(lanjut());
  expect(screen.getByRole('heading', { name: /Gajian biasanya/i })).toBeTruthy();
});

it('Keluarga with an invite shows the join form', async () => {
  await start();
  await click(button(/^Keluarga/));
  await click(lanjut());
  expect(screen.getByRole('heading', { name: /Sudah punya undangan/i })).toBeTruthy();
  await click(button(/^Sudah/));
  await click(lanjut());
  expect(screen.getByRole('heading', { name: /Gabung keluarga/i })).toBeTruthy();
  expect(screen.getByRole('switch', { name: /gajian sendiri/i })).toBeTruthy();
});

it('Keluarga without an invite requires the Google Sheet', async () => {
  await start();
  await click(button(/^Keluarga/));
  await click(lanjut());
  await click(button(/^Belum/));
  await click(lanjut());
  expect(screen.getByRole('heading', { name: /Gajian biasanya/i })).toBeTruthy();
  await click(button(/^Lewati$/));
  expect(screen.getByRole('heading', { name: /Sambungkan Google Sheet/i })).toBeTruthy();
  expect(lanjut().disabled).toBe(true);
  expect(screen.queryByRole('button', { name: /^Lewati$/ })).toBeNull();
});
