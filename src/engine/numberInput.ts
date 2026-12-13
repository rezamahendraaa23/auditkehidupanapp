/**
 * Indonesian number entry: "." groups thousands (1.500.000) and "," marks decimals (2,5).
 * Leading zeros are dropped as you type, so a field showing 0 becomes 40, not 040.
 */
export interface NumberInputParse {
  /** What the field shows */
  display: string;
  /** Plain JS number string for state ("1500000", "2.5"), '' when empty */
  raw: string;
  value: number;
}

function groupThousands(intDigits: string): string {
  return intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Normalizes what the user typed.
 * - integer fields: every non-digit is dropped (so a pasted "Rp 1.500.000" works)
 * - decimal fields (percentages): the first "." or "," is the decimal mark; values there
 *   are small, so there is no thousands grouping to confuse it with
 */
export function parseNumberInput(input: string, decimal = false, maxFractionDigits = 2): NumberInputParse {
  if (!decimal) {
    const digits = input.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    if (!digits) return { display: '', raw: '', value: 0 };
    return { display: groupThousands(digits), raw: digits, value: Number(digits) };
  }

  const cleaned = input.replace(/[^\d.,]/g, '');
  const sepIndex = cleaned.search(/[.,]/);
  const intPart = (sepIndex === -1 ? cleaned : cleaned.slice(0, sepIndex))
    .replace(/\D/g, '')
    .replace(/^0+(?=\d)/, '');
  const hasSep = sepIndex !== -1;
  const fracPart = hasSep
    ? cleaned.slice(sepIndex + 1).replace(/\D/g, '').slice(0, maxFractionDigits)
    : '';

  if (!intPart && !hasSep) return { display: '', raw: '', value: 0 };
  const intShown = intPart || '0';
  const display = hasSep ? `${groupThousands(intShown)},${fracPart}` : groupThousands(intShown);
  const raw = fracPart ? `${intShown}.${fracPart}` : intShown;
  return { display, raw, value: Number(raw) };
}

export interface GroupedIntegerEdit {
  /** Plain digits for state ('' when empty) */
  digits: string;
  /** What the field shows, grouped with "." (1.500.000) */
  display: string;
  /** Where the caret goes in display, so it stays next to the digit just typed */
  caret: number;
}

/**
 * Applies one edit from the phone keyboard to a field that regroups thousands as you type.
 * Backspacing over a "." would change nothing (the dots are re-added), so in that case the
 * digit in front of the dot is removed instead, the way a user expects.
 */
export function editGroupedInteger(
  prevDigits: string,
  nextText: string,
  caret: number,
  maxDigits = 13
): GroupedIntegerEdit {
  let before = nextText.slice(0, caret).replace(/\D/g, '').length;
  let digits = nextText.replace(/\D/g, '');

  const prevDisplay = groupThousands(prevDigits);
  if (digits === prevDigits && nextText.length < prevDisplay.length && before > 0) {
    digits = digits.slice(0, before - 1) + digits.slice(before);
    before -= 1;
  }

  const zeros = digits.length - digits.replace(/^0+/, '').length;
  digits = digits.slice(zeros);
  before = Math.max(0, before - zeros);

  if (digits.length > maxDigits) {
    return { digits: prevDigits, display: prevDisplay, caret: prevDisplay.length };
  }

  const display = digits ? groupThousands(digits) : '';
  let pos = 0;
  let seen = 0;
  while (seen < before && pos < display.length) {
    if (/\d/.test(display[pos])) seen += 1;
    pos += 1;
  }
  return { digits, display, caret: pos };
}

/** Display text for a stored value (number or plain JS number string) */
export function formatNumberInputValue(value: number | string, decimal = false): string {
  if (value === '' || value === null || value === undefined) return '';
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return '';
  if (!decimal) return groupThousands(String(Math.round(n)));
  const [i, f] = String(n).split('.');
  return f ? `${groupThousands(i)},${f}` : groupThousands(i);
}
