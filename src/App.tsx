import React, { Activity, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { AppProvider, useAppStore } from './store/useAppStore';
import { AppHeader, type NavTab } from './components/layout/AppHeader';
import { BottomNav } from './components/layout/BottomNav';
import { VirtualPhoneFrame } from './components/layout/VirtualPhoneFrame';
import {
  QuickAddSheet,
  type QuickAddInitial,
} from './components/modals/QuickAddSheet';
import { RingkasanScreen } from './screens/RingkasanScreen';
import { AnggaranScreen, type BudgetSubTab } from './screens/AnggaranScreen';
import { KalenderScreen } from './screens/KalenderScreen';
import { RiwayatScreen } from './screens/RiwayatScreen';
import { PengaturanScreen } from './screens/PengaturanScreen';
import { OnboardingFlow } from './screens/OnboardingFlow';
import { AppIcon } from './components/icons/Icons';
import { ToastHost } from './components/common/ToastHost';
import { ReleaseNotesList } from './components/common/ReleaseNotesList';
import { checkForAppUpdate, type UpdateCheckResult } from './version';
import { useTabSlideClass } from './components/common/useTabSlide';
import { triggerKeyHaptic } from './engine/haptics';

const TAB_ORDER: readonly NavTab[] = ['ringkasan', 'anggaran', 'kalender', 'riwayat', 'pengaturan'];
const SWIPE_TABS: readonly NavTab[] = ['ringkasan', 'anggaran', 'kalender', 'riwayat'];

function isInsideHorizontalZone(target: EventTarget | null, boundary: HTMLElement | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest('[data-swipe-ignore="true"], [role="dialog"], input, textarea, select')) {
    return true;
  }
  let el: HTMLElement | null = target as HTMLElement;
  while (el && el !== boundary) {
    if (el.scrollWidth > el.clientWidth + 4) {
      const style = window.getComputedStyle(el);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
        return true;
      }
    }
    el = el.parentElement;
  }
  return false;
}
import {
  downloadAndInstallApkUpdate,
  supportsInAppApkInstall,
  type ApkDownloadProgress,
} from './engine/apkUpdater';

const TAB_TITLES: Record<NavTab, string> = {
  ringkasan: 'Ringkasan',
  anggaran: 'Anggaran',
  kalender: 'Kalender',
  riwayat: 'Riwayat',
  pengaturan: 'Pengaturan',
};

