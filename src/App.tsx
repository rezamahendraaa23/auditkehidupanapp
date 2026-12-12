import React, { useEffect, useState } from 'react';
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
import { BrandMark } from './components/icons/Icons';
import { checkForAppUpdate, type UpdateCheckResult } from './version';
import { useTabSlideClass } from './components/common/useTabSlide';

const TAB_ORDER: readonly NavTab[] = ['ringkasan', 'anggaran', 'kalender', 'riwayat', 'pengaturan'];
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
    toast,
    showToast,
    dismissToast,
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
      <div className="app-canvas-bg flex min-h-full flex-col items-center justify-center px-6 py-24 text-center">
        <BrandMark size={64} />
        <p className="mt-4 font-display text-base font-semibold">
          Memuat data lokal Audit Kehidupan...
        </p>
        <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
          Membaca catatan transaksi offline dari penyimpanan perangkat.
        </p>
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

        {availableUpdate && availableUpdate.downloadUrl && activeTab !== 'pengaturan' && (
          <div className="px-4 pb-3">
            <div
              className="overflow-hidden rounded-2xl border text-xs"
              style={{
                backgroundColor: 'var(--safe-bg)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--safe-fg)',
              }}
            >
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="truncate font-semibold">
                    {bannerDownloading
                      ? bannerProgress && bannerProgress.percent >= 0
                        ? `Mengunduh v${availableUpdate.latestVersion} (${bannerProgress.percent}%)`
                        : `Mengunduh v${availableUpdate.latestVersion}...`
                      : `Update v${availableUpdate.latestVersion} tersedia`}
                  </div>
                  {bannerDownloading && bannerProgress && bannerProgress.totalBytes > 0 && (
                    <div className="text-[10.5px] opacity-80">
                      {(bannerProgress.downloadedBytes / 1024 / 1024).toFixed(1)} MB /{' '}
                      {(bannerProgress.totalBytes / 1024 / 1024).toFixed(1)} MB
                    </div>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={bannerDownloading}
                    onClick={handleBannerInstallUpdate}
                    className="pressable rounded-full bg-white px-3 py-1 text-[11px] font-bold text-zinc-950 disabled:opacity-70"
                  >
                    {bannerDownloading
                      ? 'Mengunduh...'
                      : supportsInAppApkInstall()
                        ? 'Pasang'
                        : 'Unduh APK'}
                  </button>
                  {!bannerDownloading && (
                    <button
                      type="button"
                      onClick={() => setAvailableUpdate(null)}
                      aria-label="Tutup pemberitahuan update"
                      className="px-1.5 text-xs font-bold"
                    >
                      ×
                    </button>
                  )}
                </div>
              </div>
              {bannerDownloading && (
                <div className="h-1 w-full bg-black/15">
                  <div
                    className="h-full bg-current transition-all duration-150"
                    style={{
                      width: `${
                        bannerProgress && bannerProgress.percent >= 0
                          ? Math.min(100, Math.max(4, bannerProgress.percent))
                          : 35
                      }%`,
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        <main id="main-content" className="overflow-x-clip">
          <div key={activeTab} className={tabSlideClass}>
          {activeTab === 'ringkasan' && (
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

          {activeTab === 'anggaran' && (
            <AnggaranScreen
              initialSubTab={budgetSubTab}
              onOpenQuickAdd={handleOpenQuickAdd}
            />
          )}

          {activeTab === 'kalender' && (
            <KalenderScreen onOpenQuickAdd={handleOpenQuickAdd} />
          )}

          {activeTab === 'riwayat' && (
            <RiwayatScreen
              initialCategoryFilter={historyCategoryFilter}
              onClearInitialCategoryFilter={() => setHistoryCategoryFilter('')}
              onOpenQuickAdd={handleOpenQuickAdd}
            />
          )}

          {activeTab === 'pengaturan' && (
            <PengaturanScreen onBack={() => setActiveTab(previousTab)} />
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
              className="pointer-events-auto flex w-full max-w-[360px] items-center justify-between gap-2 rounded-full border px-4 py-2 shadow-xl backdrop-blur-md"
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
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed inset-x-0 top-3 z-50 flex justify-center px-4"
            style={{ paddingTop: 'var(--safe-top)' }}
          >
            <button
              type="button"
              onClick={dismissToast}
              className="animate-sheet max-w-[350px] rounded-2xl border px-4 py-2.5 text-left text-xs font-semibold shadow-2xl"
              style={{
                backgroundColor:
                  toast.tone === 'danger'
                    ? 'var(--danger-bg)'
                    : toast.tone === 'success'
                      ? 'var(--safe-bg)'
                      : 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
                color:
                  toast.tone === 'danger'
                    ? 'var(--danger-fg)'
                    : toast.tone === 'success'
                      ? 'var(--safe-fg)'
                      : 'var(--text-primary)',
              }}
            >
              {toast.text}
            </button>
          </div>
        )}

        {activeTab !== 'pengaturan' && (
          <BottomNav
            activeTab={activeTab}
            onSelectTab={(tab) => setActiveTab(tab)}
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
