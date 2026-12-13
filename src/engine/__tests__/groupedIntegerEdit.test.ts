import { describe, expect, it } from 'vitest';
import { editGroupedInteger } from '../numberInput';

// Replays keystrokes the way the browser reports them: the field text after the edit and the caret
function type(prevDigits: string, prevDisplay: string, caret: number, insert: string) {
  const next = prevDisplay.slice(0, caret) + insert + prevDisplay.slice(caret);
  return editGroupedInteger(prevDigits, next, caret + insert.length);
}
function backspace(prevDigits: string, prevDisplay: string, caret: number) {
  const next = prevDisplay.slice(0, caret - 1) + prevDisplay.slice(caret);
  return editGroupedInteger(prevDigits, next, caret - 1);
}

describe('editGroupedInteger', () => {
  it('groups thousands while typing 25000 digit by digit', () => {
    let digits = '';
    let display = '';
    for (const d of '25000') {
      const r = type(digits, display, display.length, d);
      digits = r.digits;
      display = r.display;
      expect(r.caret).toBe(display.length);
    }
    expect(digits).toBe('25000');
    expect(display).toBe('25.000');
  });

  it('reaches millions with correct dots', () => {
    let digits = '';
    let display = '';
    for (const d of '1500000') {
      const r = type(digits, display, display.length, d);
      digits = r.digits;
      display = r.display;
    }
    expect(display).toBe('1.500.000');
    expect(Number(digits)).toBe(1_500_000);
  });

  it('backspaces from the end through the dots', () => {
    const r1 = backspace('25000', '25.000', 6);
    expect(r1).toEqual({ digits: '2500', display: '2.500', caret: 5 });
    const r2 = backspace('25', '25', 2);
    expect(r2).toEqual({ digits: '2', display: '2', caret: 1 });
    const r3 = backspace('2', '2', 1);
    expect(r3).toEqual({ digits: '', display: '', caret: 0 });
  });

  it('backspacing right after a dot removes the digit in front of it', () => {
    // caret after "25." in "25.000"
    const r = backspace('25000', '25.000', 3);
    expect(r.digits).toBe('2000');
    expect(r.display).toBe('2.000');
    expect(r.caret).toBe(1);
  });

  it('keeps the caret next to a digit inserted in the middle', () => {
    // "1.000", caret after "1", type 5 -> 15.000 with caret after "15"
    const r = type('1000', '1.000', 1, '5');
    expect(r.display).toBe('15.000');
    expect(r.caret).toBe(2);
  });

  it('drops leading zeros and junk from paste', () => {
    expect(editGroupedInteger('', '0', 1).digits).toBe('');
    expect(editGroupedInteger('', 'Rp 1.250.000', 12).display).toBe('1.250.000');
    expect(editGroupedInteger('', '007', 3)).toEqual({ digits: '7', display: '7', caret: 1 });
  });

  it('refuses input past the digit limit', () => {
    const r = editGroupedInteger('1234567890123', '1.234.567.890.1234', 18);
    expect(r.digits).toBe('1234567890123');
  });
});
