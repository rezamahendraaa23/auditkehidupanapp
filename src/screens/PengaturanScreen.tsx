import React, { useMemo, useRef, useState } from 'react';
import {
  buildHolidayMap,
  getAdjustedPaydayForMonth,
} from '../engine/payday';
import { syncIndonesiaHolidays } from '../engine/holidayApi';
import { buildPeriodCsv, triggerFileDownload } from '../engine/csv';
import { formatFullDateId, formatMediumDateId, parseIsoDate } from '../engine/date';
import {
  APP_VERSION,
  checkForAppUpdate,
  GITHUB_RELEASES_PAGE,
  type UpdateCheckResult,
} from '../version';
import { useAppStore } from '../store/useAppStore';
import type { Category, PaydayHolidayPolicy } from '../types/finance';
import { AppIcon, BrandMark } from '../components/icons/Icons';
import { AppsScriptGuidePanel } from '../components/common/AppsScriptGuidePanel';
import { CategoryEditorModal } from '../components/modals/CategoryEditorModal';
import { ConfirmDialog } from '../components/modals/ConfirmDialog';

type SettingsTab = 'umum' | 'siklus' | 'cadangan' | 'libur';

interface PengaturanScreenProps {
  onBack: () => void;
}

const SETTINGS_TABS: Array<{
  id: SettingsTab;
  label: string;
  icon: 'settings' | 'wallet-budget' | 'sync' | 'calendar';
}> = [
  { id: 'umum', label: 'Umum', icon: 'settings' },
  { id: 'siklus', label: 'Siklus', icon: 'wallet-budget' },
  { id: 'cadangan', label: 'Cadangan', icon: 'sync' },
  { id: 'libur', label: 'Libur', icon: 'calendar' },
];

