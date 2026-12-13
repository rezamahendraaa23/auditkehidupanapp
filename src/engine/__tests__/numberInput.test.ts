import { describe, expect, it } from 'vitest';
import { formatNumberInputValue, parseNumberInput } from '../numberInput';

describe('parseNumberInput', () => {
  it('groups thousands with dots for money', () => {
    expect(parseNumberInput('1500000')).toEqual({ display: '1.500.000', raw: '1500000', value: 1500000 });
    expect(parseNumberInput('1.000').display).toBe('1.000');
    expect(parseNumberInput('Rp 66.500').raw).toBe('66500');
  });

  it('drops leading zeros so 0 then 40 becomes 40, not 040', () => {
    expect(parseNumberInput('040').display).toBe('40');
    expect(parseNumberInput('040', true).display).toBe('40');
    expect(parseNumberInput('0', true).display).toBe('0');
  });

  it('accepts "," or "." as the decimal mark for percentages', () => {
    expect(parseNumberInput('2,5', true)).toEqual({ display: '2,5', raw: '2.5', value: 2.5 });
    expect(parseNumberInput('2.5', true).display).toBe('2,5');
    expect(parseNumberInput('2,', true).display).toBe('2,');
    expect(parseNumberInput(',5', true).raw).toBe('0.5');
    expect(parseNumberInput('2,555', true).raw).toBe('2.55');
  });

  it('empty input is empty, not 0', () => {
    expect(parseNumberInput('')).toEqual({ display: '', raw: '', value: 0 });
    expect(parseNumberInput('', true).display).toBe('');
  });
});

describe('formatNumberInputValue', () => {
  it('formats stored values for display', () => {
    expect(formatNumberInputValue(1500000)).toBe('1.500.000');
    expect(formatNumberInputValue('2.5', true)).toBe('2,5');
    expect(formatNumberInputValue('')).toBe('');
  });
});
