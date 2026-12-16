import React, { useEffect, useRef, useState } from 'react';
import { resizeImageToSquareDataUrl } from '../../engine/imageResize';
import { searchOfficialAppLogos, type AppLogoSearchResult } from '../../engine/appLogoSearch';
import { CategoryGlyph } from '../icons/CategoryGlyph';
import type {
  BudgetType,
  Category,
  IconName,
  PercentageBase,
} from '../../types/finance';
import { PASS_COLORS } from '../../data/defaults';
import { getCategoryKeywords } from '../../engine/voiceParser';
import { useAppStore } from '../../store/useAppStore';
import { AppIcon } from '../icons/Icons';
import { ConfirmDialog } from './ConfirmDialog';
import { useSheetMotion } from '../common/useSheetMotion';
import { ModalPortal } from '../common/ModalPortal';
import { NumberField } from '../common/NumberField';
import { isSystemCategoryId } from '../../engine/periodClose';

interface CategoryEditorModalProps {
  open: boolean;
  editingCategory: Category | null;
  defaultKind?: 'expense' | 'income';
  onClose: () => void;
}

const EXPENSE_ICONS: IconName[] = [
  'food',
  'charity',
  'snack',
  'transport',
  'bill',
  'home',
  'health',
  'shopping',
  'subscription',
  'other',
];

const INCOME_ICONS: IconName[] = ['salary', 'bonus', 'freelance', 'other'];

