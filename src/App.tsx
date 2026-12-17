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
import { NfcReaderModal } from './components/modals/NfcReaderModal';
import { PeriodCloseSheet } from './components/modals/PeriodCloseSheet';
import {
  consumePendingNfcRead,
  subscribeNfcEvents,
  supportsNativeNfc,
  type NfcCardReadEvent,
} from './engine/nfcReader';
import { RingkasanScreen } from './screens/RingkasanScreen';
import { AnggaranScreen, type BudgetSubTab } from './screens/AnggaranScreen';
import { KalenderScreen } from './screens/KalenderScreen';
import { RiwayatScreen } from './screens/RiwayatScreen';
import { PengaturanScreen, type SettingsTab } from './screens/PengaturanScreen';
import { FamilySheet } from './components/family/FamilySheet';
import { OnboardingFlow } from './screens/OnboardingFlow';
import { AppIcon } from './components/icons/Icons';
import { ToastHost } from './components/common/ToastHost';
import { ReleaseNotesList } from './components/common/ReleaseNotesList';
import { checkForAppUpdate, type UpdateCheckResult } from './version';
import { useTabSlideClass } from './components/common/useTabSlide';
import { dismissSplash } from './splash';
import { AiAssistantScreen } from './components/ai/AiAssistantScreen';
import { RekaPanel, type RekaOffer } from './components/ai/RekaPanel';
import { usePaymentSuggestions } from './components/ai/usePaymentSuggestions';
import { RekaBuddy } from './components/ai/RekaBuddy';
import { usePullToOpen } from './components/common/usePullToOpen';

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
    periodCloseMode,
    dismissPeriodCloseSheet,
    workspaceMode,
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<NavTab>('ringkasan');
  const [previousTab, setPreviousTab] = useState<NavTab>('ringkasan');
  const [budgetSubTab, setBudgetSubTab] = useState<BudgetSubTab>('kategori');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [nfcOpen, setNfcOpen] = useState(false);
  const [latestNfcScan, setLatestNfcScan] = useState<NfcCardReadEvent | null>(null);
  const [latestNfcError, setLatestNfcError] = useState<string | null>(null);
  const [quickAddInitial, setQuickAddInitial] = useState<QuickAddInitial | undefined>(
    undefined
  );
  const [historyCategoryFilter, setHistoryCategoryFilter] = useState('');
  const [availableUpdate, setAvailableUpdate] = useState<UpdateCheckResult | null>(null);
  const [bannerDownloading, setBannerDownloading] = useState(false);
  const [bannerProgress, setBannerProgress] = useState<ApkDownloadProgress | null>(null);
  const tabSlideClass = useTabSlideClass(activeTab, TAB_ORDER);
  // Réka: the quick drop-down panel, and the full chat behind "Chat"
  const [rekaOpen, setRekaOpen] = useState(false);
  const [rekaOffer, setRekaOffer] = useState<RekaOffer | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [familyOpen, setFamilyOpen] = useState(false);
  // Asks Pengaturan to show one of its tabs (the family sheet leads to Cadangan)
  const [settingsTabRequest, setSettingsTabRequest] = useState<{ tab: SettingsTab; at: number } | null>(null);
  // A tab request is for one visit: later visits open on the default tab again
  useEffect(() => {
    if (activeTab !== 'pengaturan') setSettingsTabRequest(null);
  }, [activeTab]);
  const payments = usePaymentSuggestions(state.categories, state.settings.defaultExpenseCategoryId);
  const openPaymentOffer = (firstId?: string | null) => {
    const offer = payments.offerFor(firstId);
    if (!offer) return;
    setRekaOffer(offer);
    setRekaOpen(true);
  };
  const pull = usePullToOpen(
    !loading &&
      !loadError &&
      state.settings.onboardingCompleted &&
      activeTab !== 'pengaturan' &&
      !aiOpen &&
      !rekaOpen &&
      !quickAddOpen &&
      !familyOpen &&
      !nfcOpen,
    () => setRekaOpen(true)
  );

  // An offer belongs to one opening of the panel: every way of closing it drops the offer,
  // so saved drafts never come back on the next pull-down
  useEffect(() => {
    if (!rekaOpen) setRekaOffer(null);
  }, [rekaOpen]);

  // Opened by tapping RÉKA's "Catat?" notification: show that payment, ready to save.
  // Once the queue has loaded the tap is used up, even if nothing in it was a payment.
  useEffect(() => {
    if (!payments.launchId || !payments.loaded || loading || !state.settings.onboardingCompleted) return;
    if (payments.suggestions.length) openPaymentOffer(payments.launchId);
    payments.clearLaunch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payments.launchId, payments.loaded, payments.suggestions, loading, state.settings.onboardingCompleted]);

  useEffect(() => {
    if (!loading) dismissSplash();
  }, [loading]);

  // Pribadi <-> Keluarga: the books underneath change at once, so the content fades in
  // instead of snapping (opacity only; the pager track keeps its own transform)
  const lastModeRef = useRef(workspaceMode);
  useEffect(() => {
    if (lastModeRef.current === workspaceMode) return;
    lastModeRef.current = workspaceMode;
    const main = mainRef.current;
    if (!main || typeof main.animate !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    main.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }, [workspaceMode]);

  const activeMainIdx = Math.max(0, SWIPE_TABS.indexOf(activeTab));

  // Mount active tab + immediate left/right neighbors so 1:1 horizontal swipe always shows live content
  const visitedTabsRef = useRef<Set<NavTab>>(new Set(['ringkasan', 'anggaran']));
  visitedTabsRef.current.add(activeTab);
  if (activeTab !== 'pengaturan') {
    if (activeMainIdx > 0) visitedTabsRef.current.add(SWIPE_TABS[activeMainIdx - 1]);
    if (activeMainIdx < SWIPE_TABS.length - 1) visitedTabsRef.current.add(SWIPE_TABS[activeMainIdx + 1]);
  }

  // Smooth 1:1 live horizontal pager between main tabs, synced with BottomNav glass pill
  const shellRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const swipeTrackRef = useRef<HTMLDivElement>(null);
  const tabSwipeRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startTime: number;
    axis: 'x' | 'y' | null;
    dx: number;
    width: number;
  } | null>(null);
  const suppressTabClickRef = useRef(false);

  // Written on the nav pill itself: a custom property set higher up is inherited by the
  // whole app, and every finger move then restyled every element on the page.
  const syncPagerProgress = (progress: number, animate: boolean) => {
    const pill = shellRef.current?.querySelector<HTMLElement>('[data-pager-pill]');
    if (!pill) return;
    pill.style.setProperty('--pager-progress', String(progress));
    pill.style.setProperty('--pager-pill-transition', animate ? 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none');
  };

  useLayoutEffect(() => {
    if (activeTab === 'pengaturan') return;
    const track = swipeTrackRef.current;
    if (track) {
      track.style.transition = 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)';
      track.style.transform = `translate3d(-${activeMainIdx * 100}%, 0, 0)`;
    }
    syncPagerProgress(activeMainIdx, true);
  }, [activeTab, activeMainIdx]);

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
      width: Math.max(280, mainRef.current?.offsetWidth ?? window.innerWidth),
    };
  };

  const handleMainPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const s = tabSwipeRef.current;
    if (!s || s.pointerId !== e.pointerId) return;
    const dx = e.clientX - s.startX;
    const dy = e.clientY - s.startY;

    if (s.axis === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.35) {
        s.axis = 'x';
        suppressTabClickRef.current = true;
        scrollByTabRef.current[activeTab] = window.scrollY;
        alignInactiveTabs(window.scrollY);
        if (warmIdx !== activeMainIdx) setWarmIdx(activeMainIdx);
      } else {
        s.axis = 'y';
        tabSwipeRef.current = null;
        return;
      }
    }

    s.dx = dx;
    const hasTarget =
      (dx < 0 && activeMainIdx < SWIPE_TABS.length - 1) || (dx > 0 && activeMainIdx > 0);
    // 1:1 follow when neighbor exists, soft rubber-band at edges
    const visualDx = hasTarget ? dx : dx * 0.24;
    const clampedDx = Math.max(-s.width, Math.min(s.width, visualDx));

    const track = swipeTrackRef.current;
    if (track) {
      track.style.transition = 'none';
      track.style.transform = `translate3d(calc(-${activeMainIdx * 100}% + ${clampedDx}px), 0, 0)`;
    }

    const rawProgress = activeMainIdx - clampedDx / s.width;
    const clampedProgress = Math.max(0, Math.min(SWIPE_TABS.length - 1, rawProgress));
    syncPagerProgress(clampedProgress, false);
  };

  const handleMainPointerEnd = (e: React.PointerEvent<HTMLElement>) => {
    const s = tabSwipeRef.current;
    if (!s || s.pointerId !== e.pointerId) return;
    tabSwipeRef.current = null;
    if (s.axis !== 'x') return;

    const elapsed = Math.max(1, performance.now() - s.startTime);
    const velocity = Math.abs(s.dx) / elapsed;
    const threshold = Math.min(84, s.width * 0.22);
    const shouldSwitch = Math.abs(s.dx) >= threshold || (Math.abs(s.dx) >= 24 && velocity >= 0.32);

    if (shouldSwitch) {
      const nextIdx = s.dx < 0 ? activeMainIdx + 1 : activeMainIdx - 1;
      const nextTab = SWIPE_TABS[nextIdx];
      if (nextTab) {
        setActiveTab(nextTab);
        return;
      }
    }

    // Spring back smoothly to current tab
    const track = swipeTrackRef.current;
    if (track) {
      track.style.transition = 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)';
      track.style.transform = `translate3d(-${activeMainIdx * 100}%, 0, 0)`;
    }
    syncPagerProgress(activeMainIdx, true);
  };

  // Kept tabs share the window scroll, so each tab's position is saved and restored
  const scrollByTabRef = useRef<Partial<Record<NavTab, number>>>({});
  const lastTabRef = useRef<NavTab>(activeTab);
  const tabBoxRefs = useRef<Partial<Record<NavTab, HTMLDivElement | null>>>({});
  const tabInnerRefs = useRef<Partial<Record<NavTab, HTMLDivElement | null>>>({});

  // Side tabs are clipped to one screen at the top of the track. Shift each one so the
  // part on screen is what it showed when last open, level with the active tab, so a
  // swipe never peeks at an empty area when the active tab is scrolled down.
  const alignInactiveTabs = (scrollY: number) => {
    const main = mainRef.current;
    if (!main) return;
    const trackTop = main.getBoundingClientRect().top + scrollY;
    const shownTop = Math.max(0, scrollY - trackTop);
    for (const tab of SWIPE_TABS) {
      const box = tabBoxRefs.current[tab];
      const inner = tabInnerRefs.current[tab];
      if (!box || !inner) continue;
      if (tab === activeTab) {
        box.style.transform = '';
        inner.style.transform = '';
        continue;
      }
      const ownTop = Math.max(0, (scrollByTabRef.current[tab] ?? 0) - trackTop);
      box.style.transform = shownTop ? `translate3d(0, ${shownTop}px, 0)` : '';
      inner.style.transform = ownTop ? `translate3d(0, ${-ownTop}px, 0)` : '';
    }
  };

  useLayoutEffect(() => {
    const prev = lastTabRef.current;
    if (prev === activeTab) return;
    scrollByTabRef.current[prev] = window.scrollY;
    lastTabRef.current = activeTab;
    const nextScroll = scrollByTabRef.current[activeTab] ?? 0;
    window.scrollTo(0, nextScroll);
    alignInactiveTabs(nextScroll);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  // Side tabs are shown (so a swipe peeks at real content) only once a swipe has settled
  // and the app is idle: revealing them mid-animation made the slide stutter.
  const [warmIdx, setWarmIdx] = useState(-1);
  useEffect(() => {
    if (activeTab === 'pengaturan' || quickAddOpen) return;
    let idle = 0;
    const ric = (window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    });
    const t = window.setTimeout(() => {
      if (ric.requestIdleCallback) idle = ric.requestIdleCallback(() => setWarmIdx(activeMainIdx), { timeout: 800 });
      else setWarmIdx(activeMainIdx);
    }, 420);
    return () => {
      window.clearTimeout(t);
      if (idle && ric.cancelIdleCallback) ric.cancelIdleCallback(idle);
    };
  }, [activeTab, activeMainIdx, quickAddOpen]);

  const renderPagerTab = (tab: NavTab, screen: React.ReactNode) => {
    const isActive = activeTab === tab;
    const isMounted = visitedTabsRef.current.has(tab);
    const isWarmSide =
      warmIdx === activeMainIdx && Math.abs(SWIPE_TABS.indexOf(tab) - activeMainIdx) === 1;
    return (
      <div
        key={tab}
        ref={(el) => {
          tabBoxRefs.current[tab] = el;
        }}
        aria-hidden={!isActive}
        className="w-full shrink-0"
        style={
          isActive
            ? undefined
            : { maxHeight: '100dvh', overflow: 'hidden', pointerEvents: 'none' }
        }
      >
        <div
          ref={(el) => {
            tabInnerRefs.current[tab] = el;
          }}
        >
          {isMounted ? (
            <Activity mode={isActive || isWarmSide ? 'visible' : 'hidden'}>{screen}</Activity>
          ) : null}
        </div>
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

  // Global always-ready NFC listener: tapping an e-Money card anywhere in the app
  // (or launching the app via Android's NFC chooser) opens NfcReaderModal automatically.
  useEffect(() => {
    if (!supportsNativeNfc()) return;
    let active = true;
    let unsub: (() => void) | null = null;

    const attach = async () => {
      unsub = await subscribeNfcEvents(
        (ev) => {
          if (!active) return;
          setLatestNfcError(null);
          setLatestNfcScan({ ...ev });
          setNfcOpen(true);
        },
        (msg) => {
          if (!active) return;
          setLatestNfcError(msg);
          setNfcOpen(true);
        }
      );
      const pending = await consumePendingNfcRead();
      if (!active) return;
      if (pending.card) {
        setLatestNfcError(null);
        setLatestNfcScan({ ...pending.card });
        setNfcOpen(true);
      } else if (pending.error) {
        setLatestNfcError(pending.error);
        setNfcOpen(true);
      }
    };

    attach();
    return () => {
      active = false;
      unsub?.();
    };
  }, []);

  // Handle Android hardware back button gracefully
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const listener = CapApp.addListener('backButton', () => {
      if (quickAddOpen) {
        setQuickAddOpen(false);
      } else if (familyOpen) {
        setFamilyOpen(false);
      } else if (periodCloseMode) {
        dismissPeriodCloseSheet();
      } else if (aiOpen) {
        setAiOpen(false);
      } else if (rekaOpen) {
        setRekaOpen(false);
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
  }, [activeTab, previousTab, quickAddOpen, familyOpen, aiOpen, rekaOpen, periodCloseMode, dismissPeriodCloseSheet]);

  const handleOpenQuickAdd = (initial?: QuickAddInitial) => {
    setQuickAddInitial(initial);
    setQuickAddOpen(true);
    // Side tabs go back to hidden while the sheet is up: hidden tabs take the save's
    // re-render at idle priority instead of in the same frame as the sheet closing
    setWarmIdx(-1);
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
    <div
      ref={shellRef}
      className="app-canvas-bg"
    >
      <div className="relative z-10 mx-auto min-h-dvh w-full max-w-[480px]">
        <AppHeader
          title={TAB_TITLES[activeTab]}
          activeTab={activeTab}
          showPeriodSelector={activeTab !== 'pengaturan'}
          onOpenSettings={handleOpenSettings}
          onOpenFamily={() => setFamilyOpen(true)}
        />

        {/* Home: a clear "update needed" card with what changed, only on Ringkasan */}
        {payments.suggestions.length > 0 && activeTab === 'ringkasan' && !rekaOpen && (
          <div className="px-4 pb-3">
            <button
              type="button"
              onClick={() => openPaymentOffer()}
              className="pressable flex w-full items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left"
              style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-bold"
                style={{ backgroundColor: 'var(--warn-bg)', color: 'var(--warn-fg)' }}
              >
                {payments.suggestions.length}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-bold">Pembayaran belum dicatat</span>
                <span className="block truncate text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  Dari notifikasi {payments.suggestions.map((x) => x.app).filter((a, i, arr) => arr.indexOf(a) === i).join(', ')}
                </span>
              </span>
              <span className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
                Cek
              </span>
            </button>
          </div>
        )}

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
          className="overflow-x-hidden"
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
          {activeTab === 'pengaturan' ? (
            <div key="pengaturan" className={tabSlideClass}>
              <PengaturanScreen
                onBack={() => setActiveTab(previousTab)}
                onOpenFamily={() => setFamilyOpen(true)}
                tabRequest={settingsTabRequest}
              />
            </div>
          ) : (
            <div
              ref={swipeTrackRef}
              className="flex w-full items-start will-change-transform"
              style={{
                transform: `translate3d(-${activeMainIdx * 100}%, 0, 0)`,
              }}
            >
              {renderPagerTab(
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
              {renderPagerTab(
                'anggaran',
                <AnggaranScreen initialSubTab={budgetSubTab} onOpenQuickAdd={handleOpenQuickAdd} />
              )}
              {renderPagerTab('kalender', <KalenderScreen onOpenQuickAdd={handleOpenQuickAdd} />)}
              {renderPagerTab(
                'riwayat',
                <RiwayatScreen
                  initialCategoryFilter={historyCategoryFilter}
                  onClearInitialCategoryFilter={() => setHistoryCategoryFilter('')}
                  onOpenQuickAdd={handleOpenQuickAdd}
                />
              )}
            </div>
          )}
        </main>

        {/* Honest dismissible banner whenever opt-in sample data is loaded (References 4-7) */}
        {state.settings.isSampleMode && (
          <div
            className="pointer-events-none fixed left-0 z-20 px-[22px]"
            style={{
              bottom:
                activeTab === 'pengaturan'
                  ? 'calc(var(--safe-bottom) + 16px)'
                  : 'calc(var(--safe-bottom) + 92px)',
            }}
          >
            {/* Small and quiet: it says the numbers are samples without covering the screen */}
            <div
              className="pointer-events-auto flex items-center gap-3 rounded-full py-1 pl-3.5 pr-1"
              style={{ backgroundColor: 'var(--bg-surface-2)', border: '1px solid var(--line)' }}
            >
              <span className="text-[11.5px] font-semibold" style={{ color: 'var(--text-secondary)' }}>
                Data contoh
              </span>
              <button
                type="button"
                onClick={clearSamplePreview}
                aria-label="Matikan data contoh"
                className="pressable min-h-[32px] rounded-full px-3 text-[11.5px] font-bold"
                style={{ backgroundColor: 'var(--ink)', color: 'var(--on-ink)' }}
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

        <FamilySheet
          open={familyOpen}
          onClose={() => setFamilyOpen(false)}
          onOpenBackupSetup={() => {
            setSettingsTabRequest({ tab: 'cadangan', at: Date.now() });
            handleOpenSettings();
          }}
        />

        {/* "Tutup periode lalu" after a new salary, and "Sesuaikan saldo" any time */}
        <PeriodCloseSheet />

        {/* Pull down from the top and let go to call Réka */}
        <div ref={pull.pillRef} className="ai-pull-pill" aria-hidden="true">
          <div
            className="flex items-center gap-2 rounded-full border py-1.5 pl-1.5 pr-3.5 shadow-xl"
            style={{ backgroundColor: 'var(--nav-bg)', borderColor: 'var(--border-strong)' }}
          >
            <span className="relative flex h-8 w-8 items-center justify-center">
              <svg width="32" height="32" viewBox="0 0 34 34" className="absolute inset-0 -rotate-90">
                <circle cx="17" cy="17" r="15" fill="none" stroke="var(--border-strong)" strokeWidth="2.5" />
                <circle
                  ref={pull.ringRef}
                  cx="17"
                  cy="17"
                  r="15"
                  fill="none"
                  stroke="var(--info-fg)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeDasharray={pull.ringLength}
                  strokeDashoffset={pull.ringLength}
                />
              </svg>
              <span className="ai-pull-glyph flex">
                <RekaBuddy mood="idle" size={24} />
              </span>
            </span>
            <span ref={pull.labelRef} className="text-xs font-bold">
              Tarik buat panggil Réka
            </span>
          </div>
        </div>

        <RekaPanel
          open={rekaOpen}
          offer={rekaOffer}
          onClose={() => {
            setRekaOpen(false);
            setRekaOffer(null);
          }}
          onOpenChat={() => {
            setRekaOpen(false);
            setAiOpen(true);
          }}
          onEditDraft={(d) => {
            setRekaOpen(false);
            handleOpenQuickAdd({
              type: d.type,
              amount: d.amount,
              categoryId: d.categoryId,
              goalId: d.goalId,
              date: d.date,
              note: d.note,
            });
          }}
        />

        <AiAssistantScreen
          open={aiOpen}
          onClose={() => setAiOpen(false)}
          onEditDraft={(d) => {
            setAiOpen(false);
            handleOpenQuickAdd({
              type: d.type,
              amount: d.amount,
              categoryId: d.categoryId,
              goalId: d.goalId,
              date: d.date,
              note: d.note,
            });
          }}
        />

        <NfcReaderModal
          open={nfcOpen}
          latestScan={latestNfcScan}
          latestError={latestNfcError}
          onClose={() => {
            setNfcOpen(false);
            setLatestNfcError(null);
          }}
          onRecordExpense={(amount, note) => {
            handleOpenQuickAdd({
              type: 'expense',
              amount,
              categoryId: 'cat_transport',
              note,
            });
          }}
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
