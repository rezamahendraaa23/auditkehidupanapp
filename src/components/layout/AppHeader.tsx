import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { AppIcon } from '../icons/Icons';
import './chrome.css';
import '../family/family.css';

export type NavTab = 'ringkasan' | 'anggaran' | 'kalender' | 'riwayat' | 'pengaturan';

interface AppHeaderProps {
  title: string;
  activeTab: NavTab;
  showPeriodSelector?: boolean;
  onOpenSettings: () => void;
  /** Opens the family sheet (intro when there is no family yet) */
  onOpenFamily: () => void;
}

/**
 * Pribadi | Keluarga, one line above the title. In family mode the second word is the
 * family's name, so the books on screen are obvious at a glance. Tapping it again opens
 * the family sheet; tapping it with no family opens the sheet's intro.
 */
const ModeSwitch: React.FC<{ onOpenFamily: () => void }> = ({ onOpenFamily }) => {
  const { workspaceMode, switchWorkspace, familyLink, familySyncing, familySyncError } = useAppStore();
  const inFamily = workspaceMode === 'family' && Boolean(familyLink);
  const rootRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const familyLabel = familyLink?.familyName || 'Keluarga';

  useLayoutEffect(() => {
    const place = () => {
      const on = rootRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      const bar = barRef.current;
      if (!bar || !on) return;
      bar.style.transform = `translate3d(${on.offsetLeft}px, 0, 0) scaleX(${Math.min(18, on.offsetWidth)})`;
      bar.style.opacity = '1';
    };
    place();
    void document.fonts?.ready.then(place);
  }, [inFamily, familyLabel]);

  const dot = familySyncError ? 'var(--over)' : familySyncing ? 'var(--warn)' : null;

  return (
    <div ref={rootRef} className="rk-mode" role="tablist" aria-label="Buku yang dilihat">
      <button
        type="button"
        role="tab"
        aria-selected={!inFamily}
        onClick={() => {
          if (inFamily) switchWorkspace('personal');
        }}
      >
        Pribadi
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={inFamily}
        aria-label={inFamily ? `${familyLabel}, buka pengaturan keluarga` : 'Keluarga'}
        onClick={() => {
          if (!familyLink || inFamily) onOpenFamily();
          else switchWorkspace('family');
        }}
      >
        <span className="rk-mode-name">{familyLabel}</span>
        {inFamily && dot && <span aria-hidden="true" className="rk-mode-dot" style={{ backgroundColor: dot }} />}
        {inFamily && <AppIcon name="chevron-down" size={12} />}
      </button>
      <span ref={barRef} className="rk-mode-bar" aria-hidden="true" />
    </div>
  );
};

const greetWord = () => {
  const h = new Date().getHours();
  return h < 10 ? 'Wilujeng enjing' : h < 15 ? 'Wilujeng siang' : h < 18 ? 'Wilujeng sonten' : 'Wilujeng wengi';
};

/** Réka's two capsule eyes, small; they glance toward the finger (only moves on input) */
const GreetEyes: React.FC = () => {
  const svgRef = useRef<SVGSVGElement>(null);
  const gRef = useRef<SVGGElement>(null);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const svg = svgRef.current;
        const g = gRef.current;
        if (!svg || !g) return;
        const r = svg.getBoundingClientRect();
        const dx = e.clientX - (r.left + r.width / 2);
        const dy = e.clientY - (r.top + r.height / 2);
        const len = Math.hypot(dx, dy) || 1;
        g.style.transform = `translate(${((dx / len) * 2.6).toFixed(2)}px, ${((dy / len) * 2.2).toFixed(2)}px)`;
      });
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onMove);
    };
  }, []);
  return (
    <svg ref={svgRef} className="rk-eyes" viewBox="0 0 22 22" aria-hidden="true">
      <g ref={gRef}>
        <rect x="6" y="6" width="3.2" height="9" rx="1.6" fill="currentColor" />
        <rect x="12.8" y="6" width="3.2" height="9" rx="1.6" fill="currentColor" />
      </g>
    </svg>
  );
};

