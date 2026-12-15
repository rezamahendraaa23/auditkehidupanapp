import React from 'react';
import { useToastState } from '../../store/useAppStore';

// Reads the toast from its own context so a toast never re-renders the screens below it
export const ToastHost: React.FC = () => {
  const { toast, dismissToast } = useToastState();
  if (!toast) return null;

  const tone =
    toast.tone === 'danger'
      ? { bg: 'var(--danger-bg)', fg: 'var(--danger-fg)' }
      : toast.tone === 'success'
        ? { bg: 'var(--safe-bg)', fg: 'var(--safe-fg)' }
        : { bg: 'var(--bg-surface)', fg: 'var(--text-primary)' };

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-4"
      style={{ paddingTop: 'var(--safe-top)' }}
    >
      <div
        key={toast.id}
        className="animate-toast pointer-events-auto w-full max-w-[360px] overflow-hidden rounded-2xl border shadow-xl"
        style={{ backgroundColor: tone.bg, borderColor: 'var(--border-strong)', color: tone.fg }}
      >
        <div className="flex items-center gap-2 py-1.5 pl-4 pr-1.5">
          <button
            type="button"
            onClick={dismissToast}
            className="min-h-[36px] min-w-0 flex-1 text-left text-xs font-semibold"
          >
            {toast.text}
          </button>
          {toast.action && (
            <button
              type="button"
              onClick={() => {
                dismissToast();
                toast.action?.onPress();
              }}
              className="pressable min-h-[36px] shrink-0 rounded-xl px-3 text-xs font-bold"
              style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
        {toast.action && (
          <div className="h-[3px] w-full" style={{ backgroundColor: 'rgba(127,127,127,0.18)' }}>
            <div
              className="toast-countdown h-full origin-left"
              style={{ backgroundColor: tone.fg, animationDuration: `${toast.durationMs}ms` }}
            />
          </div>
        )}
      </div>
    </div>
  );
};
