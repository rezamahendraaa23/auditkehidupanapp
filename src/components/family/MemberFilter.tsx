import React from 'react';
import { useAppStore } from '../../store/useAppStore';
import './family.css';

/**
 * "Keluarga · Kamu · Sari": whose books the family screens show. Keluarga is everyone
 * combined; a member shows that member's own pay period. Hidden in Pribadi.
 */
export const MemberFilter: React.FC<{ className?: string; style?: React.CSSProperties }> = ({
  className = '',
  style,
}) => {
  const { workspaceMode, familyMembers, familyMe, familyView, setFamilyView } = useAppStore();
  if (workspaceMode !== 'family' || !familyMembers || familyMembers.length === 0) return null;

  return (
    <div
      role="group"
      aria-label="Lihat buku siapa"
      data-swipe-ignore="true"
      className={`fm-filter ${className}`}
      style={style}
    >
      <button type="button" aria-pressed={familyView === 'all'} onClick={() => setFamilyView('all')}>
        Keluarga
      </button>
      {familyMembers.map((m) => {
        const isMe = familyMe?.id === m.id;
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={familyView === m.id}
            aria-label={isMe ? `Kamu (${m.name})` : m.name}
            onClick={() => setFamilyView(m.id)}
          >
            <span aria-hidden="true" className="fm-dot" style={{ backgroundColor: m.color }} />
            {isMe ? 'Kamu' : m.name}
          </button>
        );
      })}
    </div>
  );
};
