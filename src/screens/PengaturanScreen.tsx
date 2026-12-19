import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CategoryGlyph } from '../components/icons/CategoryGlyph';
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
import {
  downloadAndInstallApkUpdate,
  supportsInAppApkInstall,
  type ApkDownloadProgress,
} from '../engine/apkUpdater';
import { maskApiKeyPreview } from '../engine/receiptScanner';
import { syncKeyHint } from '../engine/syncKey';
import { readLocalSecretsMirror, writeLocalSecretsMirror } from '../storage/db';
import { useAppStore } from '../store/useAppStore';
import type { Category, PaydayHolidayPolicy } from '../types/finance';
import { AppIcon } from '../components/icons/Icons';
import { AppsScriptGuidePanel } from '../components/common/AppsScriptGuidePanel';
import { ScriptStatusCard } from '../components/common/ScriptStatusCard';
import { CategoryEditorModal } from '../components/modals/CategoryEditorModal';
import { ReleaseNotesList } from '../components/common/ReleaseNotesList';
import { NumberField } from '../components/common/NumberField';
import { ConfirmDialog } from '../components/modals/ConfirmDialog';
import { RekaWordmark } from '../components/brand/RekaBrand';
import { RekaSettingsCard } from '../components/ai/RekaSettingsCard';
import { Switch } from '../components/common/Switch';
import { isSystemCategoryId } from '../engine/periodClose';

export type SettingsTab = 'umum' | 'reka' | 'siklus' | 'cadangan' | 'libur';

interface PengaturanScreenProps {
  onBack: () => void;
  onOpenFamily?: () => void;
  /** Show this tab (a new `at` asks again even for the same tab) */
  tabRequest?: { tab: SettingsTab; at: number } | null;
}

const SETTINGS_TABS: Array<{
  id: SettingsTab;
  label: string;
  icon: 'settings' | 'mic' | 'wallet-budget' | 'sync' | 'calendar';
}> = [
  { id: 'umum', label: 'Umum', icon: 'settings' },
  { id: 'reka', label: 'Réka', icon: 'mic' },
  { id: 'siklus', label: 'Siklus', icon: 'wallet-budget' },
  { id: 'cadangan', label: 'Cadangan', icon: 'sync' },
  { id: 'libur', label: 'Libur', icon: 'calendar' },
];

const CARD_CLASS = 'rounded-[22px] border p-4';
const CARD_STYLE: React.CSSProperties = {
  backgroundColor: 'var(--bg-surface)',
  borderColor: 'var(--border-subtle)',
};

/** One settings line: label and short helper on the left, the control on the right */
const SettingRow: React.FC<{
  title: string;
  hint?: React.ReactNode;
  divided?: boolean;
  children: React.ReactNode;
}> = ({ title, hint, divided, children }) => (
  <div
    className={`flex min-h-[56px] items-center justify-between gap-3 ${
      divided ? 'mt-3 border-t pt-3' : 'mt-2'
    }`}
    style={divided ? { borderColor: 'var(--border-subtle)' } : undefined}
  >
    <div className="min-w-0 flex-1">
      <div className="text-[13.5px] font-semibold leading-snug">{title}</div>
      {hint && (
        <div className="mt-0.5 text-[11.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>
          {hint}
        </div>
      )}
    </div>
    {children}
  </div>
);

