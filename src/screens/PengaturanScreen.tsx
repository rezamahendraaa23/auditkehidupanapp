import React, { useMemo, useRef, useState } from 'react';
import {
  buildHolidayMap,
  getAdjustedPaydayForMonth,
} from '../engine/payday';
import { buildPeriodCsv, triggerFileDownload } from '../engine/csv';
import { formatFullDateId, formatMediumDateId, parseIsoDate } from '../engine/date';
import {
  APP_VERSION,
  checkForAppUpdate,
  GITHUB_RELEASES_PAGE,
  type UpdateCheckResult,
} from '../version';
import { useAppStore } from '../store/useAppStore';
import { AppIcon, BrandMark } from '../components/icons/Icons';
import { ConfirmDialog } from '../components/modals/ConfirmDialog';

interface PengaturanScreenProps {
  onBack: () => void;
}

export const PengaturanScreen: React.FC<PengaturanScreenProps> = ({ onBack }) => {
  const {
    state,
    todayIso,
    selectedSummary,
    syncState,
    updateSettings,
    toggleTheme,
    togglePrivacy,
    setDefaultExpenseCategory,
    addCustomHoliday,
    removeHoliday,
    enableSamplePreview,
    clearSamplePreview,
    syncPushNow,
    syncPullNow,
    exportLocalJson,
    importLocalJson,
    showToast,
  } = useAppStore();

  const [endpointUrl, setEndpointUrl] = useState(state.settings.syncEndpointUrl);
  const [syncKey, setSyncKey] = useState(state.settings.syncKey);
  const [showKey, setShowKey] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [newHolidayDate, setNewHolidayDate] = useState('');
  const [newHolidayName, setNewHolidayName] = useState('');
  const [holidayYearFilter, setHolidayYearFilter] = useState(
    todayIso.slice(0, 4)
  );
  const [newQuickNote, setNewQuickNote] = useState('');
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

  // Live preview of next 3 adjusted default payday dates (proving weekend + holiday rollback)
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
          holidayMap
        )
      );
    }
    return items;
  }, [state.holidays, state.settings.defaultPayday, todayIso]);

  const visibleHolidays = useMemo(
    () =>
      state.holidays
        .filter((h) => !h.deletedAt && h.date.startsWith(holidayYearFilter))
        .sort((a, b) => a.date.localeCompare(b.date)),
    [state.holidays, holidayYearFilter]
  );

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
    // Save latest field edits first if user didn't click Save separately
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

  return (
    <div className="space-y-4 px-4 pb-28">
      {/* Back button + brand identity card */}
      <div
        className="flex items-center justify-between gap-3 rounded-[22px] border p-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-3">
          <BrandMark size={44} />
          <div>
            <div className="font-display text-base font-bold">Audit Kehidupan</div>
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Offline-first di perangkat · Versi v{APP_VERSION}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="pressable min-h-[44px] rounded-xl border px-3.5 text-xs font-semibold"
          style={{
            backgroundColor: 'var(--bg-surface-2)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          Kembali
        </button>
      </div>

      {/* SECTION 1: Tampilan & Privasi */}
      <section
        className="space-y-3 rounded-[22px] border p-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <h2 className="font-display text-base font-bold">Tampilan & Privasi</h2>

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
            className="pressable flex min-h-[44px] items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <AppIcon
              name={state.settings.theme === 'dark' ? 'sun' : 'moon'}
              size={16}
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
            className="pressable min-h-[44px] rounded-xl border px-3.5 text-xs font-semibold"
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

      {/* SECTION 2: Aturan Gajian, Kategori Bawaan & Target Tabungan */}
      <section
        className="space-y-4 rounded-[22px] border p-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <h2 className="font-display text-base font-bold">
          Siklus Gajian & Anggaran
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
            className="min-h-[46px] w-full rounded-xl border px-3 text-sm font-medium"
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

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="default-payday"
              className="mb-1.5 block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Tanggal Gajian Bawaan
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
              className="num-tabular min-h-[46px] w-full rounded-xl border px-3 text-sm font-bold"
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
              min="0"
              max="90"
              value={state.settings.savingsTargetPercent}
              onChange={(e) => {
                const v = Math.min(90, Math.max(0, Number(e.target.value) || 0));
                updateSettings({ savingsTargetPercent: v });
              }}
              className="num-tabular min-h-[46px] w-full rounded-xl border px-3 text-sm font-bold"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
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
                className="pressable min-h-[44px] rounded-xl border px-3 text-xs font-semibold"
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

        {/* Live proof of automatic workday rollback */}
        <div
          className="rounded-2xl border p-3"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            Pratinjau Penyesuaian Hari Kerja (3 Bulan Terdekat)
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

        {/* Favorite quick notes manager */}
        <div
          className="border-t pt-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="mb-2 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            Chip Catatan Cepat Pengeluaran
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
              placeholder="Tambah catatan cepat (misal: Tol, Laundry)"
              className="min-h-[44px] flex-1 rounded-xl border px-3 text-xs"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="submit"
              className="pressable min-h-[44px] rounded-xl px-4 text-xs font-bold"
              style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
            >
              Tambah
            </button>
          </form>
        </div>
      </section>

      {/* SECTION 3: Cadangan & Pemulihan Google Sheet */}
      <section
        className="space-y-3.5 rounded-[22px] border p-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold">
              Cadangan Google Sheet (Apps Script)
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              Aman dari data ganda (upsert berdasarkan ID unik). Tidak ada rahasia yang disimpan di dalam kode aplikasi.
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
          <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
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
              className="min-h-[46px] w-full rounded-xl border px-3 text-xs"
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
              Kunci Sinkronisasi Pribadi (sesuai ScriptProperties SYNC_KEY)
            </label>
            <div className="flex gap-2">
              <input
                id="sync-key"
                type={showKey ? 'text' : 'password'}
                value={syncKey}
                onChange={(e) => setSyncKey(e.target.value)}
                placeholder="Masukkan kunci sinkronisasi pribadimu"
                className="min-h-[46px] flex-1 rounded-xl border px-3 text-xs"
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
                className="pressable flex h-[46px] w-[46px] items-center justify-center rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <AppIcon name={showKey ? 'eye-off' : 'eye'} size={17} />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={state.settings.autoSyncEnabled}
                onChange={(e) =>
                  updateSettings({ autoSyncEnabled: e.target.checked }, false)
                }
                className="h-4 w-4 accent-emerald-600"
              />
              <span>Auto-Sync diam-diam saat ada internet</span>
            </label>
            <button
              type="submit"
              className="pressable min-h-[40px] rounded-xl border px-3.5 text-xs font-semibold"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              Simpan Koneksi
            </button>
          </div>
        </form>

        <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
          <button
            type="button"
            disabled={syncBusy}
            onClick={handlePushNow}
            className="pressable flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold disabled:opacity-60"
            style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
          >
            <AppIcon name="upload" size={16} />
            <span>{syncBusy ? 'Memproses...' : 'Cadangkan ke Sheet'}</span>
          </button>

          <button
            type="button"
            disabled={syncBusy}
            onClick={() => handlePullNow(false)}
            className="pressable flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-4 text-xs font-semibold disabled:opacity-60"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <AppIcon name="download" size={16} />
            <span>Gabung dari Sheet</span>
          </button>
        </div>

        <button
          type="button"
          disabled={syncBusy}
          onClick={() => setConfirmReplaceOpen(true)}
          className="pressable min-h-[44px] w-full rounded-xl border text-xs font-semibold"
          style={{
            backgroundColor: 'transparent',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          Pulihkan Penuh dari Sheet (Ganti Data di HP)
        </button>

        {syncFeedback && (
          <div
            role="status"
            className="rounded-xl px-3.5 py-2.5 text-xs font-medium"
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

        {/* Offline Local File Backup & CSV Export */}
        <div
          className="space-y-2 border-t pt-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
            Cadangan File Lokal (100% Offline)
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="pressable min-h-[44px] rounded-xl border px-2 text-xs font-semibold"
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
              className="pressable min-h-[44px] rounded-xl border px-2 text-xs font-semibold"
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
              className="pressable min-h-[44px] rounded-xl border px-2 text-xs font-semibold"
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
        </div>
      </section>

      {/* SECTION 4: Hari Libur Nasional & Cuti Bersama */}
      <section
        className="space-y-3 rounded-[22px] border p-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold">
              Hari Libur Nasional (2025-2030)
            </h2>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Dipakai untuk memundurkan estimasi tanggal gajian bawaan tgl {state.settings.defaultPayday}.
            </p>
          </div>
          <label htmlFor="holiday-year" className="sr-only">
            Tahun hari libur
          </label>
          <select
            id="holiday-year"
            value={holidayYearFilter}
            onChange={(e) => setHolidayYearFilter(e.target.value)}
            className="min-h-[40px] rounded-xl border px-2.5 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            {['2025', '2026', '2027', '2028', '2029', '2030'].map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>
        </div>

        <form onSubmit={handleAddHoliday} className="grid grid-cols-12 gap-2">
          <input
            type="date"
            aria-label="Tanggal hari libur baru"
            value={newHolidayDate}
            onChange={(e) => setNewHolidayDate(e.target.value)}
            className="col-span-5 min-h-[44px] rounded-xl border px-2 text-xs"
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
            placeholder="Cuti bersama / libur"
            className="col-span-5 min-h-[44px] rounded-xl border px-2.5 text-xs"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
          <button
            type="submit"
            className="pressable col-span-2 flex min-h-[44px] items-center justify-center rounded-xl text-xs font-bold"
            style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
            aria-label="Tambah tanggal libur"
          >
            <AppIcon name="plus" size={16} />
          </button>
        </form>

        <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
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
                className="pressable flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                style={{ color: 'var(--text-muted)' }}
              >
                <AppIcon name="trash" size={15} />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* SECTION 5: Pembaruan Aplikasi Langsung dari GitHub Releases */}
      <section
        className="space-y-3 rounded-[22px] border p-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold">
              Pembaruan Aplikasi
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              Versi terpasang: <strong>v{APP_VERSION}</strong> · Sumber rilis resmi GitHub (data lokal HP tetap aman saat update APK).
            </p>
          </div>
          <a
            href={GITHUB_RELEASES_PAGE}
            target="_blank"
            rel="noreferrer"
            className="pressable shrink-0 rounded-xl border px-3 py-2 text-[11px] font-semibold"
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
          className="pressable flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border text-xs font-bold disabled:opacity-60"
          style={{
            backgroundColor: 'var(--bg-surface-2)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <AppIcon name="sync" size={16} />
          <span>
            {checkingUpdate ? 'Memeriksa pembaruan...' : 'Cek Pembaruan Sekarang'}
          </span>
        </button>

        {updateInfo && (
          <div
            role="status"
            className="space-y-2.5 rounded-2xl border p-3.5 text-xs"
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
                {updateInfo.releaseNotes.slice(0, 320)}
              </p>
            )}
            {updateInfo.status === 'update-available' && updateInfo.downloadUrl && (
              <a
                href={updateInfo.downloadUrl}
                target="_blank"
                rel="noreferrer"
                className="pressable flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-xs font-bold"
                style={{
                  backgroundColor: 'var(--fab-bg)',
                  color: 'var(--fab-fg)',
                }}
              >
                <AppIcon name="download" size={15} />
                <span>
                  Unduh & Pasang Update v{updateInfo.latestVersion}
                  {updateInfo.apkSizeBytes
                    ? ` (${(updateInfo.apkSizeBytes / 1024 / 1024).toFixed(1)} MB)`
                    : ''}
                </span>
              </a>
            )}
          </div>
        )}
      </section>

      {/* SECTION 6: Mode Data Contoh (Strictly opt-in) */}
      <section
        className="flex items-center justify-between gap-3 rounded-[22px] border p-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div>
          <h2 className="font-display text-sm font-bold">
            Pratinjau Data Contoh
          </h2>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {state.settings.isSampleMode
              ? 'Sedang aktif. Hapus kapan saja agar siap mencatat data asli.'
              : 'Muat 2 periode contoh sementara untuk menguji grafik dan saran audit.'}
          </p>
        </div>
        <button
          type="button"
          onClick={
            state.settings.isSampleMode
              ? clearSamplePreview
              : enableSamplePreview
          }
          className="pressable min-h-[44px] shrink-0 rounded-xl border px-3.5 text-xs font-semibold"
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
      </section>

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
