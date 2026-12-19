import React, { useEffect, useMemo, useState } from 'react';
import { DEFAULT_HOME_DECK_CARDS } from '../../data/defaults';
import { useAppStore } from '../../store/useAppStore';
import { useSheetMotion } from '../common/useSheetMotion';
import { ModalPortal } from '../common/ModalPortal';
import { AppIcon } from '../icons/Icons';
import { mutedColor } from '../cards/dailySeries';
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
    title: 'Tabungan periode',
    subtitle: 'Progres target tabungan atau target utama',
    icon: 'saving',
    color: '#157A4C',
  },
  {
    id: 'bills',
    title: 'Tagihan rutin',
    subtitle: 'Sisa tagihan belum lunas periode ini',
    icon: 'bill',
    color: '#1958B8',
  },
  {
    id: 'top_expense',
    title: 'Pengeluaran terbesar',
    subtitle: 'Pos otomatis dengan pengeluaran tertinggi',
    icon: 'wallet-budget',
    color: '#8F2D5E',
  },
  {
    id: 'daily_safe',
    title: 'Batas aman harian',
    subtitle: 'Batas belanja aman per hari hingga gajian',
    icon: 'calendar',
    color: '#0F6E7A',
  },
  {
    id: 'total_expense',
    title: 'Total pengeluaran',
    subtitle: 'Total keluar dan perbandingan periode lalu',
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
              ? `Batas Rp${c.budgetValue.toLocaleString('id-ID')}${c.showDailyAllowance ? ', harian' : ''}`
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
          subtitle: g.targetAmount > 0 ? `Target Rp${g.targetAmount.toLocaleString('id-ID')}` : 'Tanpa target',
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
    showToast('Susunan 3 kartu depan disimpan.', 'success');
    onClose();
  };

  const renderOptionGroup = (heading: string, options: CardOption[]) => {
    if (options.length === 0) return null;
    return (
      <div className="space-y-1.5">
        <div className="pt-2 text-[12.5px] font-semibold" style={{ color: 'var(--text-muted)' }}>
          {heading}
        </div>
        <div style={{ borderTop: '1px solid var(--line)' }}>
          {options.map((opt) => {
            const slotIdx = selectedIds.indexOf(opt.id);
            const active = slotIdx >= 0;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => toggleCard(opt.id)}
                aria-pressed={active}
                className="flex min-h-[56px] w-full items-center justify-between gap-3 py-2.5 text-left active:opacity-60"
                style={{ borderBottom: '1px solid var(--line)' }}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: mutedColor(opt.color) }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[14px] font-semibold">{opt.title}</div>
                    <div
                      className="truncate text-[12px]"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {opt.subtitle}
                    </div>
                  </div>
                </div>
                <span
                  className="num-tabular flex h-7 min-w-[28px] shrink-0 items-center justify-center rounded-full px-2 text-[12px] font-semibold"
                  style={
                    active
                      ? { backgroundColor: 'var(--ink)', color: 'var(--on-ink)' }
                      : { border: '1px solid var(--line-2)', color: 'var(--text-muted)' }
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
          className="absolute inset-0 bg-black/60"
          style={sheet.overlayStyle}
          onClick={onClose}
        />
        <div
          ref={sheet.panelRef as React.Ref<HTMLDivElement>}
          className="relative flex max-h-[86dvh] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[26px] sm:rounded-[26px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            paddingBottom: 'calc(var(--safe-bottom) + 8px)',
            ...sheet.panelStyle,
          }}
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-3 h-1 w-9 shrink-0 rounded-full"
            style={{ backgroundColor: 'var(--line-2)' }}
          />
          {/* Header (draggable handle) */}
          <div {...sheet.dragHandleProps} className="flex items-center justify-between px-[22px] pb-2 pt-3">
          <div>
            <h2 id="home-deck-editor-title" className="font-display text-[17px] font-medium">
              Atur kartu sorotan
            </h2>
            <p className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
              Pilih sampai 3 kartu yang muncul di Ringkasan.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan kartu"
            className="pressable -mr-2 flex h-11 w-11 items-center justify-center rounded-full"
            style={{ color: 'var(--text-secondary)' }}
          >
            <AppIcon name="close" size={17} />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-[22px] pb-4 pt-1">
          {/* Active Slots Order */}
          <div
            className="space-y-1.5 rounded-[18px] p-3"
            style={{ border: '1px solid color-mix(in srgb, var(--accent) 28%, transparent)' }}
          >
            <div className="flex items-center justify-between text-[12.5px] font-semibold">
              <span style={{ color: 'var(--text-secondary)' }}>
                Kartu terpilih ({selectedIds.length}/3)
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedIds([...DEFAULT_HOME_DECK_CARDS]);
                }}
                className="min-h-[36px] font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Kembalikan bawaan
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
                      className="flex items-center justify-between gap-2 py-1"
                      style={idx > 0 ? { borderTop: '1px solid var(--line)' } : undefined}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="num-tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-display text-[13px]"
                          style={{ color: 'var(--accent)' }}
                        >
                          {idx + 1}
                        </span>
                        <span className="truncate text-[14px] font-semibold">{opt.title}</span>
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

          {renderOptionGroup('Ringkasan pintar', SMART_OPTIONS)}
          {renderOptionGroup('Kategori pengeluaran', categoryOptions)}
          {renderOptionGroup('Target tabungan', goalOptions)}
        </div>

        {/* Footer Save Button */}
        <div
          className="shrink-0 border-t px-[22px] py-3"
          style={{ borderColor: 'var(--line)' }}
        >
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={handleSave}
            className="pressable min-h-[52px] w-full rounded-full text-sm font-bold disabled:opacity-45"
            style={{ backgroundColor: 'var(--ink)', color: 'var(--on-ink)' }}
          >
            Simpan {selectedIds.length} kartu
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