export const PengaturanScreen: React.FC<PengaturanScreenProps> = ({ onBack }) => {
  const {
    state,
    todayIso,
    selectedSummary,
    syncState,
    updateSettings,
    toggleTheme,
    togglePrivacy,
    toggleCategoryActive,
    setDefaultExpenseCategory,
    addCustomHoliday,
    removeHoliday,
    mergeSyncedHolidays,
    reopenOnboarding,
    enableSamplePreview,
    clearSamplePreview,
    syncPushNow,
    syncPullNow,
    exportLocalJson,
    importLocalJson,
    showToast,
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<SettingsTab>('umum');
  const [endpointUrl, setEndpointUrl] = useState(state.settings.syncEndpointUrl);
  const [syncKey, setSyncKey] = useState(state.settings.syncKey);
  const [showKey, setShowKey] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [showAppsScriptGuide, setShowAppsScriptGuide] = useState(false);

  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayName, setNewHolidayName] = useState('');
  const [holidayYearFilter, setHolidayYearFilter] = useState(
    todayIso.slice(0, 4)
  );
  const [holidayApiKey, setHolidayApiKey] = useState(
    state.settings.holidayApiKey || ''
  );
  const [showHolidayKey, setShowHolidayKey] = useState(false);
  const [holidaySyncBusy, setHolidaySyncBusy] = useState(false);
  const [holidaySyncFeedback, setHolidaySyncFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [newQuickNote, setNewQuickNote] = useState('');
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [defaultCatKind, setDefaultCatKind] = useState<'expense' | 'income'>('expense');
  const [catFilterKind, setCatFilterKind] = useState<'expense' | 'income'>('expense');
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    const res = await checkForAppUpdate();
    setUpdateInfo(res);
    setCheckingUpdate(false);
    showToast(
      res.message,
      res.status === 'update-available'
        ? 'success'
        : res.status === 'error'
          ? 'danger'
          : 'neutral'
    );
  };

  const expenseCategories = useMemo(
    () =>
      state.categories
        .filter((c) => c.kind === 'expense' && !c.deletedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [state.categories]
  );

  const manageableCategories = useMemo(
    () =>
      state.categories
        .filter((c) => c.kind === catFilterKind)
        .sort((a, b) => {
          const aOff = a.deletedAt ? 1 : 0;
          const bOff = b.deletedAt ? 1 : 0;
          if (aOff !== bOff) return aOff - bOff;
          return a.sortOrder - b.sortOrder;
        }),
    [state.categories, catFilterKind]
  );

  // Live preview of next 3 adjusted default payday dates
  const upcomingPaydays = useMemo(() => {
    const holidayMap = buildHolidayMap(state.holidays);
    const refDt = parseIsoDate(todayIso);
    const items = [];
    for (let i = 0; i < 3; i += 1) {
      const dt = new Date(refDt.getFullYear(), refDt.getMonth() + i, 1);
      items.push(
        getAdjustedPaydayForMonth(
          dt.getFullYear(),
          dt.getMonth(),
          state.settings.defaultPayday,
          holidayMap,
          state.settings.paydayHolidayPolicy
        )
      );
    }
    return items;
  }, [
    state.holidays,
    state.settings.defaultPayday,
    state.settings.paydayHolidayPolicy,
    todayIso,
  ]);

  const visibleHolidays = useMemo(
    () =>
      state.holidays
        .filter((h) => !h.deletedAt && h.date.startsWith(holidayYearFilter))
        .sort((a, b) => a.date.localeCompare(b.date)),
    [state.holidays, holidayYearFilter]
  );

  const handleCopyDashboardLink = async () => {
    const cleanUrl = endpointUrl.trim();
    if (!cleanUrl) {
      showToast('Isi URL Web App Apps Script terlebih dahulu.', 'danger');
      return;
    }
    try {
      await navigator.clipboard.writeText(cleanUrl);
      showToast('Link Dashboard Web berhasil disalin.', 'success');
    } catch {
      showToast('Gagal menyalin otomatis. Salin manual dari kolom URL di bawah.', 'neutral');
    }
  };

  const handleSaveCredentials = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings(
      {
        syncEndpointUrl: endpointUrl.trim(),
        syncKey: syncKey.trim(),
      },
      false
    );
    setSyncFeedback({
      ok: true,
      text: 'Pengaturan koneksi disimpan di HP saja (tidak tertanam di kode aplikasi).',
    });
    showToast('Kredensial cadangan disimpan secara lokal.', 'success');
  };

  const handlePushNow = async () => {
    if (
      endpointUrl.trim() !== state.settings.syncEndpointUrl ||
      syncKey.trim() !== state.settings.syncKey
    ) {
      updateSettings(
        { syncEndpointUrl: endpointUrl.trim(), syncKey: syncKey.trim() },
        false
      );
    }
    setSyncBusy(true);
    setSyncFeedback(null);
    const res = await syncPushNow();
    setSyncBusy(false);
    setSyncFeedback({ ok: res.ok, text: res.message });
    showToast(res.message, res.ok ? 'success' : 'danger');
  };

  const handlePullNow = async (replaceLocal: boolean) => {
    setSyncBusy(true);
    setSyncFeedback(null);
    const res = await syncPullNow(replaceLocal);
    setSyncBusy(false);
    setSyncFeedback({ ok: res.ok, text: res.message });
    showToast(res.message, res.ok ? 'success' : 'danger');
  };

  const handleExportJson = () => {
    const json = exportLocalJson();
    triggerFileDownload(
      `audit-kehidupan-cadangan-${todayIso}.json`,
      json,
      'application/json;charset=utf-8;'
    );
    showToast('File cadangan JSON berhasil diunduh.', 'success');
  };

  const handleExportCsv = () => {
    if (!selectedSummary) return;
    const csv = buildPeriodCsv(
      selectedSummary.period,
      selectedSummary.transactions,
      state.categories,
      state.savingsGoals
    );
    triggerFileDownload(
      `audit-kehidupan-periode-${selectedSummary.period.startDate}.csv`,
      csv,
      'text/csv;charset=utf-8;'
    );
    showToast('Laporan CSV periode berhasil diunduh.', 'success');
  };

  const handleImportJsonFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importLocalJson(String(reader.result || ''), false);
      showToast(res.message, res.ok ? 'success' : 'danger');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleAddQuickNote = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newQuickNote.trim();
    if (!clean) return;
    if (state.settings.quickNotes.includes(clean)) {
      setNewQuickNote('');
      return;
    }
    updateSettings({ quickNotes: [...state.settings.quickNotes, clean] });
    setNewQuickNote('');
  };

  const handleAddHoliday = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newHolidayDate || !newHolidayName.trim()) return;
    addCustomHoliday(newHolidayDate, newHolidayName);
    setHolidayYearFilter(newHolidayDate.slice(0, 4));
    setNewHolidayDate('');
    setNewHolidayName('');
  };

  const handleSaveHolidayApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({ holidayApiKey: holidayApiKey.trim() }, false);
    setHolidaySyncFeedback({
      ok: true,
      text: 'API Key apiindonesia.id disimpan lokal di perangkat (tidak ikut dicadangkan).',
    });
    showToast('API Key hari libur disimpan secara lokal.', 'success');
  };

  const handleSyncHolidaysApi = async () => {
    const cleanKey = holidayApiKey.trim();
    if (cleanKey !== state.settings.holidayApiKey) {
      updateSettings({ holidayApiKey: cleanKey }, false);
    }
    const targetYear = Number(holidayYearFilter) || Number(todayIso.slice(0, 4));
    setHolidaySyncBusy(true);
    setHolidaySyncFeedback(null);
    const res = await syncIndonesiaHolidays({
      year: targetYear,
      apiKey: cleanKey,
      includeJointLeave: state.settings.includeJointLeave,
      syncEndpointUrl: state.settings.syncEndpointUrl,
      syncKey: state.settings.syncKey,
    });
    setHolidaySyncBusy(false);
    if (res.ok && res.holidays.length > 0) {
      mergeSyncedHolidays(res.holidays, targetYear);
    }
    setHolidaySyncFeedback({ ok: res.ok, text: res.message });
    showToast(res.message, res.ok ? 'success' : 'danger');
  };

  return (
    <div className="space-y-3.5 px-4 pb-28">
      {/* Compact Brand Header */}
      <div
        className="flex items-center justify-between gap-3 rounded-[20px] border px-3.5 py-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex min-w-0 items-center gap-3">
          <BrandMark size={38} />
          <div className="min-w-0">
            <div className="truncate font-display text-sm font-bold">
              Audit Kehidupan
            </div>
            <div className="truncate text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Versi v{APP_VERSION} · Offline-first di HP
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="pressable min-h-[40px] shrink-0 rounded-xl border px-3.5 text-xs font-semibold"
          style={{
            backgroundColor: 'var(--bg-surface-2)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          Kembali
        </button>
      </div>

      {/* 4-Category Segmented Navigation Hub (eliminates endless vertical scrolling) */}
      <div
        role="tablist"
        aria-label="Kategori Pengaturan"
        className="grid grid-cols-4 gap-1.5 rounded-[20px] border p-1.5"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {SETTINGS_TABS.map((tab) => {
          const active = activeTab === tab.id;
          const showSyncDot =
            tab.id === 'cadangan' &&
            (syncState.status === 'synced' || syncState.status === 'error');
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className="pressable relative flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-[14px] px-1 text-[11px] font-bold transition-colors"
              style={
                active
                  ? {
                      backgroundColor: 'var(--fab-bg)',
                      color: 'var(--fab-fg)',
                    }
                  : {
                      backgroundColor: 'transparent',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              <AppIcon name={tab.icon} size={17} filled={active} />
              <span>{tab.label}</span>
              {showSyncDot && (
                <span
                  aria-hidden="true"
                  className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full"
                  style={{
                    backgroundColor:
                      syncState.status === 'synced'
                        ? 'var(--safe-fg)'
                        : 'var(--danger-fg)',
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: UMUM (Tampilan, Privasi, Pembaruan APK, Onboarding & Demo) */}
      {activeTab === 'umum' && (
        <div key="tab-umum" className="tab-panel-enter space-y-3.5">
          <section
            className="space-y-3 rounded-[22px] border p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <h2 className="font-display text-sm font-bold">Tampilan & Privasi</h2>

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold">Tema Aplikasi</div>
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {state.settings.theme === 'dark'
                    ? 'Mode Gelap Obsidian aktif'
                    : 'Mode Terang Bersih aktif'}
                </div>
              </div>
              <button
                type="button"
                onClick={toggleTheme}
                className="pressable flex min-h-[42px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <AppIcon
                  name={state.settings.theme === 'dark' ? 'sun' : 'moon'}
                  size={15}
                />
                <span>
                  {state.settings.theme === 'dark' ? 'Ganti Terang' : 'Ganti Gelap'}
                </span>
              </button>
            </div>

            <div
              className="flex items-center justify-between gap-3 border-t pt-3"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <div className="text-sm font-semibold">Mode Privasi Nominal</div>
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Samarkan seluruh angka Rupiah di layar
                </div>
              </div>
              <button
                type="button"
                onClick={togglePrivacy}
                aria-pressed={state.settings.privacyHidden}
                className="pressable min-h-[42px] rounded-xl border px-3.5 text-xs font-semibold"
                style={{
                  backgroundColor: state.settings.privacyHidden
                    ? 'var(--fab-bg)'
                    : 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: state.settings.privacyHidden
                    ? 'var(--fab-fg)'
                    : 'var(--text-primary)',
                }}
              >
                {state.settings.privacyHidden ? 'Aktif' : 'Nonaktif'}
              </button>
            </div>
          </section>

          <section
            className="space-y-3 rounded-[22px] border p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold">
                  Pembaruan Aplikasi
                </h2>
                <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                  Terpasang <strong>v{APP_VERSION}</strong> · Update langsung via GitHub Releases tanpa menghapus data HP.
                </p>
              </div>
              <a
                href={GITHUB_RELEASES_PAGE}
                target="_blank"
                rel="noreferrer"
                className="pressable shrink-0 rounded-xl border px-3 py-1.5 text-[11px] font-semibold"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                GitHub
              </a>
            </div>

            <button
              type="button"
              disabled={checkingUpdate}
              onClick={handleCheckUpdate}
              className="pressable flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border text-xs font-bold disabled:opacity-60"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <AppIcon name="sync" size={15} />
              <span>
                {checkingUpdate ? 'Memeriksa pembaruan...' : 'Cek Pembaruan Sekarang'}
              </span>
            </button>

            {updateInfo && (
              <div
                role="status"
                className="space-y-2 rounded-2xl border p-3 text-xs"
                style={{
                  backgroundColor:
                    updateInfo.status === 'update-available'
                      ? 'var(--safe-bg)'
                      : updateInfo.status === 'error'
                        ? 'var(--danger-bg)'
                        : 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color:
                    updateInfo.status === 'update-available'
                      ? 'var(--safe-fg)'
                      : updateInfo.status === 'error'
                        ? 'var(--danger-fg)'
                        : 'var(--text-primary)',
                }}
              >
                <div className="font-bold">{updateInfo.message}</div>
                {updateInfo.releaseNotes && (
                  <p
                    className="whitespace-pre-line text-[11px] leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {updateInfo.releaseNotes.slice(0, 260)}
                  </p>
                )}
                {updateInfo.status === 'update-available' && updateInfo.downloadUrl && (
                  <a
                    href={updateInfo.downloadUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="pressable flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl text-xs font-bold"
                    style={{
                      backgroundColor: 'var(--fab-bg)',
                      color: 'var(--fab-fg)',
                    }}
                  >
                    <AppIcon name="download" size={15} />
                    <span>
                      Unduh & Pasang v{updateInfo.latestVersion}
                      {updateInfo.apkSizeBytes
                        ? ` (${(updateInfo.apkSizeBytes / 1024 / 1024).toFixed(1)} MB)`
                        : ''}
                    </span>
                  </a>
                )}
              </div>
            )}
          </section>

          <section
            className="space-y-3 rounded-[22px] border p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <h2 className="font-display text-sm font-bold">Panduan & Uji Coba</h2>

            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold">Pengaturan Awal (Onboarding)</div>
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Ubah ulang tanggal gajian, kategori & backup via wizard
                </div>
              </div>
              <button
                type="button"
                onClick={reopenOnboarding}
                className="pressable min-h-[42px] shrink-0 rounded-xl border px-3.5 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                Buka Ulang
              </button>
            </div>

            <div
              className="flex items-center justify-between gap-3 border-t pt-3"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div>
                <div className="text-sm font-semibold">Pratinjau Data Contoh</div>
                <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {state.settings.isSampleMode
                    ? 'Aktif. Hapus kapan saja untuk mencatat data asli.'
                    : 'Muat 2 periode simulasi untuk mencoba grafik & saran.'}
                </div>
              </div>
              <button
                type="button"
                onClick={
                  state.settings.isSampleMode
                    ? clearSamplePreview
                    : enableSamplePreview
                }
                className="pressable min-h-[42px] shrink-0 rounded-xl border px-3.5 text-xs font-semibold"
                style={{
                  backgroundColor: state.settings.isSampleMode
                    ? 'var(--danger-bg)'
                    : 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: state.settings.isSampleMode
                    ? 'var(--danger-fg)'
                    : 'var(--text-primary)',
                }}
              >
                {state.settings.isSampleMode ? 'Hapus Contoh' : 'Muat Contoh'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: SIKLUS (Gajian, Target Tabungan, Kategori Bawaan, Catatan Cepat) */}
      {activeTab === 'siklus' && (
        <div key="tab-siklus" className="tab-panel-enter space-y-3.5">
          <section
            className="space-y-3.5 rounded-[22px] border p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <h2 className="font-display text-sm font-bold">
              Aturan Gajian & Target Tabungan
            </h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="default-payday"
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Tanggal Gajian
                </label>
                <input
                  id="default-payday"
                  type="number"
                  min="1"
                  max="28"
                  value={state.settings.defaultPayday}
                  onChange={(e) => {
                    const v = Math.min(28, Math.max(1, Number(e.target.value) || 28));
                    updateSettings({ defaultPayday: v });
                  }}
                  className="num-tabular min-h-[44px] w-full rounded-xl border px-3 text-sm font-bold"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div>
                <label
                  htmlFor="savings-target-pct"
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Target Tabungan (%)
                </label>
                <input
                  id="savings-target-pct"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="100"
                  step="any"
                  value={state.settings.savingsTargetPercent}
                  onChange={(e) => {
                    const v = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                    updateSettings({ savingsTargetPercent: v });
                  }}
                  className="num-tabular min-h-[44px] w-full rounded-xl border px-3 text-sm font-bold"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="payday-holiday-policy"
                className="mb-1.5 block text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Jika Tanggal Gajian Jatuh di Libur / Akhir Pekan
              </label>
              <select
                id="payday-holiday-policy"
                value={state.settings.paydayHolidayPolicy}
                onChange={(e) =>
                  updateSettings({
                    paydayHolidayPolicy: e.target.value as PaydayHolidayPolicy,
                  })
                }
                className="min-h-[44px] w-full rounded-xl border px-3 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="previous_workday">
                  Mundur ke hari kerja sebelumnya (Bawaan)
                </option>
                <option value="next_workday">Maju ke hari kerja berikutnya</option>
                <option value="exact">Tetap di tanggal tersebut (tanpa geser)</option>
              </select>
            </div>

            <div>
              <div
                className="mb-1.5 text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Dasar Hitung Target Persen Tabungan
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'all_income', label: 'Semua Pemasukan' },
                    { id: 'salary_only', label: 'Khusus Gaji Saja' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateSettings({ savingsTargetBase: opt.id })}
                    className="pressable min-h-[42px] rounded-xl border px-3 text-xs font-semibold"
                    style={
                      state.settings.savingsTargetBase === opt.id
                        ? {
                            backgroundColor: 'var(--fab-bg)',
                            borderColor: 'var(--fab-bg)',
                            color: 'var(--fab-fg)',
                          }
                        : {
                            backgroundColor: 'var(--bg-surface-2)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div
              className="rounded-2xl border p-3"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Pratinjau 3 Gajian Terdekat
              </div>
              <div className="mt-2 space-y-1.5 text-xs">
                {upcomingPaydays.map((p) => (
                  <div
                    key={p.nominalDate}
                    className="flex flex-wrap items-center justify-between gap-1"
                  >
                    <span className="font-semibold">
                      {formatFullDateId(p.effectiveDate)}
                    </span>
                    <span
                      style={{
                        color: p.adjusted ? 'var(--warn-fg)' : 'var(--safe-fg)',
                      }}
                    >
                      {p.adjusted ? p.reason : 'Hari kerja normal'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section
            className="space-y-3 rounded-[22px] border p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold">
                  Kelola Kategori (Tambah & ON/OFF)
                </h2>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Nonaktifkan kategori yang tidak dipakai tanpa menghapus riwayat transaksi lama.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingCat(null);
                  setDefaultCatKind(catFilterKind);
                  setCatModalOpen(true);
                }}
                className="pressable flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl px-3 text-xs font-bold"
                style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
              >
                <AppIcon name="plus" size={14} />
                <span>Baru</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'expense', label: 'Pengeluaran' },
                  { id: 'income', label: 'Pemasukan' },
                ] as const
              ).map((k) => {
                const active = catFilterKind === k.id;
                return (
                  <button
                    key={k.id}
                    type="button"
                    onClick={() => setCatFilterKind(k.id)}
                    className="pressable min-h-[36px] rounded-xl border text-xs font-semibold"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--fab-bg)',
                            borderColor: 'var(--fab-bg)',
                            color: 'var(--fab-fg)',
                          }
                        : {
                            backgroundColor: 'var(--bg-surface-2)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    {k.label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-1.5">
              {manageableCategories.map((cat) => {
                const isActive = !cat.deletedAt;
                const locked = cat.isSalaryTrigger && isActive;
                return (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border px-3 py-2"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      opacity: isActive ? 1 : 0.62,
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
                        style={{ backgroundColor: cat.color }}
                      >
                        <AppIcon name={cat.icon} size={15} />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold">
                          {cat.name}
                        </div>
                        <div
                          className="truncate text-[10.5px]"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {cat.isSalaryTrigger
                            ? 'Wajib · Penanda mulai periode'
                            : !isActive
                              ? 'Nonaktif (tersembunyi di input)'
                              : cat.budgetType === 'percentage'
                                ? `${cat.budgetValue}% · ${
                                    cat.percentageBase === 'salary_only'
                                      ? 'Gaji'
                                      : 'Semua masuk'
                                  }`
                                : cat.budgetType === 'fixed'
                                  ? `Batas Rp${cat.budgetValue.toLocaleString('id-ID')}`
                                  : 'Bebas tanpa batas'}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCat(cat);
                          setDefaultCatKind(cat.kind);
                          setCatModalOpen(true);
                        }}
                        className="pressable min-h-[34px] rounded-lg border px-2.5 text-[11px] font-semibold"
                        style={{
                          backgroundColor: 'var(--bg-surface-2)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        Atur
                      </button>
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => toggleCategoryActive(cat.id)}
                        className="pressable min-h-[34px] rounded-lg px-2.5 text-[11px] font-bold disabled:opacity-50"
                        style={
                          isActive
                            ? {
                                backgroundColor: 'var(--safe-bg)',
                                color: 'var(--safe-fg)',
                              }
                            : {
                                backgroundColor: 'var(--bg-surface-2)',
                                color: 'var(--text-secondary)',
                              }
                        }
                      >
                        {locked ? 'Wajib' : isActive ? 'Aktif' : 'Off'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section
            className="space-y-3.5 rounded-[22px] border p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <h2 className="font-display text-sm font-bold">
              Input Cepat & Catatan Favorit
            </h2>

            <div>
              <label
                htmlFor="default-expense-cat"
                className="mb-1.5 block text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Kategori Bawaan saat Tambah Pengeluaran
              </label>
              <select
                id="default-expense-cat"
                value={state.settings.defaultExpenseCategoryId}
                onChange={(e) => setDefaultExpenseCategory(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border px-3 text-sm font-medium"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                {expenseCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div
                className="mb-2 text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Chip Catatan Cepat
              </div>
              <div className="flex flex-wrap gap-1.5">
                {state.settings.quickNotes.map((qn) => (
                  <span
                    key={qn}
                    className="inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <span>{qn}</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateSettings({
                          quickNotes: state.settings.quickNotes.filter((x) => x !== qn),
                        })
                      }
                      aria-label={`Hapus catatan cepat ${qn}`}
                      className="ml-0.5 flex h-5 w-5 items-center justify-center rounded-full"
                    >
                      <AppIcon name="close" size={12} />
                    </button>
                  </span>
                ))}
              </div>
              <form onSubmit={handleAddQuickNote} className="mt-2.5 flex gap-2">
                <label htmlFor="add-quick-note" className="sr-only">
                  Tambah catatan cepat baru
                </label>
                <input
                  id="add-quick-note"
                  type="text"
                  value={newQuickNote}
                  onChange={(e) => setNewQuickNote(e.target.value)}
                  placeholder="Tambah chip (misal: Tol, Laundry)"
                  className="min-h-[42px] flex-1 rounded-xl border px-3 text-xs"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="submit"
                  className="pressable min-h-[42px] rounded-xl px-4 text-xs font-bold"
                  style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                >
                  Tambah
                </button>
              </form>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: CADANGAN (Google Sheet Sync, Paket Apps Script, Ekspor JSON & CSV) */}
      {activeTab === 'cadangan' && (
        <div key="tab-cadangan" className="tab-panel-enter space-y-3.5">
          <section
            className="space-y-3 rounded-[22px] border p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold">
                  Google Sheet (Apps Script)
                </h2>
                <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Anti-duplikat berdasarkan ID unik. Rahasia disimpan lokal di HP saja.
                </p>
              </div>
              <span
                className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold"
                style={{
                  backgroundColor:
                    syncState.status === 'synced'
                      ? 'var(--safe-bg)'
                      : syncState.status === 'error'
                        ? 'var(--danger-bg)'
                        : 'var(--bg-surface-2)',
                  color:
                    syncState.status === 'synced'
                      ? 'var(--safe-fg)'
                      : syncState.status === 'error'
                        ? 'var(--danger-fg)'
                        : 'var(--text-secondary)',
                }}
              >
                {syncState.label}
              </span>
            </div>

            {state.settings.lastSyncedAt && (
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Cadangan terakhir:{' '}
                <strong>
                  {new Date(state.settings.lastSyncedAt).toLocaleString('id-ID')}
                </strong>
              </div>
            )}

            <form onSubmit={handleSaveCredentials} className="space-y-2.5">
              <div>
                <label
                  htmlFor="sync-url"
                  className="mb-1 block text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  URL Web App Google Apps Script
                </label>
                <input
                  id="sync-url"
                  type="url"
                  value={endpointUrl}
                  onChange={(e) => setEndpointUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="min-h-[44px] w-full rounded-xl border px-3 text-xs"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>

              <div>
                <label
                  htmlFor="sync-key"
                  className="mb-1 block text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Kunci Sinkronisasi (SYNC_KEY dari Dashboard Web)
                </label>
                <div className="flex gap-2">
                  <input
                    id="sync-key"
                    type={showKey ? 'text' : 'password'}
                    value={syncKey}
                    onChange={(e) => setSyncKey(e.target.value)}
                    placeholder="Tempel SYNC_KEY pribadimu"
                    className="min-h-[44px] flex-1 rounded-xl border px-3 text-xs"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? 'Sembunyikan kunci' : 'Lihat kunci'}
                    className="pressable flex h-[44px] w-[44px] items-center justify-center rounded-xl border"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <AppIcon name={showKey ? 'eye-off' : 'eye'} size={16} />
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={state.settings.autoSyncEnabled}
                    onChange={(e) =>
                      updateSettings({ autoSyncEnabled: e.target.checked }, false)
                    }
                    className="h-4 w-4 accent-emerald-600"
                  />
                  <span>Auto-Sync saat online</span>
                </label>
                <button
                  type="submit"
                  className="pressable min-h-[38px] rounded-xl border px-3 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Simpan
                </button>
              </div>
            </form>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={syncBusy}
                onClick={handlePushNow}
                className="pressable flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold disabled:opacity-60"
                style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
              >
                <AppIcon name="upload" size={15} />
                <span>{syncBusy ? 'Proses...' : 'Cadangkan'}</span>
              </button>

              <button
                type="button"
                disabled={syncBusy}
                onClick={() => handlePullNow(false)}
                className="pressable flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <AppIcon name="download" size={15} />
                <span>Gabung Sheet</span>
              </button>
            </div>

            {/* Direct Open / Copy Web Dashboard Link */}
            <div
              className="grid grid-cols-2 gap-2 border-t pt-2.5"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {endpointUrl.trim() ? (
                <a
                  href={endpointUrl.trim()}
                  target="_blank"
                  rel="noreferrer"
                  className="pressable flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--safe-bg)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--safe-fg)',
                  }}
                >
                  <AppIcon name="summary" size={14} />
                  <span>Buka Dashboard</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold opacity-50"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <AppIcon name="summary" size={14} />
                  <span>Buka Dashboard</span>
                </button>
              )}

              <button
                type="button"
                disabled={!endpointUrl.trim()}
                onClick={handleCopyDashboardLink}
                className="pressable flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <AppIcon name="check" size={14} />
                <span>Salin Link</span>
              </button>
            </div>

            <button
              type="button"
              disabled={syncBusy}
              onClick={() => setConfirmReplaceOpen(true)}
              className="pressable min-h-[40px] w-full rounded-xl border text-xs font-semibold"
              style={{
                backgroundColor: 'transparent',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              Pulihkan Penuh dari Sheet (Ganti Data HP)
            </button>

            {syncFeedback && (
              <div
                role="status"
                className="rounded-xl px-3 py-2 text-xs font-medium"
                style={{
                  backgroundColor: syncFeedback.ok
                    ? 'var(--safe-bg)'
                    : 'var(--danger-bg)',
                  color: syncFeedback.ok ? 'var(--safe-fg)' : 'var(--danger-fg)',
                }}
              >
                {syncFeedback.text}
              </div>
            )}
          </section>

          {/* Collapsible Apps Script Download & Setup Tutorial */}
          <section
            className="overflow-hidden rounded-[22px] border"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <button
              type="button"
              onClick={() => setShowAppsScriptGuide((v) => !v)}
              aria-expanded={showAppsScriptGuide}
              className="flex min-h-[52px] w-full items-center justify-between gap-2 px-4 py-3 text-left"
            >
              <div>
                <div className="font-display text-sm font-bold">
                  Unduh Apps Script & Tutorial Pasang
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Code.gs + Dashboard.html dengan tombol otomatis Build & Create Key
                </div>
              </div>
              <span
                className="transition-transform duration-200"
                style={{
                  transform: showAppsScriptGuide ? 'rotate(180deg)' : 'rotate(0deg)',
                  color: 'var(--text-muted)',
                }}
              >
                <AppIcon name="chevron-down" size={16} />
              </span>
            </button>
            {showAppsScriptGuide && (
              <div
                className="border-t p-3.5"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <AppsScriptGuidePanel
                  compact
                  onNotice={(msg) => showToast(msg, 'success')}
                />
              </div>
            )}
          </section>

          {/* Local 100% Offline Backup & CSV Export */}
          <section
            className="space-y-2.5 rounded-[22px] border p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div>
              <h2 className="font-display text-sm font-bold">
                File Lokal (100% Offline)
              </h2>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Cadangkan seluruh data ke JSON atau ekspor laporan CSV periode aktif.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="pressable min-h-[42px] rounded-xl border px-2 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                Ekspor JSON
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="pressable min-h-[42px] rounded-xl border px-2 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                Impor JSON
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="pressable min-h-[42px] rounded-xl border px-2 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                Ekspor CSV
              </button>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImportJsonFile}
              className="hidden"
            />
          </section>
        </div>
      )}

      {/* TAB 4: LIBUR (Update SKB 3 Menteri apiindonesia.id + Daftar Libur Nasional) */}
      {activeTab === 'libur' && (
        <div key="tab-libur" className="tab-panel-enter space-y-3.5">
          {/* Official SKB 3 Menteri Online Sync Card */}
          <section
            className="space-y-2.5 rounded-[22px] border p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold">
                  Update Otomatis SKB 3 Menteri (apiindonesia.id)
                </h2>
                <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Perbarui jadwal libur nasional dan cuti bersama bila ada revisi pemerintah. API Key hanya disimpan lokal di HP.
                </p>
              </div>
              <a
                href="https://docs.apiindonesia.id/#hari-libur"
                target="_blank"
                rel="noreferrer"
                className="shrink-0 rounded-lg border px-2.5 py-1 text-[10px] font-semibold"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                Docs API
              </a>
            </div>

            <form onSubmit={handleSaveHolidayApiKey} className="space-y-2">
              <label
                htmlFor="holiday-api-key"
                className="block text-[11px] font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                API Key apiindonesia.id (Header x-api-key)
              </label>
              <div className="flex gap-1.5">
                <input
                  id="holiday-api-key"
                  type={showHolidayKey ? 'text' : 'password'}
                  value={holidayApiKey}
                  onChange={(e) => setHolidayApiKey(e.target.value)}
                  placeholder="aip_live_..."
                  className="min-h-[42px] flex-1 rounded-xl border px-3 text-xs"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowHolidayKey((v) => !v)}
                  aria-label={
                    showHolidayKey ? 'Sembunyikan API Key libur' : 'Lihat API Key libur'
                  }
                  className="pressable flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <AppIcon name={showHolidayKey ? 'eye-off' : 'eye'} size={15} />
                </button>
                <button
                  type="submit"
                  className="pressable min-h-[42px] shrink-0 rounded-xl border px-3 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Simpan
                </button>
              </div>
            </form>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={state.settings.includeJointLeave}
                onChange={(e) =>
                  updateSettings({ includeJointLeave: e.target.checked }, false)
                }
                className="h-4 w-4 accent-emerald-600"
              />
              <span>Sertakan Cuti Bersama (SKB 3 Menteri)</span>
            </label>

            <button
              type="button"
              disabled={holidaySyncBusy}
              onClick={handleSyncHolidaysApi}
              className="pressable flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold disabled:opacity-60"
              style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
            >
              <AppIcon name="sync" size={15} />
              <span>
                {holidaySyncBusy
                  ? `Mengambil jadwal ${holidayYearFilter}...`
                  : `Perbarui Libur ${holidayYearFilter} dari apiindonesia.id`}
              </span>
            </button>

            {state.settings.lastHolidaySyncAt && (
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Terakhir diperbarui:{' '}
                {new Date(state.settings.lastHolidaySyncAt).toLocaleString('id-ID')}
              </div>
            )}

            {holidaySyncFeedback && (
              <div
                role="status"
                className="rounded-xl px-3 py-2 text-[11.5px] font-medium"
                style={{
                  backgroundColor: holidaySyncFeedback.ok
                    ? 'var(--safe-bg)'
                    : 'var(--danger-bg)',
                  color: holidaySyncFeedback.ok
                    ? 'var(--safe-fg)'
                    : 'var(--danger-fg)',
                }}
              >
                {holidaySyncFeedback.text}
              </div>
            )}
          </section>

          {/* Built-in + Custom Holidays List */}
          <section
            className="space-y-3 rounded-[22px] border p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold">
                  Daftar Libur {holidayYearFilter}
                </h2>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {visibleHolidays.length} tanggal tersimpan · dipakai untuk gajian tgl{' '}
                  {state.settings.defaultPayday}
                </p>
              </div>
              <label htmlFor="holiday-year" className="sr-only">
                Tahun hari libur
              </label>
              <select
                id="holiday-year"
                value={holidayYearFilter}
                onChange={(e) => setHolidayYearFilter(e.target.value)}
                className="min-h-[38px] rounded-xl border px-2.5 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                {['2025', '2026', '2027', '2028', '2029', '2030', '2031', '2032'].map(
                  (yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  )
                )}
              </select>
            </div>

            <form onSubmit={handleAddHoliday} className="grid grid-cols-12 gap-2">
              <input
                type="date"
                aria-label="Tanggal hari libur baru"
                value={newHolidayDate}
                onChange={(e) => setNewHolidayDate(e.target.value)}
                className="col-span-5 min-h-[42px] rounded-xl border px-2 text-xs"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <input
                type="text"
                aria-label="Nama hari libur atau cuti bersama"
                value={newHolidayName}
                onChange={(e) => setNewHolidayName(e.target.value)}
                placeholder="Cuti / libur kustom"
                className="col-span-5 min-h-[42px] rounded-xl border px-2.5 text-xs"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="submit"
                className="pressable col-span-2 flex min-h-[42px] items-center justify-center rounded-xl text-xs font-bold"
                style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                aria-label="Tambah tanggal libur"
              >
                <AppIcon name="plus" size={16} />
              </button>
            </form>

            <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
              {visibleHolidays.map((h) => (
                <div
                  key={h.date}
                  className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{h.name}</div>
                    <div style={{ color: 'var(--text-muted)' }}>
                      {formatMediumDateId(h.date)}
                      {h.isCustom ? ' · Kustom' : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeHoliday(h.date)}
                    aria-label={`Hapus hari libur ${h.name}`}
                    className="pressable flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <AppIcon name="trash" size={14} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      <CategoryEditorModal
        open={catModalOpen}
        editingCategory={editingCat}
        defaultKind={defaultCatKind}
        onClose={() => setCatModalOpen(false)}
      />

      <ConfirmDialog
        open={confirmReplaceOpen}
        title="Pulihkan penuh dari Google Sheet?"
        description="Seluruh transaksi lokal yang belum dicadangkan akan digantikan dengan data cadangan yang ada di Google Sheet."
        confirmLabel="Ya, Pulihkan"
        danger
        onCancel={() => setConfirmReplaceOpen(false)}
        onConfirm={() => {
          setConfirmReplaceOpen(false);
          handlePullNow(true);
        }}
      />
    </div>
  );
};
