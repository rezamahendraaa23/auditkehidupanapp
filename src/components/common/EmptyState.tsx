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

/** Nothing to show yet: a quiet line of type and one way forward, no box */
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
    <div className="px-3 py-12 text-center">
      <div className="mx-auto mb-3 flex justify-center" style={{ color: 'var(--text-muted)' }} aria-hidden="true">
        <AppIcon name={icon} size={22} />
      </div>
      <h3 className="text-[15px] font-semibold">{title}</h3>
      <p
        className="mx-auto mt-1 max-w-[300px] text-[13.5px] leading-relaxed"
        style={{ color: 'var(--text-muted)' }}
      >
        {description}
      </p>
      {(actionLabel || secondaryLabel) && (
        <div className="mt-6 flex flex-col items-center justify-center gap-2 sm:flex-row">
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="pressable min-h-[48px] rounded-full px-6 text-[14px] font-bold"
              style={{
                backgroundColor: 'var(--ink)',
                color: 'var(--on-ink)',
              }}
            >
              {actionLabel}
            </button>
          )}
          {secondaryLabel && onSecondary && (
            <button
              type="button"
              onClick={onSecondary}
              className="pressable min-h-[44px] rounded-full border px-5 text-[13.5px] font-semibold"
              style={{
                borderColor: 'var(--line-2)',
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
