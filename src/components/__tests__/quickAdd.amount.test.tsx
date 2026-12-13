// @vitest-environment jsdom
/**
 * The Quick Add amount is typed on the phone's own number keyboard and regrouped with
 * thousands dots on every keystroke. These tests type into the real field, keystroke by
 * keystroke, to prove the dots never block input or backspace.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { AppProvider } from '../../store/useAppStore';
import { QuickAddSheet } from '../modals/QuickAddSheet';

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

afterEach(() => cleanup());

async function openSheet() {
  render(
    <AppProvider>
      <QuickAddSheet open onClose={() => {}} />
    </AppProvider>
  );
  await act(async () => {
    await new Promise((r) => setTimeout(r, 400));
  });
  const input = document.getElementById('quick-amount-input') as HTMLInputElement;
  expect(input).not.toBeNull();
  return input;
}

// What a keyboard does: put the new text in the field with the caret after the change
function key(input: HTMLInputElement, nextValue: string, caret = nextValue.length) {
  input.focus();
  fireEvent.change(input, { target: { value: nextValue, selectionStart: caret, selectionEnd: caret } });
}

function typeAtEnd(input: HTMLInputElement, digit: string) {
  key(input, input.value + digit);
}

function backspaceAtEnd(input: HTMLInputElement) {
  key(input, input.value.slice(0, -1));
}

describe('Quick Add amount field', () => {
  it('opens the phone number keyboard, not the custom numpad', async () => {
    const input = await openSheet();
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(document.querySelector('[aria-label="Angka 1"]')).toBeNull();
  });

  it('types 1500000 into 1.500.000 one keystroke at a time', async () => {
    const input = await openSheet();
    const seen: string[] = [];
    for (const d of '1500000') {
      typeAtEnd(input, d);
      seen.push(input.value);
    }
    expect(seen).toEqual(['1', '15', '150', '1.500', '15.000', '150.000', '1.500.000']);
  });

  it('backspaces all the way back to empty through the dots', async () => {
    const input = await openSheet();
    for (const d of '25000') typeAtEnd(input, d);
    expect(input.value).toBe('25.000');
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      backspaceAtEnd(input);
      seen.push(input.value);
    }
    expect(seen).toEqual(['2.500', '250', '25', '2', '']);
  });

  it('backspace right behind a dot still deletes a digit', async () => {
    const input = await openSheet();
    for (const d of '25000') typeAtEnd(input, d);
    // caret after "25." -> keyboard removes the "."
    key(input, '25000', 2);
    expect(input.value).toBe('2.000');
  });

  it('preset chips add onto what was typed', async () => {
    const input = await openSheet();
    for (const d of '5000') typeAtEnd(input, d);
    const chip = Array.from(document.querySelectorAll('button')).find((b) => b.textContent === '+10rb');
    expect(chip).toBeDefined();
    fireEvent.click(chip!);
    expect(input.value).toBe('15.000');
  });
});
