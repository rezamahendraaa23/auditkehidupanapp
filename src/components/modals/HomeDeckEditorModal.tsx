import React, { useEffect, useMemo, useState } from 'react';
import { DEFAULT_HOME_DECK_CARDS } from '../../data/defaults';
import { useAppStore } from '../../store/useAppStore';
import { triggerActionHaptic, triggerKeyHaptic } from '../../engine/haptics';
import { useSheetMotion } from '../common/useSheetMotion';
import { ModalPortal } from '../common/ModalPortal';
import { AppIcon } from '../icons/Icons';
import { CategoryGlyph } from '../icons/CategoryGlyph';
import type { IconName } from '../../types/finance';

interface HomeDeckEditorModalProps {
  open: boolean;
  onClose: () => void;
}

interface CardOption {
  id: string;
  title: string;
  subtitle: string;
  icon: IconName;
  color: string;
  customIconDataUrl?: string;
}

const SMART_OPTIONS: CardOption[] = [
  {
    id: 'savings',
    title: 'Tabungan Periode',
    subtitle: 'Progres target tabungan atau target utama',
    icon: 'saving',
    color: '#157A4C',
  },
  {
    id: 'bills',
    title: 'Tagihan Rutin',
    subtitle: 'Sisa tagihan belum lunas periode ini',
    icon: 'bill',
    color: '#1958B8',
  },
  {
    id: 'top_expense',
    title: 'Pengeluaran Terbesar',
    subtitle: 'Pos otomatis dengan pengeluaran tertinggi',
    icon: 'wallet-budget',
    color: '#8F2D5E',
  },
  {
    id: 'daily_safe',
    title: 'Batas Aman Harian',
    subtitle: 'Batas belanja aman per hari hingga gajian',
    icon: 'calendar',
    color: '#0F6E7A',
  },
  {
    id: 'total_expense',
    title: 'Total Pengeluaran',
    subtitle: 'Total keluar & perbandingan periode lalu',
    icon: 'history',
    color: '#B82535',
  },
];

