import React from 'react';

interface StackedPassCardProps {
  /** Left mark: the due day as a big thin numeral, or a small progress ring */
  leading: React.ReactNode;
  title: string;
  meta: React.ReactNode;
  muted?: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  /** Left out when the viewer cannot change it (anggota in family mode) */
  onEdit?: () => void;
  /** Extra detail shown when the row is opened */
  details?: React.ReactNode;
  actionLabel?: string;
  actionAriaLabel?: string;
  actionPressed?: boolean;
  actionDone?: boolean;
  onActionClick?: () => void;
}

// A bill or savings goal as one hairline row: tap the text to open details and edit,
// the text action on the right (Bayar, Lunas, Setor) works in one tap.
export const StackedPassCard: React.FC<StackedPassCardProps> = ({
  leading,
  title,
  meta,
  muted = false,
  expanded,
  onToggleExpand,
  onEdit,
  details,
  actionLabel,
  actionAriaLabel,
  actionPressed,
  actionDone = false,
  onActionClick,
}) => (
  <article className={`ak-r stack ${muted ? 'is-paid' : ''}`}>
    {leading}
    <button type="button" className="ak-t" onClick={onToggleExpand} aria-expanded={expanded}>
      <b>{title}</b>
      <span className="num-tabular">{meta}</span>
    </button>
    {actionLabel && onActionClick && (
      <button
        type="button"
        className={`ak-textbtn ${actionDone ? 'ak-ok' : ''}`}
        aria-pressed={actionPressed}
        aria-label={actionAriaLabel}
        onClick={onActionClick}
      >
        {actionLabel}
      </button>
    )}
    <div className={`ak-expand ${expanded ? 'is-open' : ''}`} aria-hidden={!expanded} inert={!expanded}>
      <div>
        <div className="flex items-end justify-between gap-3 pt-3 pl-[54px]">
          <div className="min-w-0 flex-1 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
            {details}
          </div>
          {onEdit && (
            <button type="button" className="ak-textbtn" onClick={onEdit}>
              Ubah detail
            </button>
          )}
        </div>
      </div>
    </div>
  </article>
);
