import React, { useEffect, useRef, useState } from 'react';
import { formatNumberInputValue, parseNumberInput } from '../../engine/numberInput';

type NativeInputProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'value' | 'onChange' | 'type' | 'inputMode' | 'defaultValue'
>;

interface NumberFieldProps extends NativeInputProps {
  /** Stored value: a number, or a plain JS number string ('' for empty) */
  value: number | string;
  /** Called with the parsed number and its plain string form ('' when cleared) */
  onValueChange: (value: number, raw: string) => void;
  /** Allow a decimal part (percentages): typed with "," or "." */
  decimal?: boolean;
  /** Show an empty field instead of "0" */
  emptyWhenZero?: boolean;
}

/**
 * Number input with Indonesian formatting as you type: 1.500.000 for money, 2,5 for
 * percentages, and no stuck leading zero. A text input with a numeric keypad, because
 * type="number" cannot show thousands separators.
 */
export const NumberField: React.FC<NumberFieldProps> = ({
  value,
  onValueChange,
  decimal = false,
  emptyWhenZero = false,
  ...rest
}) => {
  const toDisplay = (v: number | string) =>
    emptyWhenZero && (v === 0 || v === '0') ? '' : formatNumberInputValue(v, decimal);

  const [text, setText] = useState(() => toDisplay(value));
  const lastEmitted = useRef<string>(String(value));

  // Follow outside changes (form reset, editing another item) but not our own edits,
  // so a half-typed "2," is not reformatted away
  useEffect(() => {
    if (String(value) !== lastEmitted.current) {
      lastEmitted.current = String(value);
      setText(toDisplay(value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <input
      {...rest}
      style={{ caretColor: 'var(--accent)', ...rest.style }}
      type="text"
      inputMode={decimal ? 'decimal' : 'numeric'}
      autoComplete="off"
      value={text}
      onChange={(e) => {
        const parsed = parseNumberInput(e.target.value, decimal);
        setText(parsed.display);
        lastEmitted.current = parsed.raw;
        onValueChange(parsed.value, parsed.raw);
      }}
    />
  );
};
