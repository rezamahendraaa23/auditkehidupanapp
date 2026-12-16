import React, { useRef } from 'react';
import type { NavTab } from './AppHeader';
import { AppIcon } from '../icons/Icons';
import './chrome.css';

interface BottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onQuickAdd: () => void;
}

const NAV_TABS: Array<{ id: NavTab; label: string }> = [
  { id: 'ringkasan', label: 'Ringkasan' },
  { id: 'anggaran', label: 'Anggaran' },
  { id: 'kalender', label: 'Kalender' },
  { id: 'riwayat', label: 'Riwayat' },
];

/**
 * Four words and a short champagne hairline under the active one. The hairline is the pager
 * pill App.tsx drives (data-pager-pill / --pager-progress), so it follows a tab swipe 1:1.
 * Sliding a finger along the words still scrubs between tabs. The round "+" is in ink.
 */
export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onSelectTab, onQuickAdd }) => {
  const activeIdx = NAV_TABS.findIndex((t) => t.id === activeTab);
  const dockRef = useRef<HTMLDivElement>(null);
  const scrubRef = useRef<{
    pointerId: number;
    startX: number;
    scrubbing: boolean;
    lastTab: NavTab;
  } | null>(null);
  const suppressClickRef = useRef(false);

  const tabAtClientX = (clientX: number): NavTab | null => {
    const rect = dockRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return null;
    const ratio = (clientX - rect.left) / rect.width;
    const clamped = Math.max(0, Math.min(0.9999, ratio));
    return NAV_TABS[Math.floor(clamped * NAV_TABS.length)]?.id ?? null;
  };

  const onDockPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    suppressClickRef.current = false;
    scrubRef.current = { pointerId: e.pointerId, startX: e.clientX, scrubbing: false, lastTab: activeTab };
  };

  const onDockPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = scrubRef.current;
    if (!s || s.pointerId !== e.pointerId) return;
    if (!s.scrubbing && Math.abs(e.clientX - s.startX) >= 12) {
      s.scrubbing = true;
      suppressClickRef.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (!s.scrubbing) return;
    const target = tabAtClientX(e.clientX);
    if (target && target !== s.lastTab) {
      s.lastTab = target;
      onSelectTab(target);
    }
  };

  const onDockPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = scrubRef.current;
    if (!s || s.pointerId !== e.pointerId) return;
    scrubRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <nav aria-label="Navigasi utama" className="rk-nav">
      <div className="rk-nav-in">
        <div
          ref={dockRef}
          className="rk-nav-dock"
          onPointerDown={onDockPointerDown}
          onPointerMove={onDockPointerMove}
          onPointerUp={onDockPointerEnd}
          onPointerCancel={onDockPointerEnd}
          onClickCapture={(e) => {
            if (suppressClickRef.current) {
              suppressClickRef.current = false;
              e.stopPropagation();
              e.preventDefault();
            }
          }}
        >
          {activeIdx >= 0 && (
            <span
              aria-hidden="true"
              data-pager-pill=""
              className="rk-nav-ind"
              style={{
                transform: `translate3d(calc(var(--pager-progress, ${activeIdx}) * 100%), 0, 0)`,
                transition: 'var(--pager-pill-transition, transform 500ms cubic-bezier(0.16, 1, 0.3, 1))',
              }}
            />
          )}
          {NAV_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              aria-label={tab.label}
              aria-current={activeTab === tab.id ? 'page' : undefined}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button type="button" onClick={onQuickAdd} aria-label="Catat transaksi baru" className="rk-fab">
          <AppIcon name="plus" size={24} />
        </button>
      </div>
    </nav>
  );
};