export const PengaturanScreen: React.FC<PengaturanScreenProps> = ({ onBack, onOpenFamily, tabRequest }) => {
  const {
    state,
    todayIso,
    selectedSummary,
    backupSyncState: syncState,
    backupLastSyncedAt,
    updateSettings,
    toggleTheme,
    togglePrivacy,
    toggleCategoryActive,
    reorderCategories,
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
    pendingPeriodClose,
    openPeriodClose,
    workspaceMode,
    switchWorkspace,
    canEditBudget,
    familyLink,
    familyMe,
    familyPayMode,
  } = useAppStore();
  // Anggota in family mode: categories and the shared savings target are the pengelola's
  const budgetReadOnly = workspaceMode === 'family' && !canEditBudget;
  const inFamilyMode = workspaceMode === 'family';
  // The payday control in family mode: the family's date ('single', the pengelola's to set)
  // or my own ('each', only when I earn)
  const paydayControl: 'personal' | 'family' | 'family-read' | 'mine' | 'none' = !inFamilyMode
    ? 'personal'
    : familyPayMode === 'single'
      ? familyLink?.role === 'pengelola'
        ? 'family'
        : 'family-read'
      : familyMe?.earns === false
        ? 'none'
        : 'mine';
  const paydayLocked = paydayControl === 'family-read';

  const [activeTab, setActiveTab] = useState<SettingsTab>(() => tabRequest?.tab ?? 'umum');
  useEffect(() => {
    if (!tabRequest) return;
    setActiveTab(tabRequest.tab);
    window.scrollTo(0, 0);
  }, [tabRequest]);
  const [endpointUrl, setEndpointUrl] = useState(
    () => state.settings.syncEndpointUrl || readLocalSecretsMirror().syncEndpointUrl || ''
  );
  const [syncKey, setSyncKey] = useState(
    () => state.settings.syncKey || readLocalSecretsMirror().syncKey || ''
  );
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
    () => state.settings.holidayApiKey || readLocalSecretsMirror().holidayApiKey || ''
  );
  const [showHolidayKey, setShowHolidayKey] = useState(false);
  const [holidaySyncBusy, setHolidaySyncBusy] = useState(false);
  const [holidaySyncFeedback, setHolidaySyncFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  // <main> uses overflow-x: hidden, which makes it a scroll box and stops the
  // tab bar from sticking to the page. "clip" crops the same way without that.
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const main = rootRef.current?.closest('main');
    if (!main) return;
    const prev = main.style.overflowX;
    main.style.overflowX = 'clip';
    return () => {
      main.style.overflowX = prev;
    };
  }, []);

  const syncUrlInputRef = useRef<HTMLInputElement>(null);
  const syncKeyInputRef = useRef<HTMLInputElement>(null);
  const holidayKeyInputRef = useRef<HTMLInputElement>(null);

  // Sync hydrated credentials into local form state whenever store finishes hydrating
  useEffect(() => {
    if (state.settings.syncEndpointUrl && !endpointUrl) {
      setEndpointUrl(state.settings.syncEndpointUrl);
    }
    if (state.settings.syncKey && !syncKey) {
      setSyncKey(state.settings.syncKey);
    }
    if (state.settings.holidayApiKey && !holidayApiKey) {
      setHolidayApiKey(state.settings.holidayApiKey);
    }
  }, [
    state.settings.syncEndpointUrl,
    state.settings.syncKey,
    state.settings.holidayApiKey,
    endpointUrl,
    syncKey,
    holidayApiKey,
  ]);

  const [newQuickNote, setNewQuickNote] = useState('');
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [defaultCatKind, setDefaultCatKind] = useState<'expense' | 'income'>('expense');
  const [catFilterKind, setCatFilterKind] = useState<'expense' | 'income'>('expense');
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);
  const [confirmImportReplaceOpen, setConfirmImportReplaceOpen] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => void;
  } | null>(null);

  // Explicit draft state so every setting modification has a clear Simpan button
  const [draftPayday, setDraftPayday] = useState(state.settings.defaultPayday);
  const [draftSavingsPct, setDraftSavingsPct] = useState(
    state.settings.savingsTargetPercent
  );
  const [draftHolidayPolicy, setDraftHolidayPolicy] = useState<PaydayHolidayPolicy>(
    state.settings.paydayHolidayPolicy
  );
  const [draftSavingsBase, setDraftSavingsBase] = useState(
    state.settings.savingsTargetBase
  );
  const [draftDefaultCatId, setDraftDefaultCatId] = useState(
    state.settings.defaultExpenseCategoryId
  );
  const [draftQuickNotes, setDraftQuickNotes] = useState<string[]>(
    state.settings.quickNotes
  );
  const [draftIncludeJointLeave, setDraftIncludeJointLeave] = useState(
    state.settings.includeJointLeave
  );
  const [pendingCategoryOrderIds, setPendingCategoryOrderIds] = useState<string[] | null>(
    null
  );

  // Keep draft settings in sync whenever store state changes externally (e.g. after JSON import or pull)
  useEffect(() => {
    setDraftPayday(state.settings.defaultPayday);
    setDraftSavingsPct(state.settings.savingsTargetPercent);
    setDraftHolidayPolicy(state.settings.paydayHolidayPolicy);
    setDraftSavingsBase(state.settings.savingsTargetBase);
    setDraftDefaultCatId(state.settings.defaultExpenseCategoryId);
    setDraftQuickNotes(state.settings.quickNotes);
    setDraftIncludeJointLeave(state.settings.includeJointLeave);
  }, [
    state.settings.defaultPayday,
    state.settings.savingsTargetPercent,
    state.settings.paydayHolidayPolicy,
    state.settings.savingsTargetBase,
    state.settings.defaultExpenseCategoryId,
    state.settings.quickNotes,
    state.settings.includeJointLeave,
  ]);

  const cycleRuleDirty =
    draftPayday !== state.settings.defaultPayday ||
    draftSavingsPct !== state.settings.savingsTargetPercent ||
    draftHolidayPolicy !== state.settings.paydayHolidayPolicy ||
    draftSavingsBase !== state.settings.savingsTargetBase;

  const quickInputDirty =
    draftDefaultCatId !== state.settings.defaultExpenseCategoryId ||
    draftQuickNotes.length !== state.settings.quickNotes.length ||
    draftQuickNotes.some((n, i) => n !== state.settings.quickNotes[i]);

  const holidayPrefDirty =
    draftIncludeJointLeave !== state.settings.includeJointLeave;

  const handleSaveCycleRules = () => {
    updateSettings({
      defaultPayday: Math.min(28, Math.max(1, Number(draftPayday) || 28)),
      savingsTargetPercent: Math.min(100, Math.max(0, Number(draftSavingsPct) || 0)),
      paydayHolidayPolicy: draftHolidayPolicy,
      savingsTargetBase: draftSavingsBase,
    });
    showToast('Aturan gajian & target tabungan disimpan.', 'success');
  };

  const handleSaveQuickInputSettings = () => {
    if (draftDefaultCatId !== state.settings.defaultExpenseCategoryId) {
      setDefaultExpenseCategory(draftDefaultCatId);
    }
    updateSettings({ quickNotes: draftQuickNotes });
    showToast('Pengaturan input cepat & catatan favorit disimpan.', 'success');
  };

  const handleSaveHolidayPrefs = () => {
    updateSettings({ includeJointLeave: draftIncludeJointLeave }, false);
    showToast('Preferensi cuti bersama disimpan.', 'success');
  };
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [apkDownloading, setApkDownloading] = useState(false);
  const [apkProgress, setApkProgress] = useState<ApkDownloadProgress | null>(null);
  const [apkUpdateStatus, setApkUpdateStatus] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [draggingCatId, setDraggingCatId] = useState<string | null>(null);
  const [dragOrderIds, setDragOrderIds] = useState<string[] | null>(null);
  const dragMetaRef = useRef<{
    pointerId: number;
    startY: number;
    rowHeight: number;
    startIndex: number;
    currentIndex: number;
    initialIds: string[];
    orderIds: string[];
  } | null>(null);
  const catRowRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceFileInputRef = useRef<HTMLInputElement>(null);

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    setApkUpdateStatus(null);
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

  const handleDownloadAndInstallApk = async () => {
    if (!updateInfo?.downloadUrl || apkDownloading) return;
    setApkDownloading(true);
    setApkUpdateStatus(null);
    setApkProgress({
      percent: 0,
      downloadedBytes: 0,
      totalBytes: updateInfo.apkSizeBytes ?? 0,
    });
    const res = await downloadAndInstallApkUpdate({
      url: updateInfo.downloadUrl,
      version: updateInfo.latestVersion || 'baru',
      onProgress: (p) => setApkProgress(p),
    });
    setApkDownloading(false);
    setApkUpdateStatus({ ok: res.ok, text: res.message });
    showToast(res.message, res.ok ? 'success' : 'danger');
  };

  const expenseCategories = useMemo(
    () =>
      state.categories
        .filter((c) => c.kind === 'expense' && !c.deletedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [state.categories]
  );

  const activeManageableCategories = useMemo(() => {
    const activeList = state.categories
      .filter((c) => c.kind === catFilterKind && !c.deletedAt)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const activeOrderOverride = dragOrderIds ?? pendingCategoryOrderIds;
    if (!activeOrderOverride) return activeList;
    const byId = new Map(activeList.map((c) => [c.id, c]));
    const ordered: Category[] = [];
    for (const id of activeOrderOverride) {
      const found = byId.get(id);
      if (found) {
        ordered.push(found);
        byId.delete(id);
      }
    }
    for (const rest of byId.values()) ordered.push(rest);
    return ordered;
  }, [state.categories, catFilterKind, dragOrderIds, pendingCategoryOrderIds]);

  const storedActiveOrderIds = useMemo(
    () =>
      state.categories
        .filter((c) => c.kind === catFilterKind && !c.deletedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((c) => c.id),
    [state.categories, catFilterKind]
  );

  const categoryOrderDirty = useMemo(() => {
    if (!pendingCategoryOrderIds) return false;
    if (pendingCategoryOrderIds.length !== storedActiveOrderIds.length) return true;
    return pendingCategoryOrderIds.some((id, idx) => id !== storedActiveOrderIds[idx]);
  }, [pendingCategoryOrderIds, storedActiveOrderIds]);

  const inactiveManageableCategories = useMemo(
    () =>
      state.categories
        .filter((c) => c.kind === catFilterKind && Boolean(c.deletedAt))
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [state.categories, catFilterKind]
  );

  const handleCategoryDragStart = (
    e: React.PointerEvent<HTMLButtonElement>,
    catId: string
  ) => {
    e.preventDefault();
    const ids = activeManageableCategories.map((c) => c.id);
    const startIndex = ids.indexOf(catId);
    if (startIndex < 0) return;
    const rowEl = catRowRefs.current[catId];
    const rowHeight = (rowEl?.getBoundingClientRect().height ?? 56) + 6;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragMetaRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      rowHeight,
      startIndex,
      currentIndex: startIndex,
      initialIds: ids,
      orderIds: [...ids],
    };
    setDraggingCatId(catId);
    setDragOrderIds([...ids]);
    setDraggedRowOffset(catId, 0);
  };

  // The dragged row follows the finger through direct style writes; React re-renders
  // only when the order actually swaps, not on every pointer move
  function setDraggedRowOffset(catId: string, dy: number | null) {
    const row = catRowRefs.current[catId];
    if (!row) return;
    row.style.transform = dy === null ? '' : `translate3d(0, ${dy}px, 0) scale(1.015)`;
  }

  const handleCategoryDragMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const meta = dragMetaRef.current;
    if (!meta || meta.pointerId !== e.pointerId) return;
    const rawDy = e.clientY - meta.startY;
    const targetIndex = Math.max(
      0,
      Math.min(
        meta.orderIds.length - 1,
        Math.round(meta.startIndex + rawDy / meta.rowHeight)
      )
    );
    if (targetIndex !== meta.currentIndex) {
      const nextIds = [...meta.orderIds];
      const [moved] = nextIds.splice(meta.currentIndex, 1);
      nextIds.splice(targetIndex, 0, moved);
      meta.orderIds = nextIds;
      meta.currentIndex = targetIndex;
      setDragOrderIds(nextIds);
    }
    const residualDy =
      rawDy - (meta.currentIndex - meta.startIndex) * meta.rowHeight;
    setDraggedRowOffset(meta.initialIds[meta.startIndex], residualDy);
  };

  const handleCategoryDragEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    const meta = dragMetaRef.current;
    if (!meta || meta.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const changed = meta.orderIds.some((id, i) => id !== meta.initialIds[i]);
    const finalIds = [...meta.orderIds];
    setDraggedRowOffset(meta.initialIds[meta.startIndex], null);
    dragMetaRef.current = null;
    setDraggingCatId(null);
    setDragOrderIds(null);
    if (changed) {
      setPendingCategoryOrderIds(finalIds);
    }
  };

  const handleCategoryKeyReorder = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    catId: string
  ) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const ids = activeManageableCategories.map((c) => c.id);
    const idx = ids.indexOf(catId);
    const target = e.key === 'ArrowUp' ? idx - 1 : idx + 1;
    if (idx < 0 || target < 0 || target >= ids.length) return;
    const nextIds = [...ids];
    const [moved] = nextIds.splice(idx, 1);
    nextIds.splice(target, 0, moved);
    setPendingCategoryOrderIds(nextIds);
  };

  const handleSaveCategoryOrder = () => {
    if (!pendingCategoryOrderIds) return;
    reorderCategories(catFilterKind, pendingCategoryOrderIds);
    setPendingCategoryOrderIds(null);
    showToast('Urutan kategori disimpan.', 'success');
  };

  // Live preview of next 3 adjusted default payday dates (reflects draft changes before saving)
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
          draftPayday,
          holidayMap,
          draftHolidayPolicy
        )
      );
    }
    return items;
  }, [
    state.holidays,
    draftPayday,
    draftHolidayPolicy,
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

  const commitSaveCredentials = (cleanUrl: string, cleanKey: string) => {
    setEndpointUrl(cleanUrl);
    setSyncKey(cleanKey);
    writeLocalSecretsMirror({ syncEndpointUrl: cleanUrl, syncKey: cleanKey });
    updateSettings(
      {
        syncEndpointUrl: cleanUrl,
        syncKey: cleanKey,
      },
      false
    );
    setSyncFeedback({
      ok: true,
      text: 'Pengaturan koneksi disimpan di HP saja (tidak tertanam di kode aplikasi).',
    });
    showToast('Kredensial cadangan disimpan secara lokal.', 'success');
  };

  const handleSaveCredentials = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = (syncUrlInputRef.current?.value ?? endpointUrl).trim();
    const cleanKey = (syncKeyInputRef.current?.value ?? syncKey).trim();
    const keyCheck = syncKeyHint(cleanKey);
    if (keyCheck.level === 'error') {
      setSyncFeedback({ ok: false, text: `SYNC_KEY belum benar. ${keyCheck.text}` });
      syncKeyInputRef.current?.focus();
      return;
    }
    const hadExisting =
      Boolean(state.settings.syncEndpointUrl.trim()) ||
      Boolean(state.settings.syncKey.trim());
    const isChangingExisting =
      hadExisting &&
      (cleanUrl !== state.settings.syncEndpointUrl.trim() ||
        cleanKey !== state.settings.syncKey.trim());
    if (isChangingExisting) {
      setPendingConfirm({
        title: 'Perbarui kredensial Google Sheet?',
        description:
          'URL Web App atau SYNC_KEY yang lama akan diganti dengan nilai baru. Pastikan kunci sesuai dengan Apps Script milikmu.',
        confirmLabel: 'Ya, Simpan',
        onConfirm: () => {
          setPendingConfirm(null);
          commitSaveCredentials(cleanUrl, cleanKey);
        },
      });
      return;
    }
    commitSaveCredentials(cleanUrl, cleanKey);
  };

  const handlePushNow = async () => {
    const cleanUrl = (syncUrlInputRef.current?.value ?? endpointUrl).trim();
    const cleanKey = (syncKeyInputRef.current?.value ?? syncKey).trim();
    const keyCheck = syncKeyHint(cleanKey);
    if (keyCheck.level === 'error') {
      setSyncFeedback({ ok: false, text: `SYNC_KEY belum benar. ${keyCheck.text}` });
      syncKeyInputRef.current?.focus();
      return;
    }
    if (
      cleanUrl !== state.settings.syncEndpointUrl ||
      cleanKey !== state.settings.syncKey
    ) {
      setEndpointUrl(cleanUrl);
      setSyncKey(cleanKey);
      writeLocalSecretsMirror({ syncEndpointUrl: cleanUrl, syncKey: cleanKey });
      updateSettings(
        { syncEndpointUrl: cleanUrl, syncKey: cleanKey },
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

  const handleImportJsonFile = (
    e: React.ChangeEvent<HTMLInputElement>,
    replaceLocal = false
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importLocalJson(String(reader.result || ''), replaceLocal);
      showToast(res.message, res.ok ? 'success' : 'danger');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleAddQuickNote = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newQuickNote.trim();
    if (!clean) return;
    if (draftQuickNotes.includes(clean)) {
      setNewQuickNote('');
      return;
    }
    setDraftQuickNotes((prev) => [...prev, clean]);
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

  const resolveHolidayApiKey = () =>
    String(
      holidayKeyInputRef.current?.value ||
        holidayApiKey ||
        state.settings.holidayApiKey ||
        readLocalSecretsMirror().holidayApiKey ||
        ''
    ).replace(/\s+/g, '');

  const commitSaveHolidayApiKey = (cleanKey: string) => {
    setHolidayApiKey(cleanKey);
    writeLocalSecretsMirror({ holidayApiKey: cleanKey });
    updateSettings({ holidayApiKey: cleanKey }, false);
    setHolidaySyncFeedback({
      ok: true,
      text: `API key tersimpan di HP (${maskApiKeyPreview(cleanKey)}). Ketuk Perbarui libur untuk tes dan ambil jadwal.`,
    });
    showToast('API Key hari libur disimpan secara lokal.', 'success');
  };

  const handleSaveHolidayApiKey = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanKey = String(
      holidayKeyInputRef.current?.value || holidayApiKey || ''
    ).replace(/\s+/g, '');
    if (!cleanKey) {
      setHolidaySyncFeedback({
        ok: false,
        text: 'Kolom API Key apiindonesia.id masih kosong. Tempel key dulu sebelum klik Simpan.',
      });
      showToast('Tempel API Key apiindonesia.id dulu.', 'danger');
      return;
    }
    const existing = String(state.settings.holidayApiKey || '').replace(/\s+/g, '');
    if (existing && cleanKey !== existing) {
      setPendingConfirm({
        title: 'Ganti API Key apiindonesia.id?',
        description: `API Key lama (${maskApiKeyPreview(existing)}) akan diganti dengan key baru (${maskApiKeyPreview(cleanKey)}).`,
        confirmLabel: 'Ya, Ganti Key',
        onConfirm: () => {
          setPendingConfirm(null);
          commitSaveHolidayApiKey(cleanKey);
        },
      });
      return;
    }
    commitSaveHolidayApiKey(cleanKey);
  };

  const handleSyncHolidaysApi = async () => {
    const cleanKey = resolveHolidayApiKey();
    if (cleanKey) {
      setHolidayApiKey(cleanKey);
      writeLocalSecretsMirror({ holidayApiKey: cleanKey });
      if (cleanKey !== state.settings.holidayApiKey) {
        updateSettings({ holidayApiKey: cleanKey }, false);
      }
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
    <div ref={rootRef} className="px-4 pb-36">
      <button
        type="button"
        onClick={onBack}
        className="pressable -ml-2 flex min-h-[44px] items-center gap-1 rounded-xl pl-1 pr-3 text-[13.5px] font-semibold"
        style={{ color: 'var(--text-secondary)' }}
      >
        <AppIcon name="chevron-left" size={20} />
        <span>Kembali</span>
      </button>

      {/* Tab bar stays pinned at the top while the panel scrolls under it */}
      <div
        className="sticky z-30 -mx-4 px-4 pb-3 pt-1"
        style={{ top: 'var(--safe-top)', backgroundColor: 'var(--bg-canvas)' }}
      >
      <div
        role="tablist"
        aria-label="Kategori Pengaturan"
        className="grid grid-cols-5 gap-1 rounded-[20px] border p-1"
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
              className="pressable relative flex min-h-[54px] min-w-0 flex-col items-center justify-center gap-1 rounded-[15px] px-0.5 text-[11px] font-bold leading-none transition-colors"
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
              <span className="max-w-full truncate">{tab.label}</span>
              {showSyncDot && (
                <span
                  aria-hidden="true"
                  className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full"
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
      </div>

      <div className="space-y-3.5">
      {/* TAB 1: UMUM (Tampilan, Privasi, Pembaruan APK, Onboarding & Demo) */}
      {activeTab === 'umum' && (
        <div key="tab-umum" className="tab-panel-enter space-y-3.5">
          <section className={CARD_CLASS} style={CARD_STYLE}>
            <h2 className="font-display text-sm font-bold">Mode</h2>

            <SettingRow
              title="Buku yang dipakai"
              hint={
                inFamilyMode
                  ? 'Buku bersama keluarga. Buku Pribadi tetap aman di HP ini.'
                  : 'Catatan kamu sendiri, tidak dibagikan ke siapa pun'
              }
            >
              <div
                role="group"
                aria-label="Mode buku"
                className="grid shrink-0 grid-cols-2 gap-0.5 rounded-xl border p-0.5"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {(
                  [
                    { id: 'personal', label: 'Pribadi' },
                    { id: 'family', label: 'Keluarga' },
                  ] as const
                ).map((opt) => {
                  const selected = workspaceMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        if (selected) return;
                        if (opt.id === 'family') {
                          if (familyLink) switchWorkspace('family');
                          else onOpenFamily?.();
                          return;
                        }
                        setPendingConfirm({
                          title: 'Pindah ke buku Pribadi?',
                          description: 'Buku keluarga tetap aman di HP ini, kamu bisa balik kapan saja.',
                          confirmLabel: 'Pindah',
                          onConfirm: () => {
                            setPendingConfirm(null);
                            switchWorkspace('personal');
                          },
                        });
                      }}
                      className="pressable flex min-h-[40px] items-center justify-center rounded-[10px] px-3 text-xs font-semibold"
                      style={
                        selected
                          ? { backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }
                          : { backgroundColor: 'transparent', color: 'var(--text-secondary)' }
                      }
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </SettingRow>

            {familyLink && onOpenFamily && (
              <button
                type="button"
                onClick={onOpenFamily}
                className="pressable mt-3 flex min-h-[56px] w-full items-center gap-3 border-t pt-3 text-left"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <span style={{ color: 'var(--text-secondary)' }}>
                  <AppIcon name="users" size={20} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-semibold leading-snug">Keluarga</span>
                  <span className="mt-0.5 block truncate text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                    {familyLink.familyName}, kamu {familyLink.role === 'pengelola' ? 'pengelola' : 'anggota'}
                  </span>
                </span>
                <AppIcon name="chevron-right" size={18} />
              </button>
            )}
          </section>

          <section className={CARD_CLASS} style={CARD_STYLE}>
            <h2 className="font-display text-sm font-bold">Tampilan dan privasi</h2>

            <SettingRow
              title="Tema"
              hint={
                state.settings.theme === 'dark'
                  ? 'Latar gelap, nyaman di malam hari'
                  : 'Latar terang, jelas di bawah matahari'
              }
            >
              <div
                role="group"
                aria-label="Tema aplikasi"
                className="grid shrink-0 grid-cols-2 gap-0.5 rounded-xl border p-0.5"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                {(
                  [
                    { id: 'dark', label: 'Gelap', icon: 'moon' },
                    { id: 'light', label: 'Terang', icon: 'sun' },
                  ] as const
                ).map((opt) => {
                  const selected = state.settings.theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        if (!selected) toggleTheme();
                      }}
                      className="pressable flex min-h-[40px] items-center justify-center gap-1.5 rounded-[10px] px-2.5 text-xs font-semibold"
                      style={
                        selected
                          ? { backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }
                          : { backgroundColor: 'transparent', color: 'var(--text-secondary)' }
                      }
                    >
                      <AppIcon name={opt.icon} size={14} />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </SettingRow>

            <SettingRow
              divided
              title="Sembunyikan nominal"
              hint="Angka rupiah disamarkan di semua layar"
            >
              <Switch
                checked={state.settings.privacyHidden}
                onChange={() => togglePrivacy()}
                label="Sembunyikan nominal"
              />
            </SettingRow>
          </section>

          <section className={`${CARD_CLASS} space-y-3`} style={CARD_STYLE}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-sm font-bold">
                  Pembaruan aplikasi
                </h2>
                <p className="mt-0.5 text-[11.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                  Terpasang <strong>v{APP_VERSION}</strong>. Update tidak menghapus data di HP.
                </p>
              </div>
              <a
                href={GITHUB_RELEASES_PAGE}
                target="_blank"
                rel="noreferrer"
                className="pressable flex min-h-[40px] shrink-0 items-center rounded-xl border px-3 text-[11.5px] font-semibold"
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
                {checkingUpdate ? 'Memeriksa pembaruan...' : 'Cek pembaruan sekarang'}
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
                  <div className="pt-1">
                    <div
                      className="mb-1.5 text-[11px] font-bold uppercase tracking-wider"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Yang baru
                    </div>
                    <ReleaseNotesList markdown={updateInfo.releaseNotes} />
                  </div>
                )}
                {updateInfo.status === 'update-available' && updateInfo.downloadUrl && (
                  <div className="space-y-2 pt-0.5">
                    <button
                      type="button"
                      disabled={apkDownloading}
                      onClick={handleDownloadAndInstallApk}
                      className="pressable flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl text-xs font-bold disabled:opacity-75"
                      style={{
                        backgroundColor: 'var(--fab-bg)',
                        color: 'var(--fab-fg)',
                      }}
                    >
                      <AppIcon name="download" size={15} />
                      <span>
                        {apkDownloading
                          ? apkProgress && apkProgress.percent >= 0
                            ? `Mengunduh ${apkProgress.percent}%...`
                            : 'Mengunduh APK...'
                          : supportsInAppApkInstall()
                            ? `Unduh dan pasang v${updateInfo.latestVersion}${
                                updateInfo.apkSizeBytes
                                  ? ` (${(updateInfo.apkSizeBytes / 1024 / 1024).toFixed(1)} MB)`
                                  : ''
                              }`
                            : `Unduh APK v${updateInfo.latestVersion}${
                                updateInfo.apkSizeBytes
                                  ? ` (${(updateInfo.apkSizeBytes / 1024 / 1024).toFixed(1)} MB)`
                                  : ''
                              }`}
                      </span>
                    </button>

                    {apkDownloading && apkProgress && (
                      <div className="space-y-1">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/15">
                          <div
                            className="h-full rounded-full transition-[width] duration-150"
                            style={{
                              width: `${
                                apkProgress.percent >= 0
                                  ? Math.min(100, Math.max(4, apkProgress.percent))
                                  : 35
                              }%`,
                              backgroundColor: 'var(--safe-fg)',
                            }}
                          />
                        </div>
                        <div
                          className="flex justify-between text-[10.5px] font-medium"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <span>
                            {apkProgress.percent >= 0
                              ? `${apkProgress.percent}% selesai`
                              : 'Menyiapkan unduhan...'}
                          </span>
                          {apkProgress.totalBytes > 0 && (
                            <span>
                              {(apkProgress.downloadedBytes / 1024 / 1024).toFixed(1)} MB /{' '}
                              {(apkProgress.totalBytes / 1024 / 1024).toFixed(1)} MB
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {apkUpdateStatus && (
                      <div
                        className="rounded-xl border px-2.5 py-2 text-[11px] font-medium"
                        style={{
                          backgroundColor: apkUpdateStatus.ok
                            ? 'var(--bg-surface)'
                            : 'var(--danger-bg)',
                          borderColor: 'var(--border-subtle)',
                          color: apkUpdateStatus.ok
                            ? 'var(--text-primary)'
                            : 'var(--danger-fg)',
                        }}
                      >
                        <div>{apkUpdateStatus.text}</div>
                        {!apkUpdateStatus.ok && (
                          <a
                            href={updateInfo.downloadUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-block font-bold underline"
                          >
                            Buka unduhan lewat browser
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>

          <section className={CARD_CLASS} style={CARD_STYLE}>
            <h2 className="font-display text-sm font-bold">Panduan dan uji coba</h2>

            <SettingRow
              title="Ulangi pengaturan awal"
              hint="Atur lagi gajian, kategori, dan cadangan langkah demi langkah"
            >
              <button
                type="button"
                onClick={() =>
                  setPendingConfirm({
                    title: 'Buka ulang wizard pengaturan awal?',
                    description:
                      'Kamu akan diarahkan ke tampilan onboarding untuk mengatur ulang tanggal gajian, kategori, dan cadangan. Riwayat transaksimu tetap aman.',
                    confirmLabel: 'Ya, Buka Ulang',
                    onConfirm: () => {
                      setPendingConfirm(null);
                      reopenOnboarding();
                    },
                  })
                }
                className="pressable min-h-[44px] shrink-0 rounded-xl border px-3.5 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                Buka ulang
              </button>
            </SettingRow>

            {/* Sample data fills the personal book, so it is only offered there */}
            {workspaceMode !== 'family' && (
            <SettingRow
              divided
              title="Data contoh"
              hint={
                state.settings.isSampleMode
                  ? 'Sedang aktif. Hapus kapan saja untuk mulai mencatat data asli.'
                  : 'Muat 2 periode contoh untuk mencoba grafik dan saran.'
              }
            >
              <button
                type="button"
                onClick={() =>
                  setPendingConfirm(
                    state.settings.isSampleMode
                      ? {
                          title: 'Hapus seluruh data contoh?',
                          description:
                            'Data simulasi sementara akan dibersihkan agar kamu bisa mencatat transaksi pribadimu.',
                          confirmLabel: 'Ya, Hapus Contoh',
                          danger: true,
                          onConfirm: () => {
                            setPendingConfirm(null);
                            clearSamplePreview();
                          },
                        }
                      : {
                          title: 'Muat data simulasi contoh?',
                          description:
                            'Data contoh sementara akan dimuat untuk pratinjau grafik dan saran. Hindari memuat jika sudah memakai data asli.',
                          confirmLabel: 'Ya, Muat Contoh',
                          danger: true,
                          onConfirm: () => {
                            setPendingConfirm(null);
                            enableSamplePreview();
                          },
                        }
                  )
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
                {state.settings.isSampleMode ? 'Hapus contoh' : 'Muat contoh'}
              </button>
            </SettingRow>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: RÉKA (payment notifications) */}
      {activeTab === 'reka' && (
        <div key="tab-reka" className="tab-panel-enter space-y-3.5">
          <RekaSettingsCard />
        </div>
      )}

      {/* TAB 3: SIKLUS (Gajian, Target Tabungan, Kategori Bawaan, Catatan Cepat) */}
      {activeTab === 'siklus' && (
        <div key="tab-siklus" className="tab-panel-enter space-y-3.5">
          <section
            className="rounded-[22px] border p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <h2 className="font-display text-sm font-bold">Cocokkan saldo</h2>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Kadang ada uang keluar yang lupa dicatat. Isi saldo aktual kamu, selisihnya dicatat
              otomatis sebagai "Tidak tercatat" atau "Selisih lebih" supaya angkanya cocok lagi.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => openPeriodClose('adjust')}
                className="pressable min-h-[44px] rounded-full px-4 text-xs font-bold"
                style={{ backgroundColor: 'var(--ink)', color: 'var(--on-ink)' }}
              >
                Sesuaikan saldo
              </button>
              {pendingPeriodClose && (
                <button
                  type="button"
                  onClick={() => openPeriodClose('close')}
                  className="pressable min-h-[44px] rounded-full border px-4 text-xs font-bold"
                  style={{ borderColor: 'var(--line-2)', color: 'var(--text-primary)' }}
                >
                  Tutup periode lalu
                </button>
              )}
            </div>
          </section>

          <section
            className="space-y-3.5 rounded-[22px] border p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold">
                Gajian dan target tabungan
              </h2>
              {cycleRuleDirty && (
                <span
                  className="rounded-full px-2.5 py-0.5 text-[10.5px] font-bold"
                  style={{
                    backgroundColor: 'var(--warn-bg)',
                    color: 'var(--warn-fg)',
                  }}
                >
                  Belum disimpan
                </span>
              )}
            </div>

            <div className={`grid gap-3 ${paydayControl === 'none' ? 'grid-cols-1' : 'grid-cols-2'}`}>
              {paydayControl !== 'none' && (
              <div>
                <label
                  htmlFor="default-payday"
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {paydayControl === 'personal'
                    ? 'Tanggal gajian'
                    : paydayControl === 'mine'
                      ? 'Tanggal gajian kamu'
                      : 'Tanggal gajian keluarga'}
                </label>
                <input
                  id="default-payday"
                  type="number"
                  min="1"
                  max="28"
                  value={draftPayday}
                  disabled={paydayLocked}
                  onChange={(e) => {
                    const v = Math.min(28, Math.max(1, Number(e.target.value) || 28));
                    setDraftPayday(v);
                  }}
                  className="num-tabular min-h-[44px] w-full rounded-xl border px-3 text-sm font-bold disabled:opacity-60"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
              )}

              <div>
                <label
                  htmlFor="savings-target-pct"
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Target tabungan (%)
                </label>
                <NumberField
                  id="savings-target-pct"
                  disabled={budgetReadOnly}
                  decimal
                  value={draftSavingsPct}
                  onValueChange={(n) => setDraftSavingsPct(Math.min(100, Math.max(0, n)))}
                  className="num-tabular min-h-[44px] w-full rounded-xl border px-3 text-sm font-bold"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </div>

            {inFamilyMode && (
              <p className="text-[11.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                {paydayControl === 'family'
                  ? 'Satu tanggal untuk seluruh keluarga. Periode semua anggota ikut tanggal ini.'
                  : paydayControl === 'family-read'
                    ? 'Tanggal gajian keluarga diatur oleh pengelola. Periode kamu ikut tanggal ini.'
                    : paydayControl === 'mine'
                      ? 'Periode kamu dihitung dari tanggal ini, terpisah dari anggota lain.'
                      : 'Kamu tidak punya gajian sendiri, jadi tidak ada tanggal gajian untuk diatur. Sudah gajian sekarang? Ubah di tab Umum, Keluarga.'}
              </p>
            )}

            {paydayControl !== 'none' && (
            <div>
              <label
                htmlFor="payday-holiday-policy"
                className="mb-1.5 block text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Kalau gajian jatuh di hari libur atau akhir pekan
              </label>
              <select
                id="payday-holiday-policy"
                value={draftHolidayPolicy}
                disabled={paydayLocked}
                onChange={(e) =>
                  setDraftHolidayPolicy(e.target.value as PaydayHolidayPolicy)
                }
                className="min-h-[44px] w-full rounded-xl border px-3 text-xs font-semibold disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <option value="previous_workday">
                  Mundur ke hari kerja sebelumnya (bawaan)
                </option>
                <option value="next_workday">Maju ke hari kerja berikutnya</option>
                <option value="exact">Tetap di tanggal tersebut (tanpa geser)</option>
              </select>
            </div>
            )}

            <div>
              <div
                className="mb-1.5 text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Persen tabungan dihitung dari
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'all_income', label: 'Semua pemasukan' },
                    { id: 'salary_only', label: 'Gaji saja' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDraftSavingsBase(opt.id)}
                    disabled={budgetReadOnly}
                    className="pressable min-h-[44px] rounded-xl border px-3 text-xs font-semibold disabled:opacity-60"
                    style={
                      draftSavingsBase === opt.id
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

            <div className="flex gap-2">
              {cycleRuleDirty && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftPayday(state.settings.defaultPayday);
                    setDraftSavingsPct(state.settings.savingsTargetPercent);
                    setDraftHolidayPolicy(state.settings.paydayHolidayPolicy);
                    setDraftSavingsBase(state.settings.savingsTargetBase);
                  }}
                  className="pressable min-h-[44px] rounded-xl border px-3.5 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Batal
                </button>
              )}
              <button
                type="button"
                disabled={!cycleRuleDirty}
                onClick={handleSaveCycleRules}
                className="pressable min-h-[44px] flex-1 rounded-xl px-4 text-xs font-bold disabled:opacity-45"
                style={{
                  backgroundColor: 'var(--fab-bg)',
                  color: 'var(--fab-fg)',
                }}
              >
                {cycleRuleDirty ? 'Simpan perubahan' : 'Sudah tersimpan'}
              </button>
            </div>

            {paydayControl !== 'none' && (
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
                3 gajian berikutnya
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
            )}
          </section>

          {budgetReadOnly ? (
            <section className={CARD_CLASS} style={CARD_STYLE}>
              <h2 className="font-display text-sm font-bold">Kategori</h2>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Anggaran keluarga diatur oleh pengelola. Kamu tetap bisa mencatat pakai semua kategori yang ada.
              </p>
            </section>
          ) : (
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
                  Kategori
                </h2>
                <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Tahan ikon titik di kiri lalu geser untuk ubah urutan. Kategori yang dimatikan tetap menyimpan riwayat.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingCat(null);
                  setDefaultCatKind(catFilterKind);
                  setCatModalOpen(true);
                }}
                className="pressable flex min-h-[40px] shrink-0 items-center gap-1 rounded-xl px-3 text-xs font-bold"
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
                    onClick={() => {
                      dragMetaRef.current = null;
                      setDraggingCatId(null);
                      setDragOrderIds(null);
                      setPendingCategoryOrderIds(null);
                      setCatFilterKind(k.id);
                    }}
                    className="pressable min-h-[40px] rounded-xl border text-xs font-semibold"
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
              {activeManageableCategories.map((cat) => {
                const locked = cat.isSalaryTrigger || isSystemCategoryId(cat.id);
                const isDragging = draggingCatId === cat.id;
                return (
                  <div
                    key={cat.id}
                    ref={(el) => {
                      catRowRefs.current[cat.id] = el;
                    }}
                    className="flex items-center justify-between gap-2 rounded-2xl border px-2.5 py-2"
                    style={{
                      backgroundColor: isDragging
                        ? 'var(--bg-surface-2)'
                        : 'var(--bg-canvas)',
                      borderColor: isDragging
                        ? 'var(--border-strong)'
                        : 'var(--border-subtle)',
                      // transform is written directly while dragging (setDraggedRowOffset)
                      boxShadow: isDragging
                        ? '0 14px 28px -10px rgba(0,0,0,0.32)'
                        : undefined,
                      position: isDragging ? 'relative' : undefined,
                      zIndex: isDragging ? 20 : undefined,
                      transition: isDragging
                        ? 'box-shadow 140ms ease'
                        : 'transform 160ms ease',
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <button
                        type="button"
                        onPointerDown={(e) => handleCategoryDragStart(e, cat.id)}
                        onPointerMove={handleCategoryDragMove}
                        onPointerUp={handleCategoryDragEnd}
                        onPointerCancel={handleCategoryDragEnd}
                        onKeyDown={(e) => handleCategoryKeyReorder(e, cat.id)}
                        aria-label={`Geser urutan kategori ${cat.name} (panah atas/bawah di keyboard)`}
                        className="flex h-9 w-7 shrink-0 cursor-grab items-center justify-center rounded-lg active:cursor-grabbing"
                        style={{
                          touchAction: 'none',
                          color: isDragging
                            ? 'var(--text-primary)'
                            : 'var(--text-muted)',
                        }}
                      >
                        <AppIcon name="grip" size={16} />
                      </button>

                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
                        style={{ backgroundColor: cat.color }}
                      >
                        <CategoryGlyph icon={cat.icon} imageUrl={cat.customIconDataUrl} size={15} />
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
                            : isSystemCategoryId(cat.id)
                              ? cat.excludeFromIncomeBase
                                ? 'Otomatis · Bukan pemasukan baru'
                                : 'Otomatis · Dari cocokkan saldo'
                            : cat.budgetType === 'percentage'
                              ? `${cat.budgetValue}% · ${
                                  cat.percentageBase === 'salary_only'
                                    ? 'Gaji'
                                    : 'Semua masuk'
                                }`
                              : cat.budgetType === 'fixed'
                                ? `Batas Rp${cat.budgetValue.toLocaleString('id-ID')}${cat.showDailyAllowance ? ' · Harian' : ''}`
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
                        className="pressable min-h-[40px] rounded-lg border px-2.5 text-[11px] font-semibold"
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
                        onClick={() =>
                          setPendingConfirm({
                            title: `Nonaktifkan kategori "${cat.name}"?`,
                            description:
                              'Kategori ini akan disembunyikan dari layar input cepat. Riwayat transaksi lama tetap aman dan bisa diaktifkan lagi kapan saja.',
                            confirmLabel: 'Ya, Nonaktifkan',
                            danger: true,
                            onConfirm: () => {
                              setPendingConfirm(null);
                              toggleCategoryActive(cat.id);
                            },
                          })
                        }
                        className="pressable min-h-[40px] rounded-lg px-2.5 text-[11px] font-bold disabled:opacity-50"
                        style={{
                          backgroundColor: 'var(--safe-bg)',
                          color: 'var(--safe-fg)',
                        }}
                      >
                        {locked ? 'Wajib' : 'Aktif'}
                      </button>
                    </div>
                  </div>
                );
              })}

              {inactiveManageableCategories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border px-3 py-2"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    opacity: 0.62,
                  }}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
                      style={{ backgroundColor: cat.color }}
                    >
                      <CategoryGlyph icon={cat.icon} imageUrl={cat.customIconDataUrl} size={15} />
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold">{cat.name}</div>
                      <div
                        className="truncate text-[10.5px]"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        Nonaktif (tersembunyi di input)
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
                      className="pressable min-h-[40px] rounded-lg border px-2.5 text-[11px] font-semibold"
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
                      onClick={() => toggleCategoryActive(cat.id)}
                      className="pressable min-h-[40px] rounded-lg px-2.5 text-[11px] font-bold"
                      style={{
                        backgroundColor: 'var(--bg-surface-2)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      Off
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {categoryOrderDirty && (
              <div
                className="flex items-center gap-2 rounded-2xl border p-2.5"
                style={{
                  backgroundColor: 'var(--warn-bg)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <button
                  type="button"
                  onClick={() => setPendingCategoryOrderIds(null)}
                  className="pressable min-h-[40px] rounded-xl border px-3 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSaveCategoryOrder}
                  className="pressable min-h-[40px] flex-1 rounded-xl px-3 text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--fab-bg)',
                    color: 'var(--fab-fg)',
                  }}
                >
                  Simpan urutan
                </button>
              </div>
            )}
          </section>
          )}

          <section
            className="space-y-3.5 rounded-[22px] border p-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-bold">
                Input cepat
              </h2>
              {quickInputDirty && (
                <span
                  className="rounded-full px-2.5 py-0.5 text-[10.5px] font-bold"
                  style={{
                    backgroundColor: 'var(--warn-bg)',
                    color: 'var(--warn-fg)',
                  }}
                >
                  Belum disimpan
                </span>
              )}
            </div>

            <div>
              <label
                htmlFor="default-expense-cat"
                className="mb-1.5 block text-xs font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Kategori awal saat catat pengeluaran
              </label>
              <select
                id="default-expense-cat"
                value={draftDefaultCatId}
                onChange={(e) => setDraftDefaultCatId(e.target.value)}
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
                Catatan cepat
              </div>
              <div className="flex flex-wrap gap-1.5">
                {draftQuickNotes.map((qn) => (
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
                        setDraftQuickNotes((prev) => prev.filter((x) => x !== qn))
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
                  className="min-h-[44px] flex-1 rounded-xl border px-3 text-xs"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                <button
                  type="submit"
                  className="pressable min-h-[44px] rounded-xl border px-4 text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  + Chip
                </button>
              </form>
            </div>

            <div className="flex gap-2">
              {quickInputDirty && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftDefaultCatId(state.settings.defaultExpenseCategoryId);
                    setDraftQuickNotes(state.settings.quickNotes);
                  }}
                  className="pressable min-h-[44px] rounded-xl border px-3.5 text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  Batal
                </button>
              )}
              <button
                type="button"
                disabled={!quickInputDirty}
                onClick={handleSaveQuickInputSettings}
                className="pressable min-h-[44px] flex-1 rounded-xl px-4 text-xs font-bold disabled:opacity-45"
                style={{
                  backgroundColor: 'var(--fab-bg)',
                  color: 'var(--fab-fg)',
                }}
              >
                {quickInputDirty ? 'Simpan perubahan' : 'Sudah tersimpan'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: CADANGAN (Google Sheet Sync, Paket Apps Script, Ekspor JSON & CSV) */}
      {activeTab === 'cadangan' && (
        <div key="tab-cadangan" className="tab-panel-enter space-y-3.5">
          {onOpenFamily && (
            <button
              type="button"
              onClick={onOpenFamily}
              className={`${CARD_CLASS} pressable flex w-full items-center gap-3 text-left`}
              style={CARD_STYLE}
            >
              <span style={{ color: 'var(--text-secondary)' }}>
                <AppIcon name="users" size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-sm font-bold">Keluarga</span>
                <span className="mt-0.5 block truncate text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                  {familyLink
                    ? `${familyLink.familyName}, kamu ${familyLink.role === 'pengelola' ? 'pengelola' : 'anggota'}`
                    : 'Satu buku bareng keluarga, lewat Google Sheet pengelola'}
                </span>
              </span>
              <AppIcon name="chevron-right" size={18} />
            </button>
          )}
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
                  Google Sheet
                </h2>
                <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Data dicadangkan ke Google Sheet milikmu. Kunci cuma disimpan di HP ini.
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

            {backupLastSyncedAt && (
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                Cadangan terakhir:{' '}
                <strong>
                  {new Date(backupLastSyncedAt).toLocaleString('id-ID')}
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
                  URL web app Apps Script
                </label>
                <input
                  ref={syncUrlInputRef}
                  id="sync-url"
                  type="url"
                  value={endpointUrl}
                  onChange={(e) => setEndpointUrl(e.target.value)}
                  onInput={(e) => setEndpointUrl((e.target as HTMLInputElement).value)}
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
                  Kunci sinkron (SYNC_KEY)
                </label>
                <div className="flex gap-2">
                  <input
                    ref={syncKeyInputRef}
                    id="sync-key"
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    value={syncKey}
                    onChange={(e) => setSyncKey(e.target.value)}
                    onInput={(e) => setSyncKey((e.target as HTMLInputElement).value)}
                    placeholder="Tempel SYNC_KEY pribadimu"
                    aria-describedby="sync-key-hint"
                    aria-invalid={syncKeyHint(syncKey).level === 'error'}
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
                {(() => {
                  const hint = syncKeyHint(syncKey);
                  return (
                    <p
                      id="sync-key-hint"
                      className="mt-1.5 text-[11.5px] leading-relaxed"
                      style={{
                        color:
                          hint.level === 'error' ? 'var(--danger-fg)' : 'var(--text-muted)',
                      }}
                    >
                      {hint.text}
                    </p>
                  );
                })()}
              </div>

              <button
                type="submit"
                className="pressable min-h-[44px] w-full rounded-xl border px-4 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                Simpan koneksi
              </button>

              <SettingRow
                divided
                title="Cadangkan otomatis"
                hint="Jalan sendiri setiap HP online"
              >
                <Switch
                  checked={state.settings.autoSyncEnabled}
                  onChange={(next) =>
                    updateSettings({ autoSyncEnabled: next }, false)
                  }
                  label="Cadangkan otomatis saat online"
                />
              </SettingRow>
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
                onClick={() =>
                  setPendingConfirm({
                    title: 'Ambil dan gabung data dari Google Sheet?',
                    description:
                      'Transaksi dan kategori dari Google Sheet digabung ke data di HP. Data yang sama tidak akan dobel.',
                    confirmLabel: 'Ya, gabungkan',
                    onConfirm: () => {
                      setPendingConfirm(null);
                      handlePullNow(false);
                    },
                  })
                }
                className="pressable flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <AppIcon name="download" size={15} />
                <span>Gabung dari Sheet</span>
              </button>
            </div>

            {/* Direct Open / Copy Web Dashboard Link */}
            <div
              className="grid grid-cols-2 gap-2 border-t pt-2.5"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              {endpointUrl.trim() ? (
                <a
                  // The saved key goes in the #fragment so the dashboard opens already
                  // unlocked; fragments are not sent to the server and the dashboard
                  // clears it from the address bar. "Salin link" stays key-free.
                  href={
                    state.settings.syncKey.trim()
                      ? `${endpointUrl.trim()}#k=${encodeURIComponent(state.settings.syncKey.trim())}`
                      : endpointUrl.trim()
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="pressable flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold"
                  style={{
                    backgroundColor: 'var(--safe-bg)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--safe-fg)',
                  }}
                >
                  <AppIcon name="summary" size={14} />
                  <span>Buka dashboard</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold opacity-50"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-muted)',
                  }}
                >
                  <AppIcon name="summary" size={14} />
                  <span>Buka dashboard</span>
                </button>
              )}

              <button
                type="button"
                disabled={!endpointUrl.trim()}
                onClick={handleCopyDashboardLink}
                className="pressable flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold disabled:opacity-50"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                <AppIcon name="check" size={14} />
                <span>Salin link</span>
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
              Pulihkan dari Sheet (ganti data di HP)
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

          <ScriptStatusCard />

          {/* Single Process: Setup Google Sheet & Dashboard via Laptop */}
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
              className="flex min-h-[54px] w-full items-center justify-between gap-2 px-4 py-3 text-left"
            >
              <div>
                <div className="font-display text-sm font-bold">
                  Cara menyiapkan Google Sheet (lewat laptop)
                </div>
                <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Salin template, siapkan di laptop, lalu tempel URL dan SYNC_KEY di atas.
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
                File di HP (tanpa internet)
              </h2>
              <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                Simpan semua data ke file JSON, atau ekspor laporan CSV periode ini.
              </p>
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
                onClick={() =>
                  setPendingConfirm({
                    title: 'Impor & gabung file JSON lokal?',
                    description:
                      'Transaksi dari file JSON yang dipilih akan digabungkan ke data HP yang sudah ada berdasarkan ID unik.',
                    confirmLabel: 'Pilih File JSON',
                    onConfirm: () => {
                      setPendingConfirm(null);
                      fileInputRef.current?.click();
                    },
                  })
                }
                className="pressable min-h-[44px] rounded-xl border px-2 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                Impor (gabung)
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
            <button
              type="button"
              onClick={() => setConfirmImportReplaceOpen(true)}
              className="pressable flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            >
              <AppIcon name="upload" size={14} />
              <span>Impor JSON, ganti semua data di HP</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => handleImportJsonFile(e, false)}
              className="hidden"
            />
            <input
              ref={replaceFileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => handleImportJsonFile(e, true)}
              className="hidden"
            />
          </section>
        </div>
      )}

      {/* TAB 5: LIBUR (apiindonesia.id sync + holiday list) */}
      {activeTab === 'libur' && (
        <div key="tab-libur" className="tab-panel-enter space-y-3.5">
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
                  Perbarui libur nasional otomatis
                </h2>
                <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  Ambil jadwal libur nasional dan cuti bersama terbaru dari apiindonesia.id. API key cuma disimpan di HP ini.
                </p>
              </div>
              <a
                href="https://docs.apiindonesia.id/#hari-libur"
                target="_blank"
                rel="noreferrer"
                className="pressable flex min-h-[40px] shrink-0 items-center rounded-xl border px-3 text-[11.5px] font-semibold"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                Panduan API
              </a>
            </div>

            <form onSubmit={handleSaveHolidayApiKey} className="space-y-2">
              <label
                htmlFor="holiday-api-key"
                className="flex items-center justify-between gap-2 text-[11px] font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                <span>API key apiindonesia.id</span>
                {(state.settings.holidayApiKey || holidayApiKey) && (
                  <span style={{ color: 'var(--safe-fg)' }}>
                    Aktif ({maskApiKeyPreview(state.settings.holidayApiKey || holidayApiKey)})
                  </span>
                )}
              </label>
              <div className="flex gap-1.5">
                <input
                  ref={holidayKeyInputRef}
                  id="holiday-api-key"
                  type={showHolidayKey ? 'text' : 'password'}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  value={holidayApiKey}
                  onChange={(e) => setHolidayApiKey(e.target.value)}
                  onInput={(e) => setHolidayApiKey((e.target as HTMLInputElement).value)}
                  placeholder="aip_live_..."
                  className="min-h-[44px] flex-1 rounded-xl border px-3 text-xs"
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
                  className="pressable flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border"
                  style={{
                    backgroundColor: 'var(--bg-surface-2)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <AppIcon name={showHolidayKey ? 'eye-off' : 'eye'} size={15} />
                </button>
                <button
                  type="submit"
                  className="pressable min-h-[44px] shrink-0 rounded-xl border px-3 text-xs font-semibold"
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

            <SettingRow
              divided
              title="Ikutkan cuti bersama"
              hint="Cuti bersama ikut dihitung sebagai hari libur"
            >
              <div className="flex shrink-0 items-center gap-1">
                {holidayPrefDirty && (
                  <button
                    type="button"
                    onClick={handleSaveHolidayPrefs}
                    className="pressable min-h-[40px] shrink-0 rounded-xl px-3 text-[11.5px] font-bold"
                    style={{
                      backgroundColor: 'var(--fab-bg)',
                      color: 'var(--fab-fg)',
                    }}
                  >
                    Simpan
                  </button>
                )}
                <Switch
                  checked={draftIncludeJointLeave}
                  onChange={setDraftIncludeJointLeave}
                  label="Ikutkan cuti bersama"
                />
              </div>
            </SettingRow>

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
                  : `Perbarui libur ${holidayYearFilter}`}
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
                  Daftar libur {holidayYearFilter}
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
                className="min-h-[44px] rounded-xl border px-2.5 text-xs font-semibold"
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
                placeholder="Nama libur atau cuti"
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
                    onClick={() =>
                      setPendingConfirm({
                        title: `Hapus hari libur "${h.name}"?`,
                        description: `Tanggal ${formatMediumDateId(h.date)} tidak lagi dihitung sebagai hari libur untuk penggeseran tanggal gajian.`,
                        confirmLabel: 'Ya, Hapus',
                        danger: true,
                        onConfirm: () => {
                          setPendingConfirm(null);
                          removeHoliday(h.date);
                        },
                      })
                    }
                    aria-label={`Hapus hari libur ${h.name}`}
                    className="pressable flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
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
      </div>

      <footer
        className="mt-8 flex flex-col items-center gap-1.5 text-center"
        style={{ color: 'var(--text-muted)' }}
      >
        <div className="flex items-center gap-2 opacity-80">
          <RekaWordmark height={13} />
          <span className="text-[11.5px] font-semibold">v{APP_VERSION}</span>
        </div>
        <p className="text-[11px]">Merancang keuangan, mengendalikan kehidupan.</p>
      </footer>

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

      <ConfirmDialog
        open={confirmImportReplaceOpen}
        title="Impor migrasi & ganti penuh data HP?"
        description="Data transaksi dan kategori lama di HP akan diganti bersih dengan isi file JSON pilihanmu. Kredensial Google Sheet & API Key di HP tetap aman."
        confirmLabel="Pilih File JSON"
        onCancel={() => setConfirmImportReplaceOpen(false)}
        onConfirm={() => {
          setConfirmImportReplaceOpen(false);
          replaceFileInputRef.current?.click();
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={pendingConfirm?.title ?? ''}
        description={pendingConfirm?.description ?? ''}
        confirmLabel={pendingConfirm?.confirmLabel ?? 'Lanjutkan'}
        danger={pendingConfirm?.danger}
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => pendingConfirm?.onConfirm()}
      />
    </div>
  );
};
