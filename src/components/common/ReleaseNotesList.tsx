import React, { useMemo } from 'react';
import { parseReleaseNotes } from '../../engine/releaseNotes';

interface ReleaseNotesListProps {
  markdown: string;
  /** Show only the first N items (the home card shows a preview) */
  limit?: number;
  /** Titles only, no description (compact preview) */
  titlesOnly?: boolean;
}

// Release notes as a clean checklist instead of raw markdown with ** markers
export const ReleaseNotesList: React.FC<ReleaseNotesListProps> = ({
  markdown,
  limit,
  titlesOnly = false,
}) => {
  const parsed = useMemo(() => parseReleaseNotes(markdown), [markdown]);
  const items = typeof limit === 'number' ? parsed.items.slice(0, limit) : parsed.items;
  const hidden = parsed.items.length - items.length;

  if (items.length === 0) return null;

  return (
    <div className="space-y-2">
      <ul className="space-y-2">
        {items.map((it, idx) => (
          <li key={idx} className="flex gap-2.5">
            <span
              aria-hidden="true"
              className="mt-[5px] h-[7px] w-[7px] shrink-0 rounded-full"
              style={{ backgroundColor: 'var(--safe-fg)' }}
            />
            <div className="min-w-0 text-[12.5px] leading-snug">
              {it.title && (
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {it.title}
                </div>
              )}
              {(!titlesOnly || !it.title) && it.text && (
                <div style={{ color: 'var(--text-secondary)' }}>{it.text}</div>
              )}
            </div>
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
          +{hidden} perubahan lainnya
        </div>
      )}
      {!titlesOnly &&
        parsed.notes.map((n, idx) => (
          <div
            key={idx}
            className="rounded-xl px-3 py-2 text-[11.5px]"
            style={{ backgroundColor: 'var(--warn-bg)', color: 'var(--warn-fg)' }}
          >
            {n}
          </div>
        ))}
    </div>
  );
};
