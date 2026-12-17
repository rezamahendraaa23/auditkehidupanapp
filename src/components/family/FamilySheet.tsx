import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { useSheetMotion } from '../common/useSheetMotion';
import { ModalPortal } from '../common/ModalPortal';
import { NumberField } from '../common/NumberField';
import { Switch } from '../common/Switch';
import { ConfirmDialog } from '../modals/ConfirmDialog';
import { AppIcon } from '../icons/Icons';
import { useAppStore } from '../../store/useAppStore';
import type { FamilyMember, FamilyPayMode } from '../../types/family';
import { formatAgo } from './useFamilyTx';
import './family.css';

interface FamilySheetProps {
  open: boolean;
  onClose: () => void;
  /** Leads to Pengaturan > Cadangan, where the pengelola sets up the Google Sheet */
  onOpenBackupSetup: () => void;
}

type View = 'intro' | 'create' | 'join';

const PAY_MODES: Array<{ id: FamilyPayMode; title: string; desc: string }> = [
  {
    id: 'single',
    title: 'Satu tanggal gajian',
    desc: 'Disarankan. Satu tanggal dan satu kantong uang untuk semua. Gaji anggota lain masuk sebagai pemasukan keluarga.',
  },
  {
    id: 'each',
    title: 'Masing-masing punya tanggal gajian',
    desc: 'Yang gajian punya periodenya sendiri. Tampilan Keluarga tetap dihitung dari tanggal gajian keluarga.',
  },
];

/** Pay dates are 1 to 28: '' while empty, 0 while half typed */
const clampDay = (n: number, raw: string): number | '' =>
  raw === '' ? '' : Math.min(28, Math.max(0, Math.round(n)));
const validDay = (d: number | '') => typeof d === 'number' && d >= 1 && d <= 28;
const DAY_ERROR = 'Tanggal gajian diisi 1 sampai 28 (gajian akhir bulan pilih 28).';

const PayModeChoice: React.FC<{
  value: FamilyPayMode;
  onChange: (m: FamilyPayMode) => void;
  disabled?: boolean;
}> = ({ value, onChange, disabled }) => (
  <div role="group" aria-label="Cara gajian" className="fm-modes">
    {PAY_MODES.map((m) => (
      <button
        key={m.id}
        type="button"
        aria-pressed={value === m.id}
        disabled={disabled}
        onClick={() => onChange(m.id)}
      >
        <b>{m.title}</b>
        <span>{m.desc}</span>
      </button>
    ))}
  </div>
);

/** "Saya punya gajian sendiri" with its on/off switch */
const EarnsRow: React.FC<{ checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }> = ({
  checked,
  onChange,
  disabled,
}) => (
  <div className="fm-row">
    <span className="fm-t">
      <b>Saya punya gajian sendiri</b>
      <span>{checked ? 'Gaji kamu ikut dicatat di buku keluarga' : 'Kamu memakai uang keluarga'}</span>
    </span>
    <Switch checked={checked} onChange={onChange} label="Saya punya gajian sendiri" disabled={disabled} />
  </div>
);

type Confirm =
  | { kind: 'remove'; member: FamilyMember }
  | { kind: 'rotate' }
  | { kind: 'leave' }
  | null;

