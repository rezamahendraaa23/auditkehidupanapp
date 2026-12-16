import React from 'react';
import { useToastState } from '../../store/useAppStore';

// Reads the toast from its own context so a toast never re-renders the screens below it
export const ToastHost: React.FC = () => {
  const { toast, dismissToast } = useToastState();
  if (!toast) return null;

  // One ink pill for every toast; a small dot carries the status, colour never fills the pill
  const dot = toast.tone === 'danger' ? 'var(--over)' : toast.tone === 'success' ? 'var(--ok)' : null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-[22px]"
      style={{ paddingTop: 'var(--safe-top)' }}
    >
      <div
        key={toast.id}
        className="animate-toast pointer-events-auto relative w-full max-w-[380px] overflow-hidden rounded-[18px]"
        style={{
          backgroundColor: 'var(--ink)',
          color: 'var(--on-ink)',
          boxShadow: '0 16px 30px -14px rgba(0,0,0,0.6)',
        }}
      >
        <div className="flex items-center gap-2.5 py-1.5 pl-[18px] pr-3">
          {dot && (
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: `color-mix(in srgb, ${dot} 70%, var(--on-ink))` }}
            />
          )}
          <button
            type="button"
            onClick={dismissToast}
            className="min-h-[40px] min-w-0 flex-1 text-left text-[13.5px] font-semibold"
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
              className="pressable min-h-[40px] shrink-0 px-1 text-[13.5px] font-bold underline underline-offset-4"
            >
              {toast.action.label}
            </button>
          )}
        </div>
        {toast.action && (
          <div aria-hidden="true" className="absolute inset-x-[18px] bottom-0 h-px">
            <div
              className="toast-countdown h-full origin-left"
              style={{ backgroundColor: 'var(--accent)', animationDuration: `${toast.durationMs}ms` }}
            />
          </div>
        )}
      </div>
    </div>
  );
};
