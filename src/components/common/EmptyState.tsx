import React from 'react';
import type { IconName } from '../../types/finance';
import { AppIcon } from '../icons/Icons';

interface EmptyStateProps {
  icon: IconName;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryLabel,
  onSecondary,
}) => {
  return (
    <div
      className="rounded-[22px] border p-6 text-center"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div
        className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl"
        style={{
          backgroundColor: 'var(--bg-surface-2)',
          color: 'var(--text-primary)',
        }}
      >
        <AppIcon name={icon} size={22} />
      </div>
      <h3 className="font-display text-lg font-semibold">{title}</h3>
      <p
        className="mx-auto mt-1.5 max-w-[300px] text-sm"
        style={{ color: 'var(--text-secondary)' }}
      >
        {description}
      </p>
      {(actionLabel || secondaryLabel) && (
        <div className="mt-5 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="pressable min-h-[48px] w-full rounded-xl px-5 text-sm font-semibold sm:w-auto"
              style={{
                backgroundColor: 'var(--fab-bg)',
                color: 'var(--fab-fg)',
              }}
            >
              {actionLabel}
            </button>
          )}
          {secondaryLabel && onSecondary && (
            <button
              type="button"
              onClick={onSecondary}
              className="pressable min-h-[48px] w-full rounded-xl border px-4 text-sm font-medium sm:w-auto"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {secondaryLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
