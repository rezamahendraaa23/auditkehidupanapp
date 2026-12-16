import React, { useEffect } from 'react';
import { lockPageScroll } from '../common/scrollLock';
import { ModalPortal } from '../common/ModalPortal';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Batal',
  danger = false,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return;
    return lockPageScroll();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <ModalPortal>
    <div
      className="animate-fade fixed inset-0 z-[60] flex items-center justify-center bg-black/60 px-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      onClick={onCancel}
    >
      <div
        className="animate-sheet w-full max-w-[360px] rounded-[24px] px-6 pb-3 pt-6"
        style={{
          backgroundColor: 'var(--bg-surface)',
          boxShadow: '0 30px 60px -24px rgba(0,0,0,0.55)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="confirm-dialog-title" className="font-display text-[20px] font-medium leading-snug" style={{ letterSpacing: '-0.01em' }}>
          {title}
        </h2>
        <p className="mt-2 text-[14px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {description}
        </p>
        <div className="mt-5 flex border-t" style={{ borderColor: 'var(--line)' }}>
          <button
            type="button"
            onClick={onCancel}
            className="pressable min-h-[52px] flex-1 text-[14px] font-semibold"
            style={{ color: 'var(--text-secondary)' }}
          >
            {cancelLabel}
          </button>
          <span aria-hidden="true" className="my-3 w-px" style={{ backgroundColor: 'var(--line)' }} />
          <button
            type="button"
            onClick={onConfirm}
            className="pressable min-h-[52px] flex-1 text-[14px] font-bold"
            style={{ color: danger ? 'var(--over)' : 'var(--text-primary)' }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