export const AppHeader: React.FC<AppHeaderProps> = ({
  title,
  activeTab,
  showPeriodSelector = true,
  onOpenSettings,
  onOpenFamily,
}) => {
  const {
    state,
    periods,
    selectedPeriodId,
    setSelectedPeriodId,
    selectedSummary,
    syncState,
    togglePrivacy,
    toggleTheme,
  } = useAppStore();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const isDark = state.settings.theme === 'dark';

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

  // Backup status: a 5px dot beside the period, only coloured when it needs attention
  const syncDotColor =
    syncState.status === 'synced'
      ? 'var(--ok)'
      : syncState.status === 'dirty' || syncState.status === 'syncing'
        ? 'var(--warn)'
        : syncState.status === 'error'
          ? 'var(--over)'
          : 'var(--line-2)';

  const shortPeriodLabel = selectedSummary ? selectedSummary.period.label.replace(/\s-\s/, '–') : '';

  return (
    <header className="rk-head">
      {activeTab !== 'pengaturan' && <ModeSwitch onOpenFamily={onOpenFamily} />}
      <div className="rk-head-row">
        <h1>{title}</h1>

        <div className="rk-tools">
          {showPeriodSelector && selectedSummary && (
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setDropdownOpen((v) => !v)}
                aria-expanded={dropdownOpen}
                aria-haspopup="listbox"
                aria-label={`Pilih periode gajian, sekarang ${selectedSummary.period.label}`}
                className="rk-period"
              >
                <span
                  className="rk-sync"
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
                  data-pull-ignore="true"
                  aria-label="Pilih periode gajian"
                  className="animate-pop absolute right-0 top-[calc(100%+8px)] z-40 w-[272px] max-w-[calc(100vw-32px)] overflow-hidden rounded-[20px] p-1.5"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--line-2)',
                    boxShadow: '0 30px 60px -24px rgba(0,0,0,0.55)',
                  }}
                >
                  <div className="flex items-center justify-between px-3 py-2 text-[12px] font-semibold">
                    <span style={{ color: 'var(--text-muted)' }}>Periode gajian ({periods.length})</span>
                    <span style={{ color: 'var(--text-secondary)' }}>{syncState.label}</span>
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
                            className="flex min-h-[48px] w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm"
                            style={{
                              backgroundColor: active ? 'var(--bg-surface-2)' : 'transparent',
                              color: 'var(--text-primary)',
                            }}
                          >
                            <div>
                              <div className="font-semibold">{item.period.label}</div>
                              <div className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                                {item.period.triggerTransactionId
                                  ? 'Mulai dari pencatatan gaji'
                                  : 'Siklus bawaan tgl 28'}
                              </div>
                            </div>
                            {item.period.isActive && (
                              <span className="text-[11.5px] font-semibold" style={{ color: 'var(--accent)' }}>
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

          <button
            type="button"
            onClick={togglePrivacy}
            aria-label={state.settings.privacyHidden ? 'Tampilkan nominal Rupiah' : 'Sembunyikan nominal Rupiah'}
            aria-pressed={state.settings.privacyHidden}
            className="rk-tool"
          >
            <AppIcon name={state.settings.privacyHidden ? 'eye-off' : 'eye'} size={19} />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
            className="rk-tool"
          >
            <AppIcon name={isDark ? 'sun' : 'moon'} size={19} />
          </button>

          {activeTab !== 'pengaturan' && (
            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="Buka Pengaturan dan Cadangan"
              className="rk-tool"
            >
              <AppIcon name="settings" size={19} />
            </button>
          )}
        </div>
      </div>

      {activeTab === 'ringkasan' && (
        <p className="rk-greet">
          <GreetEyes />
          <span>{greetWord()}. Tarik layar ke bawah buat ngobrol sama Réka.</span>
        </p>
      )}
    </header>
  );
};