export const HomeDeckEditorModal: React.FC<HomeDeckEditorModalProps> = ({
  open,
  onClose,
}) => {
  const { state, updateSettings, showToast } = useAppStore();

  const currentSaved = useMemo(() => {
    const raw = state.settings.homeDeckCards;
    return Array.isArray(raw) && raw.length > 0 ? raw.slice(0, 3) : [...DEFAULT_HOME_DECK_CARDS];
  }, [state.settings.homeDeckCards]);

  const [selectedIds, setSelectedIds] = useState<string[]>(currentSaved);
  const sheet = useSheetMotion(open, onClose);

  useEffect(() => {
    if (!open) return;
    setSelectedIds(currentSaved);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [open, currentSaved, onClose]);

  const categoryOptions: CardOption[] = useMemo(
    () =>
      state.categories
        .filter((c) => c.kind === 'expense' && !c.deletedAt)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((c) => ({
          id: `cat:${c.id}`,
          title: c.name,
          subtitle:
            c.budgetType === 'fixed'
              ? `Batas Rp${c.budgetValue.toLocaleString('id-ID')}${c.showDailyAllowance ? ' · Harian' : ''}`
              : c.budgetType === 'percentage'
                ? `Jatah ${c.budgetValue}%`
                : 'Kategori bebas tanpa batas',
          icon: c.icon,
          color: c.color,
          customIconDataUrl: c.customIconDataUrl,
        })),
    [state.categories]
  );

  const goalOptions: CardOption[] = useMemo(
    () =>
      state.savingsGoals
        .filter((g) => !g.deletedAt)
        .map((g) => ({
          id: `goal:${g.id}`,
          title: g.name,
          subtitle: `Target Rp${g.targetAmount.toLocaleString('id-ID')}`,
          icon: g.icon,
          color: g.color,
        })),
    [state.savingsGoals]
  );

  const optionMap = useMemo(() => {
    const m = new Map<string, CardOption>();
    for (const o of SMART_OPTIONS) m.set(o.id, o);
    for (const o of categoryOptions) m.set(o.id, o);
    for (const o of goalOptions) m.set(o.id, o);
    return m;
  }, [categoryOptions, goalOptions]);

  if (!sheet.mounted) return null;

  const toggleCard = (id: string) => {
    triggerKeyHaptic();
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((x) => x !== id);
      }
      if (prev.length >= 3) {
        return [...prev.slice(0, 2), id];
      }
      return [...prev, id];
    });
  };

  const moveSlot = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= selectedIds.length) return;
    triggerKeyHaptic();
    setSelectedIds((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const handleSave = () => {
    if (selectedIds.length === 0) return;
    updateSettings({ homeDeckCards: selectedIds.slice(0, 3) });
    triggerActionHaptic();
    showToast('Susunan 3 kartu depan disimpan.', 'success');
    onClose();
  };

  const renderOptionGroup = (heading: string, options: CardOption[]) => {
    if (options.length === 0) return null;
    return (
      <div className="space-y-1.5">
        <div
          className="text-[11px] font-bold uppercase tracking-wider"
          style={{ color: 'var(--text-muted)' }}
        >
          {heading}
        </div>
        <div className="space-y-1.5">
          {options.map((opt) => {
            const slotIdx = selectedIds.indexOf(opt.id);
            const active = slotIdx >= 0;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => toggleCard(opt.id)}
                className="pressable flex w-full items-center justify-between gap-2.5 rounded-2xl border px-3 py-2.5 text-left transition-colors"
                style={{
                  backgroundColor: active ? 'var(--bg-surface-2)' : 'var(--bg-canvas)',
                  borderColor: active ? 'var(--text-primary)' : 'var(--border-subtle)',
                }}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white"
                    style={{ backgroundColor: opt.color }}
                  >
                    <CategoryGlyph
                      icon={opt.icon}
                      imageUrl={opt.customIconDataUrl}
                      size={15}
                    />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold">{opt.title}</div>
                    <div
                      className="truncate text-[10.5px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {opt.subtitle}
                    </div>
                  </div>
                </div>
                <span
                  className="num-tabular flex h-6 min-w-[24px] shrink-0 items-center justify-center rounded-full px-2 text-[11px] font-bold"
                  style={
                    active
                      ? { backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }
                      : {
                          backgroundColor: 'var(--bg-surface-2)',
                          color: 'var(--text-muted)',
                        }
                  }
                >
                  {active ? `#${slotIdx + 1}` : '+'}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="home-deck-editor-title"
      >
        <div
          ref={sheet.overlayRef}
          aria-hidden="true"
          className="absolute inset-0 bg-black/70"
          style={sheet.overlayStyle}
          onClick={onClose}
        />
        <div
          ref={sheet.panelRef as React.Ref<HTMLDivElement>}
          className="relative flex max-h-[86dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[26px] border sm:rounded-[26px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
            paddingBottom: 'calc(var(--safe-bottom) + 8px)',
            ...sheet.panelStyle,
          }}
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-2 h-[5px] w-10 shrink-0 rounded-full"
            style={{ backgroundColor: 'var(--border-strong)' }}
          />
          {/* Header (draggable handle) */}
          <div {...sheet.dragHandleProps} className="flex items-center justify-between px-4 pb-2 pt-2">
          <div>
            <h2 id="home-deck-editor-title" className="font-display text-base font-bold">
              Atur 3 Kartu Sorotan Depan
            </h2>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Pilih hingga 3 kartu favorit untuk muncul di halaman Ringkasan.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan kartu"
            className="pressable flex h-10 w-10 items-center justify-center rounded-full"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              color: 'var(--text-primary)',
            }}
          >
            <AppIcon name="close" size={17} />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 pb-4 pt-1">
          {/* Active Slots Order */}
          <div
            className="space-y-1.5 rounded-2xl border p-3"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span style={{ color: 'var(--text-secondary)' }}>
                Kartu Terpilih ({selectedIds.length}/3)
              </span>
              <button
                type="button"
                onClick={() => {
                  triggerKeyHaptic();
                  setSelectedIds([...DEFAULT_HOME_DECK_CARDS]);
                }}
                className="font-semibold underline"
                style={{ color: 'var(--text-muted)' }}
              >
                Reset Bawaan
              </button>
            </div>

            {selectedIds.length === 0 ? (
              <div
                className="py-2 text-center text-xs"
                style={{ color: 'var(--text-muted)' }}
              >
                Pilih minimal 1 kartu dari daftar di bawah.
              </div>
            ) : (
              <div className="space-y-1.5">
                {selectedIds.map((id, idx) => {
                  const opt = optionMap.get(id);
                  if (!opt) return null;
                  return (
                    <div
                      key={id}
                      className="flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="num-tabular flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
                          style={{
                            backgroundColor: 'var(--fab-bg)',
                            color: 'var(--fab-fg)',
                          }}
                        >
                          {idx + 1}
                        </span>
                        <span className="truncate text-xs font-bold">{opt.title}</span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveSlot(idx, -1)}
                          aria-label={`Pindahkan ${opt.title} ke atas`}
                          className="pressable flex h-7 w-7 items-center justify-center rounded-lg border disabled:opacity-35"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <AppIcon name="chevron-up" size={13} />
                        </button>
                        <button
                          type="button"
                          disabled={idx === selectedIds.length - 1}
                          onClick={() => moveSlot(idx, 1)}
                          aria-label={`Pindahkan ${opt.title} ke bawah`}
                          className="pressable flex h-7 w-7 items-center justify-center rounded-lg border disabled:opacity-35"
                          style={{ borderColor: 'var(--border-subtle)' }}
                        >
                          <AppIcon name="chevron-down" size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCard(id)}
                          aria-label={`Hapus ${opt.title} dari sorotan`}
                          className="pressable flex h-7 w-7 items-center justify-center rounded-lg"
                          style={{ color: 'var(--danger-fg)' }}
                        >
                          <AppIcon name="close" size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {renderOptionGroup('Ringkasan Pintar', SMART_OPTIONS)}
          {renderOptionGroup('Kategori Pengeluaran', categoryOptions)}
          {renderOptionGroup('Target Tabungan', goalOptions)}
        </div>

        {/* Footer Save Button */}
        <div
          className="shrink-0 border-t px-4 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={handleSave}
            className="pressable min-h-[48px] w-full rounded-xl text-sm font-bold disabled:opacity-45"
            style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
          >
            Simpan {selectedIds.length} Kartu Depan
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
