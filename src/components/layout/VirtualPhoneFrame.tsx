import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useAppStore } from '../../store/useAppStore';
import { AppIcon, BrandMark } from '../icons/Icons';
import { RekaWordmark } from '../brand/RekaBrand';

interface VirtualPhoneFrameProps {
  children: React.ReactNode;
}

// Wraps the app in a realistic interactive virtual Android phone bezel on desktop browsers
// so the user can test-drive mobile gestures, themes, and layout directly on their computer screen.
// Automatically renders 100% full-bleed native on real mobile screens and inside the Android APK.
export const VirtualPhoneFrame: React.FC<VirtualPhoneFrameProps> = ({
  children,
}) => {
  const {
    state,
    toggleTheme,
    togglePrivacy,
    reopenOnboarding,
    enableSamplePreview,
    clearSamplePreview,
  } = useAppStore();

  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 720 : false
  );
  const [phoneMode, setPhoneMode] = useState(true);
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  );

  useEffect(() => {
    const onResize = () => setIsDesktopViewport(window.innerWidth >= 720);
    window.addEventListener('resize', onResize);
    const clockTimer = window.setInterval(() => {
      setClockText(
        new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
      );
    }, 30000);
    return () => {
      window.removeEventListener('resize', onResize);
      window.clearInterval(clockTimer);
    };
  }, []);

  // Native Android APK or mobile viewport: zero bezel, 100% full-bleed
  if (Capacitor.isNativePlatform() || !isDesktopViewport || !phoneMode) {
    return (
      <>
        {children}
        {!Capacitor.isNativePlatform() && isDesktopViewport && !phoneMode && (
          <button
            type="button"
            onClick={() => setPhoneMode(true)}
            className="pressable fixed bottom-5 right-5 z-50 rounded-full border px-4 py-2.5 text-xs font-bold shadow-xl"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            Tampilkan Bingkai HP Virtual
          </button>
        )}
      </>
    );
  }

  const isDark = state.settings.theme === 'dark';

  return (
    <div
      className="flex min-h-dvh w-full items-center justify-center gap-8 px-6 py-6"
      style={{
        background: isDark
          ? 'radial-gradient(circle at 25% 18%, #17211E 0%, #09090C 48%, #040406 100%)'
          : 'radial-gradient(circle at 25% 18%, #E4E9F2 0%, #EEF0F5 55%, #E3E6EE 100%)',
      }}
    >
      {/* Side control panel on wide desktop monitors for effortless preview testing */}
      <aside
        className="hidden w-[280px] shrink-0 flex-col gap-4 rounded-[26px] border p-5 shadow-xl lg:flex"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
        }}
      >
        <div className="flex items-center gap-3">
          <BrandMark size={44} />
          <div>
            <RekaWordmark height={20} />
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Pratinjau Virtual HP
            </div>
          </div>
        </div>

        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Kamu bisa langsung menguji semua layar, menggeser kartu dengan mouse (drag kiri/kanan), mencatat Gaji, dan mencoba mode gelap/terang seperti di HP Android asli.
        </p>

        <div className="space-y-2">
          <button
            type="button"
            onClick={
              state.settings.isSampleMode ? clearSamplePreview : enableSamplePreview
            }
            className="pressable flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-xs font-bold"
            style={{
              backgroundColor: state.settings.isSampleMode
                ? 'var(--danger-bg)'
                : 'var(--fab-bg)',
              color: state.settings.isSampleMode
                ? 'var(--danger-fg)'
                : 'var(--fab-fg)',
            }}
          >
            <span>
              {state.settings.isSampleMode
                ? 'Hapus Data Contoh'
                : 'Muat Data Contoh (2 Periode)'}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            className="pressable flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border text-xs font-semibold"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <AppIcon name={isDark ? 'sun' : 'moon'} size={15} />
            <span>{isDark ? 'Uji Mode Terang' : 'Uji Mode Gelap Obsidian'}</span>
          </button>

          <button
            type="button"
            onClick={togglePrivacy}
            className="pressable flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border text-xs font-semibold"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <AppIcon
              name={state.settings.privacyHidden ? 'eye-off' : 'eye'}
              size={15}
            />
            <span>
              {state.settings.privacyHidden
                ? 'Tampilkan Nominal'
                : 'Uji Mode Privasi'}
            </span>
          </button>

          <button
            type="button"
            onClick={reopenOnboarding}
            className="pressable flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border text-xs font-semibold"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <span>Uji Onboarding Awal</span>
          </button>

          <button
            type="button"
            onClick={() => setPhoneMode(false)}
            className="pressable min-h-[40px] w-full rounded-xl border text-xs font-medium"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            Buka Mode Layar Penuh
          </button>
        </div>
      </aside>

      {/* Sculpted Android Smartphone Hardware Frame (390x844 inner screen) */}
      <div
        className="relative shrink-0 rounded-[52px] p-[11px]"
        style={{
          width: '412px',
          height: 'min(866px, calc(100dvh - 32px))',
          background:
            'linear-gradient(145deg, #3A3B44 0%, #17181D 35%, #2B2D35 70%, #101115 100%)',
          boxShadow:
            '0 32px 80px rgba(0, 0, 0, 0.58), inset 0 1.5px 1px rgba(255, 255, 255, 0.25)',
        }}
      >
        {/* Inner viewport with transform containing block so position:fixed anchors INSIDE phone */}
        <div
          className="relative flex h-full w-full flex-col overflow-hidden rounded-[42px]"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            transform: 'translate3d(0, 0, 0)',
          }}
        >
          {/* Realistic Android status bar */}
          <div
            className="relative z-30 flex h-9 shrink-0 items-center justify-between px-6 text-[12px] font-bold"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              color: 'var(--text-primary)',
            }}
          >
            <span className="num-tabular">{clockText}</span>
            {/* Camera punch-hole */}
            <span
              className="h-3.5 w-3.5 rounded-full bg-black ring-1 ring-white/10"
              aria-hidden="true"
            />
            <div className="flex items-center gap-1.5 text-[11px]" aria-hidden="true">
              <span>5G</span>
              <span className="inline-block h-2.5 w-5 rounded-[3px] border border-current p-[1.5px]">
                <span className="block h-full w-3/4 rounded-[1px] bg-current" />
              </span>
            </div>
          </div>

          {/* Scrollable virtual phone display */}
          <div className="no-scrollbar relative flex-1 overflow-y-auto overflow-x-hidden">
            {children}
          </div>

          {/* Home gesture pill bar */}
          <div
            className="pointer-events-none relative z-40 flex h-5 shrink-0 items-center justify-center"
            style={{ backgroundColor: 'transparent' }}
            aria-hidden="true"
          >
            <span
              className="h-1 w-28 rounded-full opacity-35"
              style={{ backgroundColor: 'var(--text-primary)' }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
