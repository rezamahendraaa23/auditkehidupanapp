import React from 'react';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { useAppStore } from '../../store/useAppStore';
import { releaseFileUrl } from '../../engine/scriptUpdate';
import { APP_VERSION } from '../../version';

const MANUAL_STEPS = [
  'Di laptop, buka Google Sheet cadangan RÉKA, lalu menu Ekstensi, Apps Script.',
  'Buka file Code.gs. Tekan Ctrl + A, hapus, lalu tempel isi dari link Code.gs.',
  'Buka file Dashboard. Tekan Ctrl + A, hapus, lalu tempel isi dari link Dashboard.html.',
  'Tekan Ctrl + S untuk menyimpan.',
  'Klik Terapkan (Deploy), Kelola deployment, ikon pensil, Versi: Versi baru, lalu Terapkan. Jangan pilih Deployment baru, nanti URL-nya berubah.',
  'Balik ke sini dan ketuk Cek lagi.',
];

/**
 * Pengaturan, Cadangan: whether the Google Sheet's Apps Script keeps itself up to date.
 * A script from before 2.4.1 gets the one-time hand update; after that it follows the app.
 */
export const ScriptStatusCard: React.FC = () => {
  const { scriptStatus, recheckScript, state, showToast } = useAppStore();
  const configured = Boolean(state.settings.syncEndpointUrl.trim() && state.settings.syncKey.trim());
  if (!configured) return null;

  const shareLinks = async () => {
    const text = [
      'Kode Apps Script RÉKA terbaru (buka di laptop, salin semua isinya):',
      `Code.gs: ${releaseFileUrl('Code.gs')}`,
      `Dashboard.html: ${releaseFileUrl('Dashboard.html')}`,
    ].join('\n');
    try {
      if (Capacitor.isNativePlatform()) {
        await Share.share({ title: 'Kode Apps Script RÉKA', text, dialogTitle: 'Kirim link ke laptop' });
        return;
      }
      await navigator.clipboard.writeText(text);
      showToast('Link kode tersalin.', 'success');
    } catch {
      // closed the share sheet
    }
  };

  const box: React.CSSProperties = { backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' };
  const muted: React.CSSProperties = { color: 'var(--text-muted)' };

  if (!scriptStatus) {
    return (
      <section className="rounded-[22px] border px-4 py-3 text-[12.5px]" style={box}>
        <span style={muted}>Mengecek versi Apps Script di Google Sheet...</span>
      </section>
    );
  }

  if (scriptStatus.kind === 'current' || scriptStatus.kind === 'updated') {
    return (
      <section className="rounded-[22px] border px-4 py-3" style={box}>
        <div className="text-[13px] font-semibold">Apps Script versi {scriptStatus.version}</div>
        <p className="mt-0.5 text-[12px] leading-relaxed" style={muted}>
          {scriptStatus.kind === 'updated'
            ? `Baru saja diperbarui dari versi ${scriptStatus.from}. `
            : ''}
          Update otomatis aktif: Apps Script ikut diperbarui setiap kali aplikasi di-update.
        </p>
      </section>
    );
  }

  if (scriptStatus.kind === 'failed') {
    return (
      <section className="rounded-[22px] border px-4 py-3" style={box}>
        <div className="text-[13px] font-semibold">Apps Script belum bisa dicek</div>
        <p className="mt-0.5 text-[12px] leading-relaxed" style={muted}>
          {scriptStatus.message} Dicoba lagi otomatis waktu aplikasi dibuka.
        </p>
        <button type="button" className="ak-textbtn mt-1" onClick={recheckScript}>
          Cek lagi
        </button>
      </section>
    );
  }

  return (
    <section className="space-y-2.5 rounded-[22px] border p-4" style={{ ...box, borderColor: 'var(--accent)' }}>
      <div>
        <div className="font-display text-sm font-bold">Perbarui Apps Script sekali ini</div>
        <p className="mt-0.5 text-[12px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Apps Script di Google Sheet kamu belum bisa memperbarui dirinya sendiri. Perbarui manual sekali ini
          saja, sekitar 3 menit di laptop. Setelah itu Apps Script ikut diperbarui otomatis setiap kali aplikasi di-update. URL dan
          SYNC_KEY tidak berubah.
        </p>
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-[12px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
        {MANUAL_STEPS.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <p className="text-[11.5px]" style={muted}>
        Kodenya versi {APP_VERSION}, langsung dari rilis resmi RÉKA di GitHub.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={shareLinks}
          className="pressable min-h-[44px] flex-1 rounded-xl px-3 text-xs font-bold"
          style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
        >
          Kirim link kode ke laptop
        </button>
        <button
          type="button"
          onClick={recheckScript}
          className="pressable min-h-[44px] rounded-xl border px-4 text-xs font-semibold"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
        >
          Cek lagi
        </button>
      </div>
    </section>
  );
};