const AppShell: React.FC = () => {
  const {
    state,
    loading,
    loadError,
    showToast,
    clearSamplePreview,
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<NavTab>('ringkasan');
  const [previousTab, setPreviousTab] = useState<NavTab>('ringkasan');
  const [budgetSubTab, setBudgetSubTab] = useState<BudgetSubTab>('kategori');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddInitial, setQuickAddInitial] = useState<QuickAddInitial | undefined>(
    undefined
  );
  const [historyCategoryFilter, setHistoryCategoryFilter] = useState('');
  const [availableUpdate, setAvailableUpdate] = useState<UpdateCheckResult | null>(null);
  const [bannerDownloading, setBannerDownloading] = useState(false);
  const [bannerProgress, setBannerProgress] = useState<ApkDownloadProgress | null>(null);
  const tabSlideClass = useTabSlideClass(activeTab, TAB_ORDER);

  // Smooth horizontal swipe between main tabs without fighting vertical scroll or inner decks
  const mainRef = useRef<HTMLElement>(null);
  const swipeTrackRef = useRef<HTMLDivElement>(null);
  const tabSwipeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    axis: 'x' | 'y' | null;
    dx: number;
  } | null>(null);
  const suppressTabClickRef = useRef(false);
  const snapBackTimerRef = useRef<number | null>(null);

  const clearSwipeTransform = (animateBack: boolean) => {
    const track = swipeTrackRef.current;
    if (!track) return;
    if (snapBackTimerRef.current !== null) {
      window.clearTimeout(snapBackTimerRef.current);
      snapBackTimerRef.current = null;
    }
    if (animateBack) {
      track.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      track.style.transform = 'translate3d(0, 0, 0)';
      snapBackTimerRef.current = window.setTimeout(() => {
        if (swipeTrackRef.current) {
          swipeTrackRef.current.style.transition = '';
          swipeTrackRef.current.style.transform = '';
        }
        snapBackTimerRef.current = null;
      }, 230);
    } else {
      track.style.transition = '';
      track.style.transform = '';
    }
  };

  const handleMainPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (activeTab === 'pengaturan' || quickAddOpen) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (typeof document !== 'undefined' && document.body.style.position === 'fixed') return;
    if (isInsideHorizontalZone(e.target, mainRef.current)) return;

    suppressTabClickRef.current = false;
    tabSwipeRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTime: performance.now(),
      axis: null,
      dx: 0,
    };
  };

  const handleMainPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const s = tabSwipeRef.current;
    if (!s || s.pointerId !== e.pointerId) return;
    const dx = e.clientX - s.startX;
    const dy = e.clientY - s.startY;

    if (s.axis === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.45) {
        s.axis = 'x';
        suppressTabClickRef.current = true;
      } else {
        s.axis = 'y';
        tabSwipeRef.current = null;
        return;
      }
    }

    s.dx = dx;
    const currentIdx = SWIPE_TABS.indexOf(activeTab);
    const hasTarget =
      (dx < 0 && currentIdx < SWIPE_TABS.length - 1) || (dx > 0 && currentIdx > 0);
    const damp = hasTarget ? 0.38 : 0.14;
    const visualX = Math.max(-108, Math.min(108, dx * damp));
    const track = swipeTrackRef.current;
    if (track) {
      if (snapBackTimerRef.current !== null) {
        window.clearTimeout(snapBackTimerRef.current);
        snapBackTimerRef.current = null;
      }
      track.style.transition = 'none';
      track.style.transform = `translate3d(${visualX}px, 0, 0)`;
    }
  };

  const handleMainPointerEnd = (e: React.PointerEvent<HTMLElement>) => {
    const s = tabSwipeRef.current;
    if (!s || s.pointerId !== e.pointerId) return;
    tabSwipeRef.current = null;
    if (s.axis !== 'x') return;

    const elapsed = Math.max(1, performance.now() - s.startTime);
    const velocity = Math.abs(s.dx) / elapsed;
    const currentIdx = SWIPE_TABS.indexOf(activeTab);
    const shouldSwitch = Math.abs(s.dx) >= 54 || (Math.abs(s.dx) >= 28 && velocity >= 0.35);

    if (shouldSwitch && currentIdx >= 0) {
      const nextIdx = s.dx < 0 ? currentIdx + 1 : currentIdx - 1;
      const nextTab = SWIPE_TABS[nextIdx];
      if (nextTab) {
        clearSwipeTransform(false);
        triggerKeyHaptic();
        setActiveTab(nextTab);
        return;
      }
    }
    clearSwipeTransform(true);
  };

  // Tabs are mounted on first visit and kept afterwards (see renderKeptTab)
  const visitedTabsRef = useRef<Set<NavTab>>(new Set(['ringkasan']));
  visitedTabsRef.current.add(activeTab);

  // Kept tabs share the window scroll, so each tab's position is saved and restored
  const scrollByTabRef = useRef<Partial<Record<NavTab, number>>>({});
  const lastTabRef = useRef<NavTab>(activeTab);
  useLayoutEffect(() => {
    const prev = lastTabRef.current;
    if (prev === activeTab) return;
    scrollByTabRef.current[prev] = window.scrollY;
    lastTabRef.current = activeTab;
    window.scrollTo(0, scrollByTabRef.current[activeTab] ?? 0);
  }, [activeTab]);

  const renderKeptTab = (tab: NavTab, screen: React.ReactNode) => {
    if (!visitedTabsRef.current.has(tab)) return null;
    const isActive = activeTab === tab;
    return (
      // The slide class is only on the visible tab, so it replays each time the tab returns
      <div className={isActive ? tabSlideClass : undefined} hidden={!isActive}>
        <Activity mode={isActive ? 'visible' : 'hidden'}>{screen}</Activity>
      </div>
    );
  };

  const handleBannerInstallUpdate = async () => {
    if (!availableUpdate?.downloadUrl || bannerDownloading) return;
    setBannerDownloading(true);
    setBannerProgress({ percent: 0, downloadedBytes: 0, totalBytes: availableUpdate.apkSizeBytes ?? 0 });
    const res = await downloadAndInstallApkUpdate({
      url: availableUpdate.downloadUrl,
      version: availableUpdate.latestVersion || 'baru',
      onProgress: (p) => setBannerProgress(p),
    });
    setBannerDownloading(false);
    showToast(res.message, res.ok ? 'success' : 'danger');
  };

  // Silent non-blocking GitHub Releases check on startup when online
  useEffect(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    let active = true;
    checkForAppUpdate()
      .then((res) => {
        if (active && res.status === 'update-available') {
          setAvailableUpdate(res);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Handle Android hardware back button gracefully
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listener = CapApp.addListener('backButton', () => {
      if (quickAddOpen) {
        setQuickAddOpen(false);
      } else if (activeTab === 'pengaturan') {
        setActiveTab(previousTab);
      } else if (activeTab !== 'ringkasan') {
        setActiveTab('ringkasan');
      } else {
        CapApp.exitApp();
      }
    });
    return () => {
      listener.then((h) => h.remove()).catch(() => {});
    };
  }, [activeTab, previousTab, quickAddOpen]);

  const handleOpenQuickAdd = (initial?: QuickAddInitial) => {
    setQuickAddInitial(initial);
    setQuickAddOpen(true);
  };

  const handleOpenSettings = () => {
    if (activeTab !== 'pengaturan') {
      setPreviousTab(activeTab);
    }
    setActiveTab('pengaturan');
  };

  if (loading) {
    return (
      // Skeleton in the shape of Ringkasan, so the first paint already looks like the app
      <div className="app-canvas-bg" aria-busy="true" aria-label="Memuat data">
        <div className="relative z-10 mx-auto w-full max-w-[480px] space-y-3.5 px-4 pt-5">
          <div className="flex items-center justify-between">
            <div className="skeleton h-8 w-40 rounded-xl" />
            <div className="skeleton h-10 w-36 rounded-full" />
          </div>
          <div className="skeleton h-[148px] w-full rounded-[22px]" />
          <div className="grid grid-cols-3 gap-2">
            <div className="skeleton h-16 rounded-2xl" />
            <div className="skeleton h-16 rounded-2xl" />
            <div className="skeleton h-16 rounded-2xl" />
          </div>
          <div className="skeleton h-[170px] w-full rounded-[22px]" />
          <div className="space-y-2">
            <div className="skeleton h-14 w-full rounded-2xl" />
            <div className="skeleton h-14 w-full rounded-2xl" />
            <div className="skeleton h-14 w-full rounded-2xl" />
          </div>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="app-canvas-bg flex min-h-full flex-col items-center justify-center px-6 py-24 text-center">
        <div
          className="w-full max-w-[360px] rounded-[22px] border p-5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--danger-fg)',
          }}
        >
          <h1 className="font-display text-lg font-bold">
            Gagal membaca penyimpanan lokal
          </h1>
          <p className="mt-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="pressable mt-4 min-h-[48px] w-full rounded-xl text-sm font-bold"
            style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
          >
            Muat Ulang Aplikasi
          </button>
        </div>
      </div>
    );
  }

  if (!state.settings.onboardingCompleted) {
    return <OnboardingFlow />;
  }

  return (
    <div className="app-canvas-bg">
      <div className="relative z-10 mx-auto min-h-dvh w-full max-w-[480px]">
        <AppHeader
          title={TAB_TITLES[activeTab]}
          activeTab={activeTab}
          showPeriodSelector={activeTab !== 'pengaturan'}
          onOpenSettings={handleOpenSettings}
        />

        {/* Home: a clear "update needed" card with what changed, only on Ringkasan */}
        {availableUpdate && availableUpdate.downloadUrl && activeTab === 'ringkasan' && (
          <div className="px-4 pb-3">
            <section
              aria-label="Pembaruan aplikasi tersedia"
              className="animate-sheet overflow-hidden rounded-[22px] border"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--safe-fg)' }}
            >
              <div className="space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div
                      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold"
                      style={{ backgroundColor: 'var(--safe-bg)', color: 'var(--safe-fg)' }}
                    >
                      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--safe-fg)' }} />
                      Perlu update · v{availableUpdate.latestVersion}
                    </div>
                    <h2 className="mt-1.5 font-display text-[15px] font-bold leading-snug">
                      Ada perbaikan dan fitur baru
                    </h2>
                    <p className="text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                      Pasang sekarang supaya aplikasi tetap lancar. Data kamu tetap aman.
                    </p>
                  </div>
                  {!bannerDownloading && (
                    <button
                      type="button"
                      onClick={() => setAvailableUpdate(null)}
                      aria-label="Tutup pemberitahuan update"
                      className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-full"
                      style={{ backgroundColor: 'var(--bg-surface-2)' }}
                    >
                      <AppIcon name="close" size={15} />
                    </button>
                  )}
                </div>

                {availableUpdate.releaseNotes && (
                  <ReleaseNotesList markdown={availableUpdate.releaseNotes} limit={3} titlesOnly />
                )}

                <button
                  type="button"
                  disabled={bannerDownloading}
                  onClick={handleBannerInstallUpdate}
                  className="pressable flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-sm font-bold disabled:opacity-80"
                  style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                >
                  <AppIcon name="download" size={16} />
                  {bannerDownloading
                    ? bannerProgress && bannerProgress.percent >= 0
                      ? `Mengunduh ${bannerProgress.percent}%${
                          bannerProgress.totalBytes > 0
                            ? ` · ${(bannerProgress.downloadedBytes / 1024 / 1024).toFixed(1)} / ${(bannerProgress.totalBytes / 1024 / 1024).toFixed(1)} MB`
                            : ''
                        }`
                      : 'Mengunduh...'
                    : supportsInAppApkInstall()
                      ? `Pasang update v${availableUpdate.latestVersion}`
                      : 'Unduh APK'}
                </button>
              </div>
              {bannerDownloading && (
                <div className="h-1 w-full" style={{ backgroundColor: 'var(--bg-surface-2)' }}>
                  <div
                    className="h-full w-full origin-left transition-transform duration-150"
                    style={{
                      backgroundColor: 'var(--safe-fg)',
                      transform: `scaleX(${
                        bannerProgress && bannerProgress.percent >= 0
                          ? Math.min(100, Math.max(4, bannerProgress.percent)) / 100
                          : 0.35
                      })`,
                    }}
                  />
                </div>
              )}
            </section>
          </div>
        )}

        <main
          ref={mainRef}
          id="main-content"
          className="overflow-x-clip"
          style={{ touchAction: 'pan-y' }}
          onPointerDown={handleMainPointerDown}
          onPointerMove={handleMainPointerMove}
          onPointerUp={handleMainPointerEnd}
          onPointerCancel={handleMainPointerEnd}
          onClickCapture={(e) => {
            if (suppressTabClickRef.current) {
              suppressTabClickRef.current = false;
              e.stopPropagation();
              e.preventDefault();
            }
          }}
        >
          <div ref={swipeTrackRef}>
          {/* Each main tab is built once on first visit and then kept. <Activity> holds
              a hidden tab's updates until it is shown again, so switching tabs no
              longer rebuilds whole screens (Riwayat with every transaction) mid-slide. */}
          {renderKeptTab(
            'ringkasan',
            <RingkasanScreen
              onOpenQuickAdd={handleOpenQuickAdd}
              onNavigateBudget={(sub) => {
                if (sub) setBudgetSubTab(sub);
                setActiveTab('anggaran');
              }}
              onNavigateHistoryCategory={(catId) => {
                setHistoryCategoryFilter(catId);
                setActiveTab('riwayat');
              }}
            />
          )}
          {renderKeptTab(
            'anggaran',
            <AnggaranScreen initialSubTab={budgetSubTab} onOpenQuickAdd={handleOpenQuickAdd} />
          )}
          {renderKeptTab('kalender', <KalenderScreen onOpenQuickAdd={handleOpenQuickAdd} />)}
          {renderKeptTab(
            'riwayat',
            <RiwayatScreen
              initialCategoryFilter={historyCategoryFilter}
              onClearInitialCategoryFilter={() => setHistoryCategoryFilter('')}
              onOpenQuickAdd={handleOpenQuickAdd}
            />
          )}

          {activeTab === 'pengaturan' && (
            <div key="pengaturan" className={tabSlideClass}>
              <PengaturanScreen onBack={() => setActiveTab(previousTab)} />
            </div>
          )}
          </div>
        </main>

        {/* Honest dismissible banner whenever opt-in sample data is loaded (References 4-7) */}
        {state.settings.isSampleMode && (
          <div
            className="pointer-events-none fixed inset-x-0 z-20 flex justify-center px-4"
            style={{
              bottom:
                activeTab === 'pengaturan'
                  ? 'calc(var(--safe-bottom) + 16px)'
                  : 'calc(var(--safe-bottom) + 86px)',
            }}
          >
            <div
              className="pointer-events-auto flex w-full max-w-[360px] items-center justify-between gap-2 rounded-full border px-4 py-2 shadow-xl"
              style={{
                backgroundColor: 'var(--nav-bg)',
                borderColor: 'var(--border-strong)',
              }}
            >
              <span className="text-xs font-medium">
                <strong>Data Contoh</strong> · Datamu aman
              </span>
              <button
                type="button"
                onClick={clearSamplePreview}
                className="pressable rounded-full px-3.5 py-1.5 text-xs font-bold"
                style={{
                  backgroundColor: 'var(--fab-bg)',
                  color: 'var(--fab-fg)',
                }}
              >
                Matikan
              </button>
            </div>
          </div>
        )}

        {/* Toast feedback */}
        <ToastHost />

        {activeTab !== 'pengaturan' && (
          <BottomNav
            activeTab={activeTab}
            onSelectTab={(tab) => {
              if (tab !== activeTab) triggerKeyHaptic();
              setActiveTab(tab);
            }}
            onQuickAdd={() => handleOpenQuickAdd({ type: 'expense' })}
          />
        )}

        <QuickAddSheet
          open={quickAddOpen}
          initial={quickAddInitial}
          onClose={() => setQuickAddOpen(false)}
        />
      </div>
    </div>
  );
};

export function App() {
  return (
    <AppProvider>
      <VirtualPhoneFrame>
        <AppShell />
      </VirtualPhoneFrame>
    </AppProvider>
  );
}

export default App;
