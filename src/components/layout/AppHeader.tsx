import React, { useEffect, useRef, useState } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { AppIcon } from '../icons/Icons';

export type NavTab = 'ringkasan' | 'anggaran' | 'kalender' | 'riwayat' | 'pengaturan';

interface AppHeaderProps {
  title: string;
  activeTab: NavTab;
  showPeriodSelector?: boolean;
  onOpenSettings: () => void;
  onOpenNfc?: () => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  title,
  activeTab,
  showPeriodSelector = true,
  onOpenSettings,
  onOpenNfc,
}) => {
  const {
    state,
    periods,
    selectedPeriodId,
    setSelectedPeriodId,
    selectedSummary,
    syncState,
    togglePrivacy,
  } = useAppStore();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!dropdownOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDropdownOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [dropdownOpen]);

  const syncDotColor =
    syncState.status === 'synced'
      ? '#34D399'
      : syncState.status === 'dirty' || syncState.status === 'syncing'
        ? '#FBBF24'
        : syncState.status === 'error'
          ? '#FB7185'
          : '#71717A';

  // Compact period label for the sleek 1-row capsule (like "Des 2026" in references 4-6)
  const shortPeriodLabel = selectedSummary
    ? selectedSummary.period.label.replace(/\s-\s/, '–')
    : '';

  return (
    <header
      className="relative z-20 px-4 pb-3"
      style={{ paddingTop: 'calc(var(--safe-top) + 14px)' }}
    >
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-display text-[30px] font-bold leading-none tracking-tight">
          {title}
        </h1>

        {/* Unified sculpted pill capsule inspired by references 1, 4, 5, 6 */}
        <div
          className="flex items-center rounded-full border p-0.5 shadow-sm"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)',
          }}
        >
          {showPeriodSelector && selectedSummary && (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setDropdownOpen((v) => !v)}
                aria-expanded={dropdownOpen}
                aria-haspopup="listbox"
                className="pressable flex min-h-[40px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold"
                style={{ color: 'var(--text-primary)' }}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: syncDotColor }}
                  title={`Status cadangan: ${syncState.label}`}
                  aria-hidden="true"
                />
                <span className="max-w-[112px] truncate">{shortPeriodLabel}</span>
                <AppIcon name="chevron-down" size={14} />
              </button>

              {dropdownOpen && (
                <div
                  role="listbox"
                  aria-label="Pilih periode gajian"
                  className="animate-sheet absolute right-0 top-[calc(100%+10px)] z-40 w-[272px] max-w-[calc(100vw-32px)] overflow-hidden rounded-[20px] border p-1.5 shadow-2xl"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                  }}
                >
                  <div className="flex items-center justify-between px-3 py-1.5 text-[11px] font-semibold">
                    <span style={{ color: 'var(--text-muted)' }}>
                      Periode Gajian ({periods.length})
                    </span>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      {syncState.label}
                    </span>
                  </div>
                  <div className="max-h-64 overflow-y-auto">
                    {periods
                      .slice()
                      .reverse()
                      .map((item) => {
                        const active = item.period.id === selectedPeriodId;
                        return (
                          <button
                            key={item.period.id}
                            type="button"
                            role="option"
                            aria-selected={active}
                            onClick={() => {
                              setSelectedPeriodId(item.period.id);
                              setDropdownOpen(false);
                            }}
                            className="flex min-h-[44px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition-colors"
                            style={{
                              backgroundColor: active
                                ? 'var(--bg-surface-2)'
                                : 'transparent',
                              color: 'var(--text-primary)',
                            }}
                          >
                            <div>
                              <div className="font-semibold">{item.period.label}</div>
                              <div
                                className="text-[11px]"
                                style={{ color: 'var(--text-muted)' }}
                              >
                                {item.period.triggerTransactionId
                                  ? 'Mulai dari pencatatan Gaji'
                                  : 'Siklus bawaan tgl 28'}
                              </div>
                            </div>
                            {item.period.isActive && (
                              <span
                                className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                                style={{
                                  backgroundColor: 'var(--safe-bg)',
                                  color: 'var(--safe-fg)',
                                }}
                              >
                                Aktif
                              </span>
                            )}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          )}

          {showPeriodSelector && (
            <span
              className="h-5 w-px"
              style={{ backgroundColor: 'var(--border-subtle)' }}
              aria-hidden="true"
            />
          )}

          <button
            type="button"
            onClick={togglePrivacy}
            aria-label={
              state.settings.privacyHidden
                ? 'Tampilkan nominal Rupiah'
                : 'Sembunyikan nominal Rupiah'
            }
            aria-pressed={state.settings.privacyHidden}
            className="pressable flex h-10 w-10 items-center justify-center rounded-full"
            style={{ color: 'var(--text-primary)' }}
          >
            <AppIcon
              name={state.settings.privacyHidden ? 'eye-off' : 'eye'}
              size={17}
            />
          </button>

          {activeTab !== 'pengaturan' && onOpenNfc && (
            <>
              <span
                className="h-5 w-px"
                style={{ backgroundColor: 'var(--border-subtle)' }}
                aria-hidden="true"
              />
              <button
                type="button"
                onClick={onOpenNfc}
                aria-label="Cek saldo kartu NFC"
                className="pressable flex h-10 w-10 items-center justify-center rounded-full"
                style={{ color: 'var(--text-primary)' }}
              >
                <AppIcon name="nfc" size={17} />
              </button>
            </>
          )}

          {activeTab !== 'pengaturan' && (
            <>
              <span
                className="h-5 w-px"
                style={{ backgroundColor: 'var(--border-subtle)' }}
                aria-hidden="true"
              />
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Buka Pengaturan dan Cadangan"
                className="pressable flex h-10 w-10 items-center justify-center rounded-full"
                style={{ color: 'var(--text-primary)' }}
              >
                <AppIcon name="settings" size={17} />
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
