import React, { useRef } from 'react';
import type { NavTab } from './AppHeader';
import { triggerActionHaptic, triggerKeyHaptic } from '../../engine/haptics';
import { AppIcon } from '../icons/Icons';

interface BottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onQuickAdd: () => void;
}

const NAV_TABS: Array<{
  id: NavTab;
  label: string;
  icon: 'summary' | 'wallet-budget' | 'calendar' | 'history';
}> = [
  { id: 'ringkasan', label: 'Ringkasan', icon: 'summary' },
  { id: 'anggaran', label: 'Anggaran', icon: 'wallet-budget' },
  { id: 'kalender', label: 'Kalender', icon: 'calendar' },
  { id: 'riwayat', label: 'Riwayat', icon: 'history' },
];

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onSelectTab,
  onQuickAdd,
}) => {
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
    const idx = Math.floor(clamped * NAV_TABS.length);
    return NAV_TABS[idx]?.id ?? null;
  };

  const onDockPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    suppressClickRef.current = false;
    scrubRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      scrubbing: false,
      lastTab: activeTab,
    };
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
      triggerKeyHaptic();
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
    <nav
      aria-label="Navigasi utama"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3.5"
      style={{ paddingBottom: 'calc(var(--safe-bottom) + 12px)' }}
    >
      <div className="pointer-events-auto flex w-full max-w-[404px] items-center gap-2.5">
        {/* Split Tactile Dock: frosted obsidian glass capsule with sliding active glass, emerald dot & thumb scrub */}
        <div
          ref={dockRef}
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
          className="relative grid flex-1 select-none grid-cols-4 items-center rounded-full border p-1.5"
          style={{
            backgroundColor: 'var(--nav-bg)',
            borderColor: 'var(--border-strong)',
            backdropFilter: 'blur(20px) saturate(160%)',
            WebkitBackdropFilter: 'blur(20px) saturate(160%)',
            boxShadow: 'var(--nav-dock-shadow)',
            touchAction: 'none',
          }}
        >
          {activeIdx >= 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-1.5 left-1.5 top-1.5 rounded-full border will-change-transform"
              style={{
                width: 'calc((100% - 12px) / 4)',
                transform: `translate3d(calc(var(--pager-progress, ${activeIdx}) * 100%), 0, 0)`,
                transition: 'var(--pager-pill-transition, transform 340ms cubic-bezier(0.22, 1, 0.36, 1))',
                backgroundColor: 'var(--nav-pill-glass)',
                borderColor: 'var(--nav-pill-border)',
              }}
            />
          )}

          {NAV_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  triggerKeyHaptic();
                  onSelectTab(tab.id);
                }}
                aria-label={tab.label}
                aria-current={isActive ? 'page' : undefined}
                className="pressable relative z-10 flex h-[50px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1 text-[10px] transition-colors"
                style={{
                  color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
                  fontWeight: isActive ? 700 : 600,
                }}
              >
                <AppIcon name={tab.icon} size={18} filled={isActive} />
                <span className="max-w-full truncate leading-tight">{tab.label}</span>
                <span
                  aria-hidden="true"
                  className="h-[4px] w-[4px] rounded-full transition-all duration-200"
                  style={{
                    backgroundColor: 'var(--safe-fg)',
                    opacity: isActive ? 1 : 0,
                    transform: isActive ? 'scale(1)' : 'scale(0.3)',
                    boxShadow: isActive ? '0 0 8px var(--safe-fg)' : 'none',
                  }}
                />
              </button>
            );
          })}
        </div>

        {/* Detached tactile "+" orb for effortless one-handed right-thumb reach */}
        <button
          type="button"
          onClick={() => {
            triggerActionHaptic();
            onQuickAdd();
          }}
          aria-label="Catat transaksi baru"
          className="pressable flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-full"
          style={{
            backgroundColor: 'var(--fab-bg)',
            color: 'var(--fab-fg)',
            boxShadow: 'var(--nav-orb-shadow)',
          }}
        >
          <AppIcon name="plus" size={25} />
        </button>
      </div>
    </nav>
  );
};
