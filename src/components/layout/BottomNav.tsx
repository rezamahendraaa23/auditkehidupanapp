import React from 'react';
import type { NavTab } from './AppHeader';
import { triggerActionHaptic, triggerKeyHaptic } from '../../engine/haptics';
import { AppIcon } from '../icons/Icons';

interface BottomNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onQuickAdd: () => void;
}

const LEFT_TABS: Array<{ id: NavTab; label: string; icon: 'summary' | 'wallet-budget' }> = [
  { id: 'ringkasan', label: 'Ringkasan', icon: 'summary' },
  { id: 'anggaran', label: 'Anggaran', icon: 'wallet-budget' },
];

const RIGHT_TABS: Array<{ id: NavTab; label: string; icon: 'calendar' | 'history' }> = [
  { id: 'kalender', label: 'Kalender', icon: 'calendar' },
  { id: 'riwayat', label: 'Riwayat', icon: 'history' },
];

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onSelectTab,
  onQuickAdd,
}) => {
  const renderTab = (tab: { id: NavTab; label: string; icon: 'summary' | 'wallet-budget' | 'calendar' | 'history' }) => {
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
        className="pressable flex h-[50px] min-w-[54px] flex-1 flex-col items-center justify-center gap-1 rounded-full px-1.5 py-1 text-[10.5px] font-semibold transition-colors"
        style={{
          backgroundColor: isActive ? 'var(--nav-active-bg)' : 'transparent',
          color: isActive ? 'var(--nav-active-fg)' : 'var(--text-secondary)',
        }}
      >
        <AppIcon name={tab.icon} size={18} filled={isActive} />
        <span className="leading-none">{tab.label}</span>
      </button>
    );
  };

  return (
    <nav
      aria-label="Navigasi utama"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3"
      style={{ paddingBottom: 'calc(var(--safe-bottom) + 12px)' }}
    >
      <div
        className="pointer-events-auto flex w-full max-w-[388px] items-center justify-between gap-1.5 rounded-full border p-1.5 shadow-2xl backdrop-blur-xl"
        style={{
          backgroundColor: 'var(--nav-bg)',
          borderColor: 'var(--border-strong)',
          boxShadow:
            '0 14px 36px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.14)',
        }}
      >
        {LEFT_TABS.map(renderTab)}

        <button
          type="button"
          onClick={() => {
            triggerActionHaptic();
            onQuickAdd();
          }}
          aria-label="Catat transaksi baru"
          className="pressable flex h-[54px] w-[54px] shrink-0 items-center justify-center rounded-full shadow-lg"
          style={{
            backgroundColor: 'var(--fab-bg)',
            color: 'var(--fab-fg)',
            boxShadow:
              '0 8px 20px rgba(0, 0, 0, 0.35), inset 0 1.5px 0 rgba(255, 255, 255, 0.4)',
          }}
        >
          <AppIcon name="plus" size={24} />
        </button>

        {RIGHT_TABS.map(renderTab)}
      </div>
    </nav>
  );
};
