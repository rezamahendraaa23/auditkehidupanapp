import React from 'react';

interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}

/** On/off toggle with a 44px tap area around the 28px track */
export const Switch: React.FC<SwitchProps> = ({ checked, onChange, label, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className="flex h-11 w-14 shrink-0 items-center justify-center rounded-full disabled:opacity-40"
  >
    <span
      aria-hidden="true"
      className="relative block h-7 w-12 rounded-full transition-colors"
      style={{ backgroundColor: checked ? 'var(--safe-fg)' : 'var(--bg-surface-3)' }}
    >
      <span
        className="absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform"
        style={{ left: 2, transform: checked ? 'translateX(20px)' : 'none' }}
      />
    </span>
  </button>
);