export const FamilySheet: React.FC<FamilySheetProps> = ({ open, onClose, onOpenBackupSetup }) => {
  const store = useAppStore();
  const {
    state,
    showToast,
    familyLink,
    familyMembers,
    familyMe,
    familySyncing,
    familySyncError,
    familyLastSyncedAt,
    createFamily,
    joinFamily,
    getFamilyInviteMessage,
    syncFamilyNow,
    updateMyFamilyProfile,
    removeFamilyMember,
    leaveFamily,
    rotateFamilyInvite,
    familyPayMode,
    updateFamilySettings,
    familyServerOutdated,
  } = store;
  const sheet = useSheetMotion(open, onClose);
  // The family's own pay date. In 'single' mode it is also the payday the screens show.
  const familyPayday: number | null = store.familyPayday;

  const [view, setView] = useState<View>('intro');
  const [familyName, setFamilyName] = useState('');
  const [myName, setMyName] = useState('');
  const [inviteText, setInviteText] = useState('');
  const [payday, setPayday] = useState<number | ''>(state.settings.defaultPayday || '');
  const [payMode, setPayMode] = useState<FamilyPayMode>('single');
  const [famPayday, setFamPayday] = useState<number | ''>(state.settings.defaultPayday || '');
  const [myEarns, setMyEarns] = useState(true);
  const [joinEarns, setJoinEarns] = useState(true);
  const [famNameDraft, setFamNameDraft] = useState('');
  const [famPaydayDraft, setFamPaydayDraft] = useState<number | ''>('');
  const [myPaydayDraft, setMyPaydayDraft] = useState<number | ''>('');
  const [pending, setPending] = useState<null | 'create' | 'join' | 'sync' | 'rotate' | 'share'>(null);
  const [error, setError] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [confirm, setConfirm] = useState<Confirm>(null);

  const isPengelola = familyLink?.role === 'pengelola';
  const backupReady = Boolean(state.settings.syncEndpointUrl?.trim() && state.settings.syncKey?.trim());

  // Every opening starts fresh on the intro (or on the family, when there is one)
  useEffect(() => {
    if (!open) return;
    setView('intro');
    setError(null);
    setConfirm(null);
  }, [open]);

  useEffect(() => {
    setNameDraft(familyMe?.name ?? '');
  }, [familyMe?.name]);
  useEffect(() => {
    setFamNameDraft(familyLink?.familyName ?? '');
  }, [familyLink?.familyName]);
  useEffect(() => {
    setFamPaydayDraft(familyPayday ?? '');
  }, [familyPayday]);
  useEffect(() => {
    setMyPaydayDraft(familyMe?.payday ?? '');
  }, [familyMe?.payday]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirm) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, confirm]);

  if (!sheet.mounted) return null;

  const busy = pending !== null;

  const go = (next: View) => {
    setError(null);
    setView(next);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const fName = familyName.trim();
    const mName = myName.trim();
    if (!fName || !mName) {
      setError('Isi nama keluarga dan nama kamu dulu.');
      return;
    }
    if (!validDay(famPayday)) {
      setError(DAY_ERROR);
      return;
    }
    setError(null);
    setPending('create');
    try {
      const res = await createFamily({
        familyName: fName,
        myName: mName,
        payMode,
        familyPayday: famPayday as number,
        myEarns,
      });
      if (res.ok) showToast(res.message || 'Keluarga siap. Sekarang undang anggotanya.', 'success');
      else setError(res.message || 'Keluarga belum bisa dibuat. Coba lagi.');
    } catch {
      setError('Koneksi ke Google Sheet gagal. Cek internet lalu coba lagi.');
    } finally {
      setPending(null);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const mName = myName.trim();
    if (!inviteText.trim()) {
      setError('Tempel dulu pesan undangan dari pengelola.');
      return;
    }
    if (!mName) {
      setError('Isi nama kamu dulu.');
      return;
    }
    if (joinEarns && !validDay(payday)) {
      setError(DAY_ERROR);
      return;
    }
    setError(null);
    setPending('join');
    try {
      const res = await joinFamily(inviteText, {
        myName: mName,
        payday: joinEarns ? (payday as number) : null,
      });
      if (res.ok) showToast(res.message || 'Kamu sudah masuk ke buku keluarga.', 'success');
      else setError(res.message || 'Belum bisa gabung. Cek lagi pesan undangannya.');
    } catch {
      setError('Koneksi gagal. Cek internet lalu coba lagi.');
    } finally {
      setPending(null);
    }
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setInviteText(text);
        setError(null);
      } else {
        showToast('Papan klip kosong. Salin dulu pesan undangannya.', 'neutral');
      }
    } catch {
      showToast('Tidak bisa membaca papan klip. Tahan kotaknya lalu pilih Tempel.', 'neutral');
    }
  };

  const canPaste = typeof navigator !== 'undefined' && typeof navigator.clipboard?.readText === 'function';

  const handleSync = async () => {
    if (busy || familySyncing) return;
    setPending('sync');
    try {
      await syncFamilyNow(); // reports the result with its own toast
    } catch {
      showToast('Sinkron gagal. Coba lagi sebentar lagi.', 'danger');
    } finally {
      setPending(null);
    }
  };

  const copyInvite = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Pesan undangan tersalin. Tempel di WhatsApp ya.', 'success');
    } catch {
      showToast('Gagal menyalin otomatis. Coba lagi.', 'danger');
    }
  };

  const handleInvite = async () => {
    if (busy) return;
    const text = getFamilyInviteMessage();
    if (!text) {
      showToast('Kode undangan belum siap. Sinkronkan dulu lalu coba lagi.', 'neutral');
      return;
    }
    setPending('share');
    try {
      if (Capacitor.isNativePlatform()) {
        await Share.share({ title: 'Undangan keluarga RÉKA', text, dialogTitle: 'Kirim undangan' });
        return;
      }
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: 'Undangan keluarga RÉKA', text });
        return;
      }
      await copyInvite(text);
    } catch (err) {
      // Closing the share sheet is not a failure; anything else falls back to copying
      const msg = String((err as Error)?.message ?? err).toLowerCase();
      if (!msg.includes('cancel') && (err as Error)?.name !== 'AbortError') await copyInvite(text);
    } finally {
      setPending(null);
    }
  };

  const handleSaveName = () => {
    const next = nameDraft.trim();
    if (!next || next === familyMe?.name) return;
    updateMyFamilyProfile({ name: next });
    showToast('Nama kamu diperbarui.', 'success');
  };

  const handleSaveFamilyName = () => {
    const next = famNameDraft.trim();
    if (!next || next === familyLink?.familyName) return;
    updateFamilySettings({ familyName: next });
    showToast('Nama keluarga diperbarui.', 'success');
  };

  const handlePayMode = (m: FamilyPayMode) => {
    if (m === familyPayMode) return;
    updateFamilySettings({ payMode: m });
    showToast(
      m === 'single'
        ? 'Sekarang semua ikut satu tanggal gajian keluarga.'
        : 'Sekarang yang gajian punya periodenya sendiri.',
      'success'
    );
  };

  const handleSaveFamilyPayday = () => {
    if (!validDay(famPaydayDraft)) {
      showToast(DAY_ERROR, 'danger');
      return;
    }
    updateFamilySettings({ familyPayday: famPaydayDraft as number });
    showToast(`Tanggal gajian keluarga jadi tanggal ${famPaydayDraft}.`, 'success');
  };

  const myEarnsNow = familyMe?.earns !== false;
  const handleMyEarns = (next: boolean) => {
    if (next && !validDay(myPaydayDraft)) {
      updateMyFamilyProfile({ earns: true, payday: state.settings.defaultPayday || 28 });
    } else {
      updateMyFamilyProfile({ earns: next });
    }
    showToast(next ? 'Gajian kamu dicatat.' : 'Kamu tercatat tidak gajian sendiri.', 'success');
  };

  const handleSaveMyPayday = () => {
    if (!validDay(myPaydayDraft)) {
      showToast(DAY_ERROR, 'danger');
      return;
    }
    updateMyFamilyProfile({ payday: myPaydayDraft as number });
    showToast(`Tanggal gajian kamu jadi tanggal ${myPaydayDraft}.`, 'success');
  };

  const runConfirm = async () => {
    const c = confirm;
    setConfirm(null);
    if (!c) return;
    if (c.kind === 'remove') {
      // The store confirms with its own toast
      removeFamilyMember(c.member.id);
    } else if (c.kind === 'leave') {
      leaveFamily();
      onClose();
    } else if (c.kind === 'rotate') {
      setPending('rotate');
      try {
        const res = await rotateFamilyInvite();
        showToast(
          res.message || (res.ok ? 'Kode undangan baru siap.' : 'Kode belum bisa diganti.'),
          res.ok ? 'success' : 'danger'
        );
      } catch {
        showToast('Koneksi gagal. Kode lama masih berlaku.', 'danger');
      } finally {
        setPending(null);
      }
    }
  };

  const syncLine = familySyncing || pending === 'sync'
    ? 'Menyinkronkan...'
    : familySyncError
      ? familySyncError
      : familyLastSyncedAt
        ? `Tersinkron ${formatAgo(familyLastSyncedAt)}`
        : 'Belum pernah sinkron';

  const title = familyLink
    ? familyLink.familyName
    : view === 'create'
      ? 'Buat keluarga'
      : view === 'join'
        ? 'Gabung keluarga'
        : 'Mode Keluarga';

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="family-sheet-title"
      >
        <div
          ref={sheet.overlayRef}
          aria-hidden="true"
          className="absolute inset-0 bg-black/60"
          style={sheet.overlayStyle}
          onClick={busy ? undefined : onClose}
        />
        <div
          ref={sheet.panelRef as React.Ref<HTMLDivElement>}
          className="relative flex max-h-[90%] w-full max-w-[440px] flex-col overflow-hidden rounded-t-[26px] sm:rounded-[26px]"
          style={{ backgroundColor: 'var(--bg-surface)', paddingBottom: 'var(--safe-bottom)', ...sheet.panelStyle }}
        >
          <div aria-hidden="true" className="mx-auto mt-3 h-1 w-9 rounded-full" style={{ backgroundColor: 'var(--line-2)' }} />
          <div {...sheet.dragHandleProps} className="flex items-start justify-between gap-3 px-[22px] pb-2 pt-4">
            <div className="min-w-0">
              {!familyLink && view !== 'intro' && (
                <button
                  type="button"
                  onClick={() => go('intro')}
                  disabled={busy}
                  className="fm-textbtn -ml-1 mb-1 flex items-center gap-0.5"
                  style={{ minHeight: 32 }}
                >
                  <AppIcon name="chevron-left" size={16} />
                  Kembali
                </button>
              )}
              {familyLink && (
                <div className="text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                  Keluarga, kamu {isPengelola ? 'pengelola' : 'anggota'}
                </div>
              )}
              <h2
                id="family-sheet-title"
                className="truncate font-display text-[22px] font-medium"
                style={{ letterSpacing: '-0.015em' }}
              >
                {title}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              aria-label="Tutup"
              className="pressable -mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full disabled:opacity-45"
              style={{ color: 'var(--text-secondary)' }}
            >
              <AppIcon name="close" size={18} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-[22px] pb-6 pt-2">
            {familyLink ? (
              <>
                {/* Sync status */}
                <div className="flex items-center justify-between gap-3 py-2">
                  <p
                    role="status"
                    className="min-w-0 text-[12.5px] leading-snug"
                    style={{ color: familySyncError ? 'var(--over)' : 'var(--text-muted)' }}
                  >
                    {syncLine}
                  </p>
                  <button
                    type="button"
                    className="fm-textbtn shrink-0"
                    onClick={handleSync}
                    disabled={busy || familySyncing}
                  >
                    Sinkronkan sekarang
                  </button>
                </div>

                {isPengelola ? (
                  <>
                    <h3 className="fm-h3">Pengaturan keluarga</h3>
                    <label className="fm-field">
                      <span>Nama keluarga</span>
                      <div className="flex gap-2">
                        <input
                          className="fm-input"
                          value={famNameDraft}
                          maxLength={40}
                          autoComplete="off"
                          onChange={(e) => setFamNameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveFamilyName();
                          }}
                        />
                        <button
                          type="button"
                          className="fm-ghost shrink-0"
                          onClick={handleSaveFamilyName}
                          disabled={!famNameDraft.trim() || famNameDraft.trim() === familyLink.familyName}
                        >
                          Simpan
                        </button>
                      </div>
                    </label>

                    <div className="fm-field mt-4">
                      <span>Cara gajian</span>
                      <PayModeChoice
                        value={familyPayMode}
                        onChange={handlePayMode}
                        disabled={busy || familyServerOutdated}
                      />
                      {familyServerOutdated && (
                        <p className="fm-note">
                          Apps Script di Google Sheet kamu masih versi lama, jadi cara gajian dan
                          status tidak gajian belum ikut tersimpan. Perbarui Code.gs lalu deploy
                          versi baru dulu.
                        </p>
                      )}
                    </div>

                    <label className="fm-field mt-4">
                      <span>Tanggal gajian keluarga</span>
                      <div className="flex gap-2">
                        <NumberField
                          className="fm-input num-tabular"
                          value={famPaydayDraft}
                          emptyWhenZero
                          maxLength={2}
                          placeholder="1 sampai 28"
                          onValueChange={(n, raw) => setFamPaydayDraft(clampDay(n, raw))}
                        />
                        <button
                          type="button"
                          className="fm-ghost shrink-0"
                          onClick={handleSaveFamilyPayday}
                          disabled={famPaydayDraft === (familyPayday ?? '')}
                        >
                          Simpan
                        </button>
                      </div>
                    </label>
                    <p className="mt-2 text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {familyPayMode === 'single'
                        ? 'Periode semua anggota mulai dari tanggal ini.'
                        : 'Dipakai untuk tampilan Keluarga. Yang gajian tetap memakai tanggalnya sendiri.'}
                    </p>
                  </>
                ) : (
                  <div className="fm-note mt-2">
                    {familyPayMode === 'single'
                      ? `Keluarga ini memakai satu tanggal gajian${familyPayday ? `, tanggal ${familyPayday}` : ''}. Semua anggota berbagi satu kantong uang.`
                      : 'Di keluarga ini yang gajian punya periodenya sendiri. Cara gajian diatur oleh pengelola.'}
                  </div>
                )}

                <h3 className="fm-h3">Anggota ({familyMembers.length})</h3>
                {familyPayMode === 'single' && familyPayday && (
                  <p className="mb-2 text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                    Gajian keluarga tanggal {familyPayday}
                  </p>
                )}
                <div style={{ borderTop: '1px solid var(--line)' }}>
                  {familyMembers.map((m) => {
                    const isMe = familyMe?.id === m.id;
                    const earns = m.earns !== false;
                    const payLine = !earns
                      ? 'Tidak gajian'
                      : familyPayMode === 'single'
                        ? 'Punya gajian'
                        : `Gajian tgl ${m.payday}`;
                    return (
                      <div key={m.id} className="fm-member">
                        <span aria-hidden="true" className="fm-dot" style={{ backgroundColor: m.color, width: 9, height: 9 }} />
                        <span className="fm-t">
                          <b>
                            {m.name}
                            {isMe && <span className="fm-me">kamu</span>}
                          </b>
                          <span>
                            {m.role === 'pengelola' ? 'Pengelola' : 'Anggota'}, {payLine.charAt(0).toLowerCase() + payLine.slice(1)}
                          </span>
                        </span>
                        {isPengelola && !isMe && (
                          <button
                            type="button"
                            className="fm-textbtn fm-danger"
                            disabled={busy}
                            onClick={() => setConfirm({ kind: 'remove', member: m })}
                            aria-label={`Keluarkan ${m.name}`}
                          >
                            Keluarkan
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className="fm-primary mt-5"
                  onClick={handleInvite}
                  disabled={busy}
                >
                  <AppIcon name="send" size={16} />
                  {pending === 'share' ? 'Menyiapkan...' : 'Undang lewat WhatsApp'}
                </button>
                <p className="mt-2 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
                  Anggota baru tinggal salin pesannya, lalu pilih Gabung keluarga.
                </p>

                <h3 className="fm-h3">Kamu di keluarga</h3>
                <label className="fm-field">
                  <span>Nama kamu</span>
                  <div className="flex gap-2">
                    <input
                      id="family-my-name"
                      className="fm-input"
                      value={nameDraft}
                      maxLength={30}
                      autoComplete="off"
                      onChange={(e) => setNameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveName();
                      }}
                    />
                    <button
                      type="button"
                      className="fm-ghost shrink-0"
                      onClick={handleSaveName}
                      disabled={!nameDraft.trim() || nameDraft.trim() === familyMe?.name}
                    >
                      Simpan
                    </button>
                  </div>
                </label>
                <div className="mt-2">
                  <EarnsRow checked={myEarnsNow} onChange={handleMyEarns} disabled={busy} />
                </div>
                {myEarnsNow && (
                  <>
                    <label className="fm-field mt-3">
                      <span>Tanggal gajian kamu</span>
                      <div className="flex gap-2">
                        <NumberField
                          className="fm-input num-tabular"
                          value={myPaydayDraft}
                          emptyWhenZero
                          maxLength={2}
                          placeholder="1 sampai 28"
                          onValueChange={(n, raw) => setMyPaydayDraft(clampDay(n, raw))}
                        />
                        <button
                          type="button"
                          className="fm-ghost shrink-0"
                          onClick={handleSaveMyPayday}
                          disabled={myPaydayDraft === (familyMe?.payday ?? '')}
                        >
                          Simpan
                        </button>
                      </div>
                    </label>
                    <p className="mt-2 text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {familyPayMode === 'single'
                        ? 'Baru dipakai kalau keluarga memakai cara Masing-masing punya tanggal gajian. Sekarang semua ikut tanggal gajian keluarga.'
                        : 'Periode kamu dihitung dari tanggal ini, terpisah dari anggota lain.'}
                    </p>
                  </>
                )}

                {isPengelola && (
                  <>
                    <h3 className="fm-h3">Kode undangan</h3>
                    <div className="flex items-center justify-between gap-3">
                      <p className="min-w-0 text-[12.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                        Ganti kalau pesan undangan tersebar ke orang yang salah.
                      </p>
                      <button
                        type="button"
                        className="fm-ghost shrink-0"
                        disabled={busy}
                        onClick={() => setConfirm({ kind: 'rotate' })}
                      >
                        {pending === 'rotate' ? 'Mengganti...' : 'Ganti kode'}
                      </button>
                    </div>
                  </>
                )}

                <div className="mt-8 border-t pt-2" style={{ borderColor: 'var(--line)' }}>
                  <button
                    type="button"
                    className="fm-textbtn fm-danger"
                    disabled={busy}
                    onClick={() => setConfirm({ kind: 'leave' })}
                  >
                    Keluar dari keluarga
                  </button>
                </div>
              </>
            ) : view === 'intro' ? (
              <>
                <p className="text-[13.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  Satu buku bareng keluarga. Tiap orang mencatat dari HP sendiri, dan kamu bisa
                  lihat siapa pakai berapa.
                </p>
                <div className="mt-4" style={{ borderTop: '1px solid var(--line)' }}>
                  <button type="button" className="fm-choice" onClick={() => go('create')}>
                    <AppIcon name="users" size={20} />
                    <span className="min-w-0 flex-1">
                      <b>Buat keluarga</b>
                      <span className="fm-sub">
                        Kamu jadi pengelola: atur kategori, anggaran, tagihan, dan tujuan tabungan.
                      </span>
                    </span>
                    <AppIcon name="chevron-right" size={18} />
                  </button>
                  <button type="button" className="fm-choice" onClick={() => go('join')}>
                    <AppIcon name="send" size={20} />
                    <span className="min-w-0 flex-1">
                      <b>Gabung keluarga</b>
                      <span className="fm-sub">Punya pesan undangan dari pengelola? Tempel di sini.</span>
                    </span>
                    <AppIcon name="chevron-right" size={18} />
                  </button>
                </div>
                <p className="mt-4 text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  Buku Pribadi kamu tidak ikut dibagikan. Pindah kapan saja di Pengaturan, Mode.
                </p>
              </>
            ) : view === 'create' ? (
              !backupReady ? (
                <>
                  <div className="fm-note">
                    Buku keluarga disimpan di Google Sheet milik pengelola. Siapkan dulu Cadangan
                    Google Sheet (URL Apps Script dan kunci), setelah itu balik ke sini.
                  </div>
                  <button
                    type="button"
                    className="fm-primary mt-4"
                    onClick={() => {
                      onClose();
                      onOpenBackupSetup();
                    }}
                  >
                    Siapkan Cadangan Google Sheet
                  </button>
                </>
              ) : (
                <form onSubmit={handleCreate} noValidate className="space-y-4">
                  <label className="fm-field">
                    <span>Nama keluarga</span>
                    <input
                      className="fm-input"
                      value={familyName}
                      maxLength={40}
                      placeholder="Misal: Keluarga Santoso"
                      autoComplete="off"
                      disabled={busy}
                      onChange={(e) => setFamilyName(e.target.value)}
                    />
                  </label>
                  <label className="fm-field">
                    <span>Nama kamu</span>
                    <input
                      className="fm-input"
                      value={myName}
                      maxLength={30}
                      placeholder="Yang terlihat oleh anggota lain"
                      autoComplete="given-name"
                      disabled={busy}
                      onChange={(e) => setMyName(e.target.value)}
                    />
                  </label>
                  <div className="fm-field">
                    <span>Cara gajian</span>
                    <PayModeChoice value={payMode} onChange={setPayMode} disabled={busy} />
                  </div>
                  <label className="fm-field">
                    <span>Tanggal gajian keluarga</span>
                    <NumberField
                      className="fm-input num-tabular"
                      value={famPayday}
                      emptyWhenZero
                      maxLength={2}
                      placeholder="1 sampai 28"
                      disabled={busy}
                      onValueChange={(n, raw) => setFamPayday(clampDay(n, raw))}
                    />
                  </label>
                  <EarnsRow checked={myEarns} onChange={setMyEarns} disabled={busy} />
                  <p className="text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                    Data keluarga masuk ke Google Sheet kamu, di tab terpisah dari cadangan pribadi.
                  </p>
                  {error && (
                    <p role="alert" className="fm-error">
                      {error}
                    </p>
                  )}
                  <button type="submit" className="fm-primary" disabled={busy}>
                    {pending === 'create' ? 'Membuat keluarga...' : 'Buat keluarga'}
                  </button>
                </form>
              )
            ) : (
              <form onSubmit={handleJoin} noValidate className="space-y-4">
                <div className="fm-field">
                  <div className="mb-1.5 flex items-end justify-between gap-2">
                    <label
                      htmlFor="family-invite"
                      className="text-[12.5px] font-semibold"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Pesan undangan
                    </label>
                    {canPaste && (
                      <button
                        type="button"
                        className="fm-textbtn flex items-center gap-1"
                        style={{ minHeight: 32 }}
                        disabled={busy}
                        onClick={handlePaste}
                      >
                        <AppIcon name="copy" size={14} />
                        Tempel
                      </button>
                    )}
                  </div>
                  <textarea
                    id="family-invite"
                    className="fm-input"
                    value={inviteText}
                    placeholder="Tempel seluruh pesan dari WhatsApp di sini"
                    disabled={busy}
                    onChange={(e) => setInviteText(e.target.value)}
                  />
                </div>
                <label className="fm-field">
                  <span>Nama kamu</span>
                  <input
                    className="fm-input"
                    value={myName}
                    maxLength={30}
                    placeholder="Yang terlihat oleh anggota lain"
                    autoComplete="given-name"
                    disabled={busy}
                    onChange={(e) => setMyName(e.target.value)}
                  />
                </label>
                <EarnsRow checked={joinEarns} onChange={setJoinEarns} disabled={busy} />
                {joinEarns && (
                  <label className="fm-field">
                    <span>Tanggal gajian kamu</span>
                    <NumberField
                      className="fm-input num-tabular"
                      value={payday}
                      emptyWhenZero
                      maxLength={2}
                      placeholder="1 sampai 28"
                      disabled={busy}
                      onValueChange={(n, raw) => setPayday(clampDay(n, raw))}
                    />
                  </label>
                )}
                <p className="text-[12px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {joinEarns
                    ? 'Kalau keluarga memakai satu tanggal gajian, periode kamu ikut tanggal keluarga.'
                    : 'Kamu tetap bisa mencatat pengeluaran dari uang keluarga.'}
                </p>
                {error && (
                  <p role="alert" className="fm-error">
                    {error}
                  </p>
                )}
                <button type="submit" className="fm-primary" disabled={busy}>
                  {pending === 'join' ? 'Menghubungkan...' : 'Gabung keluarga'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirm?.kind === 'remove'}
        title={confirm?.kind === 'remove' ? `Keluarkan ${confirm.member.name}?` : ''}
        description="Dia tidak bisa mencatat ke buku keluarga lagi. Catatan yang sudah ada tetap tersimpan."
        confirmLabel="Keluarkan"
        danger
        onConfirm={runConfirm}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm?.kind === 'rotate'}
        title="Ganti kode undangan?"
        description="Pesan undangan lama langsung tidak berlaku. Anggota yang sudah gabung pindah ke kode baru otomatis saat sinkron berikutnya. Yang belum gabung harus pakai pesan baru."
        confirmLabel="Ganti kode"
        onConfirm={runConfirm}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm?.kind === 'leave'}
        title="Keluar dari keluarga?"
        description={
          familyLink?.role === 'pengelola'
            ? 'Catatan yang belum terkirim dikirim dulu, lalu data keluarga di HP ini dihapus. Data di Google Sheet tetap ada: pilih Buat keluarga lagi untuk memulihkannya, kamu tetap pengelolanya.'
            : 'Catatan yang belum terkirim dikirim dulu, lalu data keluarga di HP ini dihapus dan kamu kembali ke buku Pribadi. Data di Google Sheet tetap ada, jadi kamu bisa gabung lagi pakai undangan dari pengelola.'
        }
        confirmLabel="Keluar"
        danger
        onConfirm={runConfirm}
        onCancel={() => setConfirm(null)}
      />
    </ModalPortal>
  );
};