export const CategoryEditorModal: React.FC<CategoryEditorModalProps> = ({
  open,
  editingCategory,
  defaultKind = 'expense',
  onClose,
}) => {
  const {
    state,
    saveCategory,
    deleteCategory,
    setDefaultExpenseCategory,
  } = useAppStore();

  const [kind, setKind] = useState<'expense' | 'income'>(defaultKind);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<IconName>('food');
  const [color, setColor] = useState<string>(PASS_COLORS[0].hex);
  const [budgetType, setBudgetType] = useState<BudgetType>('fixed');
  const [budgetValue, setBudgetValue] = useState('');
  const [percentageBase, setPercentageBase] = useState<PercentageBase>('all_income');
  const [showDailyAllowance, setShowDailyAllowance] = useState(false);
  const [keywordsText, setKeywordsText] = useState('');
  const [makeDefault, setMakeDefault] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmArchive, setConfirmArchive] = useState(false);

  // Custom icon: uploaded image or an App Store logo, same as recurring bills
  const [customIcon, setCustomIcon] = useState<string | undefined>(undefined);
  const [showLogoSearch, setShowLogoSearch] = useState(false);
  const [logoQuery, setLogoQuery] = useState('');
  const [logoSearching, setLogoSearching] = useState(false);
  const [logoResults, setLogoResults] = useState<AppLogoSearchResult[]>([]);
  const [logoError, setLogoError] = useState<string | null>(null);
  const iconFileRef = useRef<HTMLInputElement>(null);

  const handleUploadIcon = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setCustomIcon(await resizeImageToSquareDataUrl(file));
      setLogoError(null);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Gagal memproses gambar.');
    }
  };

  const handleSearchLogo = async () => {
    const q = (logoQuery || name).trim();
    if (!q) {
      setLogoError('Ketik nama aplikasi atau merek dulu, misal: Gojek, Shopee, Netflix.');
      return;
    }
    setLogoSearching(true);
    setLogoError(null);
    try {
      const results = await searchOfficialAppLogos(q, 'id', 8);
      setLogoResults(results);
      if (results.length === 0) setLogoError(`Logo "${q}" tidak ditemukan. Coba kata lain atau upload gambar.`);
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Gagal mencari logo.');
    } finally {
      setLogoSearching(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setError(null);
    setConfirmArchive(false);
    setShowLogoSearch(false);
    setLogoResults([]);
    setLogoError(null);
    setLogoQuery(editingCategory?.name ?? '');
    setCustomIcon(editingCategory?.customIconDataUrl);
    if (editingCategory) {
      setKind(editingCategory.kind);
      setName(editingCategory.name);
      setIcon(editingCategory.icon);
      setColor(editingCategory.color);
      setBudgetType(editingCategory.budgetType);
      setBudgetValue(
        editingCategory.budgetType === 'unlimited'
          ? ''
          : String(editingCategory.budgetValue)
      );
      setPercentageBase(editingCategory.percentageBase);
      setShowDailyAllowance(Boolean(editingCategory.showDailyAllowance));
      setKeywordsText(getCategoryKeywords(editingCategory).join(', '));
      setMakeDefault(
        editingCategory.id === state.settings.defaultExpenseCategoryId
      );
    } else {
      setKind(defaultKind);
      setName('');
      setIcon(defaultKind === 'expense' ? 'food' : 'bonus');
      setColor(PASS_COLORS[0].hex);
      setBudgetType(defaultKind === 'expense' ? 'fixed' : 'unlimited');
      setBudgetValue('');
      setPercentageBase('all_income');
      setShowDailyAllowance(false);
      setKeywordsText('');
      setMakeDefault(false);
    }
  }, [open, editingCategory, defaultKind, state.settings.defaultExpenseCategoryId]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmArchive) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, confirmArchive, onClose]);

  const sheet = useSheetMotion(open, onClose);
  if (!sheet.mounted) return null;

  // Gaji and the balance-matching categories cannot be archived from here
  const isLockedSalary =
    Boolean(editingCategory?.isSalaryTrigger) || isSystemCategoryId(editingCategory?.id);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Nama kategori wajib diisi.');
      return;
    }

    const parsedVal =
      kind === 'expense' && budgetType !== 'unlimited'
        ? Number(budgetValue.replace(',', '.'))
        : 0;

    if (
      kind === 'expense' &&
      budgetType !== 'unlimited' &&
      (Number.isNaN(parsedVal) || parsedVal <= 0)
    ) {
      setError(
        budgetType === 'percentage'
          ? 'Masukkan persentase yang valid (misal 2.5 atau 5).'
          : 'Masukkan nominal batas dalam Rupiah (misal 1500000).'
      );
      return;
    }

    const parsedKeywords = keywordsText
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    const saved = saveCategory(
      {
        kind,
        name: trimmed,
        icon,
        // Always pass the key so removing a custom icon clears it on update
        customIconDataUrl: customIcon,
        color,
        budgetType: kind === 'expense' ? budgetType : 'unlimited',
        budgetValue: kind === 'expense' ? parsedVal : 0,
        percentageBase,
        showDailyAllowance:
          kind === 'expense' && budgetType !== 'unlimited'
            ? showDailyAllowance
            : false,
        isSalaryTrigger: editingCategory?.isSalaryTrigger ?? false,
        // Not editable here, but it must survive an edit
        ...(editingCategory?.excludeFromIncomeBase ? { excludeFromIncomeBase: true } : {}),
        keywords: parsedKeywords,
        sortOrder:
          editingCategory?.sortOrder ??
          state.categories.filter((c) => c.kind === kind).length + 1,
      },
      editingCategory?.id
    );

    if (kind === 'expense' && makeDefault) {
      setDefaultExpenseCategory(saved.id);
    }
    onClose();
  };

  const iconOptions = kind === 'expense' ? EXPENSE_ICONS : INCOME_ICONS;

  return (
    <ModalPortal>
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cat-modal-title"
    >
      <div ref={sheet.overlayRef} aria-hidden="true" className="absolute inset-0 bg-black/70" style={sheet.overlayStyle} onClick={onClose} />
      <form
        onSubmit={handleSubmit}
        ref={sheet.panelRef as never}
        className="relative flex max-h-[90%] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[26px] border sm:rounded-[26px]"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          paddingBottom: 'var(--safe-bottom)',
          ...sheet.panelStyle,
        }}
      >
        <div aria-hidden="true" className="mx-auto mt-2 h-[5px] w-10 shrink-0 rounded-full" style={{ backgroundColor: 'var(--border-strong)' }} />
        <div {...sheet.dragHandleProps} className="flex items-center justify-between px-4 pb-2 pt-2">
          <h2 id="cat-modal-title" className="font-display text-lg font-bold">
            {editingCategory ? 'Ubah Kategori' : 'Tambah Kategori'}
          </h2>
          <div className="flex items-center gap-1.5">
            {editingCategory && !isLockedSalary && (
              <button
                type="button"
                onClick={() => setConfirmArchive(true)}
                aria-label="Hapus kategori ini"
                className="pressable flex h-11 w-11 items-center justify-center rounded-full"
                style={{
                  backgroundColor: 'var(--danger-bg)',
                  color: 'var(--danger-fg)',
                }}
              >
                <AppIcon name="trash" size={18} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="pressable flex h-11 w-11 items-center justify-center rounded-full"
              style={{
                backgroundColor: 'var(--bg-surface-2)',
                color: 'var(--text-primary)',
              }}
            >
              <AppIcon name="close" size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-4 pb-4">
          {!editingCategory && (
            <div
              className="grid grid-cols-2 gap-1.5 rounded-2xl p-1"
              style={{ backgroundColor: 'var(--bg-surface-2)' }}
            >
              {(['expense', 'income'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setKind(k);
                    setIcon(k === 'expense' ? 'food' : 'bonus');
                  }}
                  className="pressable min-h-[42px] rounded-xl text-xs font-semibold"
                  style={{
                    backgroundColor: kind === k ? 'var(--fab-bg)' : 'transparent',
                    color: kind === k ? 'var(--fab-fg)' : 'var(--text-secondary)',
                  }}
                >
                  {k === 'expense' ? 'Kategori Pengeluaran' : 'Sumber Pemasukan'}
                </button>
              ))}
            </div>
          )}

          <div>
            <label
              htmlFor="cat-name-input"
              className="mb-1.5 block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Nama Kategori
            </label>
            <input
              id="cat-name-input"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              placeholder={kind === 'expense' ? 'Contoh: Konsumsi, Sedekah' : 'Contoh: Bonus, Dividen'}
              className="min-h-[46px] w-full rounded-xl border px-3.5 text-sm"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          {kind === 'expense' && (
            <>
              <div>
                <div className="mb-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                  Jenis Jatah Anggaran
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'fixed', label: 'Tetap (Rp)' },
                      { id: 'percentage', label: 'Persen (%)' },
                      { id: 'unlimited', label: 'Bebas' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setBudgetType(opt.id);
                        setError(null);
                      }}
                      className="pressable min-h-[44px] rounded-xl border text-xs font-semibold"
                      style={
                        budgetType === opt.id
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

              {budgetType !== 'unlimited' && (
                <div>
                  <label
                    htmlFor="cat-budget-value"
                    className="mb-1.5 block text-xs font-semibold"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {budgetType === 'percentage'
                      ? 'Persentase Jatah (%)'
                      : 'Batas Nominal per Periode (Rp)'}
                  </label>
                  <NumberField
                    // Remount when switching % vs Rp so the formatting style resets
                    key={budgetType}
                    id="cat-budget-value"
                    decimal={budgetType === 'percentage'}
                    value={budgetValue}
                    onValueChange={(_n, raw) => {
                      setBudgetValue(raw);
                      setError(null);
                    }}
                    placeholder={budgetType === 'percentage' ? 'Contoh: 2,5 atau 5' : 'Contoh: 1.500.000'}
                    className="num-tabular min-h-[46px] w-full rounded-xl border px-3.5 text-sm font-semibold"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                </div>
              )}

              {budgetType === 'percentage' && (
                <div>
                  <div className="mb-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Dihitung dari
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
                        onClick={() => setPercentageBase(opt.id)}
                        className="pressable min-h-[44px] rounded-xl border px-3 text-xs font-semibold"
                        style={
                          percentageBase === opt.id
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
              )}

              {budgetType !== 'unlimited' && (
                <label
                  className="flex min-h-[52px] cursor-pointer items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5"
                  style={{
                    backgroundColor: 'var(--bg-canvas)',
                    borderColor: showDailyAllowance
                      ? 'var(--safe-fg)'
                      : 'var(--border-subtle)',
                  }}
                >
                  <div>
                    <div className="text-xs font-semibold">
                      Pantau sisa jatah per hari
                    </div>
                    <div className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                      Cocok untuk Konsumsi/Makan agar tampil sisa harian otomatis sesuai sisa hari periode.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={showDailyAllowance}
                    onChange={(e) => setShowDailyAllowance(e.target.checked)}
                    className="h-5 w-5 shrink-0 accent-emerald-600"
                  />
                </label>
              )}

              <label
                className="flex min-h-[46px] cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <span className="text-xs font-medium">
                  Jadikan kategori bawaan saat tambah pengeluaran
                </span>
                <input
                  type="checkbox"
                  checked={makeDefault}
                  onChange={(e) => setMakeDefault(e.target.checked)}
                  className="h-5 w-5 accent-emerald-600"
                />
              </label>
            </>
          )}

          {/* Voice Note (VN) Keyword Mapping */}
          <div>
            <label
              htmlFor="cat-keywords-input"
              className="mb-1 block text-xs font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              Kata Kunci Otomatis untuk Suara / VN (pisah koma)
            </label>
            <textarea
              id="cat-keywords-input"
              rows={2}
              value={keywordsText}
              onChange={(e) => setKeywordsText(e.target.value)}
              placeholder="Contoh: parkir, bensin, tol, gojek, grab"
              className="w-full rounded-xl border px-3 py-2 text-xs leading-relaxed"
              style={{
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <p className="mt-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Jika kamu ucapkan atau ketik kata ini di VN (misal &quot;parkir 2rb&quot;), transaksi otomatis masuk ke kategori ini.
            </p>
          </div>

          {/* Icon picker: custom image / App Store logo, or a built-in icon */}
          <div>
            <div className="mb-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Ikon
            </div>

            <div
              className="mb-2 flex items-center gap-2.5 rounded-2xl border p-2.5"
              style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-subtle)' }}
            >
              <span
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white"
                style={{ backgroundColor: color }}
              >
                <CategoryGlyph icon={icon} imageUrl={customIcon} size={20} />
              </span>
              <div className="min-w-0 flex-1 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {customIcon ? 'Ikon custom terpasang' : 'Pakai ikon bawaan, atau ganti dengan gambar sendiri'}
              </div>
              {customIcon && (
                <button
                  type="button"
                  onClick={() => setCustomIcon(undefined)}
                  className="shrink-0 text-[11px] font-semibold"
                  style={{ color: 'var(--danger-fg)' }}
                >
                  Hapus
                </button>
              )}
            </div>

            <div className="mb-2 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => iconFileRef.current?.click()}
                className="pressable flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border text-[11.5px] font-semibold"
                style={{ backgroundColor: 'var(--bg-surface-2)', borderColor: 'var(--border-subtle)' }}
              >
                <AppIcon name="upload" size={14} />
                Upload gambar
              </button>
              <button
                type="button"
                onClick={() => setShowLogoSearch((v) => !v)}
                aria-pressed={showLogoSearch}
                className="pressable flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border text-[11.5px] font-semibold"
                style={{ backgroundColor: 'var(--bg-surface-2)', borderColor: 'var(--border-subtle)' }}
              >
                <AppIcon name="search" size={14} />
                Cari logo aplikasi
              </button>
            </div>
            <input
              ref={iconFileRef}
              type="file"
              accept="image/*"
              onChange={handleUploadIcon}
              className="hidden"
            />

            {showLogoSearch && (
              <div className="mb-2">
                <div className="flex gap-1.5">
                  <input
                    type="search"
                    aria-label="Cari logo aplikasi"
                    value={logoQuery}
                    onChange={(e) => setLogoQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSearchLogo();
                      }
                    }}
                    placeholder="Gojek, Shopee, Netflix, Indomaret..."
                    className="min-h-[38px] min-w-0 flex-1 rounded-xl border px-3 text-xs"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  />
                  <button
                    type="button"
                    disabled={logoSearching}
                    onClick={handleSearchLogo}
                    className="pressable min-h-[38px] shrink-0 rounded-xl px-3.5 text-xs font-bold disabled:opacity-60"
                    style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                  >
                    {logoSearching ? 'Cari...' : 'Cari'}
                  </button>
                </div>
                {logoResults.length > 0 && (
                  <div className="mt-2 flex gap-2 overflow-x-auto no-scrollbar pb-1">
                    {logoResults.map((app) => {
                      const picked = customIcon === app.iconUrl;
                      return (
                        <button
                          key={app.id}
                          type="button"
                          onClick={() => setCustomIcon(app.iconUrl)}
                          aria-pressed={picked}
                          className="pressable flex w-[66px] shrink-0 flex-col items-center gap-1 rounded-xl border p-1.5"
                          style={{
                            backgroundColor: picked ? 'var(--bg-surface-2)' : 'var(--bg-canvas)',
                            borderColor: picked ? 'var(--text-primary)' : 'var(--border-subtle)',
                          }}
                        >
                          <img src={app.iconUrl} alt="" className="h-10 w-10 rounded-[10px] object-cover" />
                          <span className="line-clamp-1 w-full text-center text-[9.5px] font-semibold">
                            {app.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            {logoError && (
              <p className="mb-2 text-[11px] font-medium" style={{ color: 'var(--warn-fg)' }}>
                {logoError}
              </p>
            )}

            <div className="grid grid-cols-5 gap-2">
              {iconOptions.map((ic) => (
                <button
                  key={ic}
                  type="button"
                  onClick={() => {
                    setIcon(ic);
                    setCustomIcon(undefined);
                  }}
                  aria-label={`Pilih ikon ${ic}`}
                  className="pressable flex h-11 items-center justify-center rounded-xl border"
                  style={
                    icon === ic && !customIcon
                      ? {
                          backgroundColor: color,
                          borderColor: color,
                          color: '#FFFFFF',
                        }
                      : {
                          backgroundColor: 'var(--bg-surface-2)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-primary)',
                        }
                  }
                >
                  <AppIcon name={ic} size={19} />
                </button>
              ))}
            </div>
          </div>

          {/* Verified WCAG AA Color picker */}
          <div>
            <div className="mb-1.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
              Warna Kartu
            </div>
            <div className="flex flex-wrap gap-2">
              {PASS_COLORS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setColor(c.hex)}
                  aria-label={`Warna ${c.label}`}
                  className="pressable flex h-10 w-10 items-center justify-center rounded-full border-2"
                  style={{
                    backgroundColor: c.hex,
                    borderColor: color === c.hex ? 'var(--text-primary)' : 'transparent',
                    color: '#FFFFFF',
                  }}
                >
                  {color === c.hex && <AppIcon name="check" size={16} />}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <p className="text-xs font-semibold" style={{ color: 'var(--danger-fg)' }}>
              {error}
            </p>
          )}
        </div>

        <div
          className="border-t px-4 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="submit"
            className="pressable min-h-[48px] w-full rounded-xl text-sm font-bold"
            style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
          >
            {editingCategory ? 'Simpan Kategori' : 'Tambah Kategori'}
          </button>
        </div>
      </form>

      <ConfirmDialog
        open={confirmArchive}
        title="Arsipkan kategori ini?"
        description="Kategori tidak akan muncul di pilihan baru, tetapi transaksi lama pada kategori ini tetap aman di riwayat."
        confirmLabel="Arsipkan"
        danger
        onCancel={() => setConfirmArchive(false)}
        onConfirm={() => {
          if (editingCategory) deleteCategory(editingCategory.id);
          setConfirmArchive(false);
          onClose();
        }}
      />
    </div>
    </ModalPortal>
  );
};
