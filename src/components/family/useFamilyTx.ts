import { useCallback } from 'react';
import './family.css';
import { useAppStore } from '../../store/useAppStore';
import type { Transaction } from '../../types/finance';

/**
 * Family-mode rules for one transaction row: who recorded it, and whether this device may
 * change it. In Pribadi everything stays editable and no recorder is shown.
 */
export function useFamilyTx() {
  const { workspaceMode, familyMe, memberById, canEditTransaction, showToast } = useAppStore();
  const inFamily = workspaceMode === 'family';

  /** "kamu" for my own records, the member's name otherwise; null outside family mode */
  const recorderName = useCallback(
    (tx: Transaction): string | null => {
      if (!inFamily || !tx.memberId) return null;
      if (familyMe && tx.memberId === familyMe.id) return 'kamu';
      return memberById(tx.memberId)?.name ?? 'anggota lama';
    },
    [inFamily, familyMe, memberById]
  );

  const canEdit = useCallback(
    (tx: Transaction): boolean => !inFamily || canEditTransaction(tx),
    [inFamily, canEditTransaction]
  );

  /** Runs `open` when the row may be changed, otherwise says why it cannot */
  const editOrExplain = useCallback(
    (tx: Transaction, open: () => void) => {
      if (canEdit(tx)) {
        open();
        return;
      }
      const who = recorderName(tx);
      showToast(
        who && who !== 'kamu'
          ? `Ini catatan ${who}. Cuma ${who} yang bisa ubah atau hapus.`
          : 'Catatan ini cuma bisa diubah oleh yang mencatatnya.',
        'neutral'
      );
    },
    [canEdit, recorderName, showToast]
  );

  return { inFamily, recorderName, canEdit, editOrExplain };
}

/** "Baru saja", "5 menit lalu", "2 jam lalu", "3 hari lalu" */
export function formatAgo(iso: string | null, now = Date.now()): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 1) return 'baru saja';
  if (min < 60) return `${min} menit lalu`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} jam lalu`;
  return `${Math.round(h / 24)} hari lalu`;
}
