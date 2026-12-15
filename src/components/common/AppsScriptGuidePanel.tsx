import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { AppIcon } from '../icons/Icons';

export const MASTER_SHEET_ID = '1eWQ8m_avpPfQsSwhZl4KFW5zrz8GPBckKrRjfGv3q4M';
export const MASTER_SHEET_COPY_URL = `https://docs.google.com/spreadsheets/d/${MASTER_SHEET_ID}/copy`;

interface AppsScriptGuidePanelProps {
  compact?: boolean;
  onNotice?: (text: string) => void;
}

interface SetupStepItem {
  step: string;
  title: string;
  details: string[];
}

const LAPTOP_SETUP_STEPS: SetupStepItem[] = [
  {
    step: '1',
    title: 'Salin & kirim link template ke laptop',
    details: [
      'Tekan tombol "Salin Link Template" atau "Kirim Link ke WA / Catatan" di atas.',
      'Kirim link tersebut ke laptopmu (misalnya lewat WhatsApp Web, Telegram Saved Messages, atau email). Setup awal Google Apps Script jauh lebih nyaman dan tidak terpotong layar saat dibuka di browser laptop.',
    ],
  },
  {
    step: '2',
    title: 'Buat salinan Sheet + Script di Google Drive',
    details: [
      'Buka link template tadi di browser laptop (pastikan sudah login akun Google pribadimu).',
      'Klik tombol biru "Buat salinan" (Make a copy). Google Sheet beserta kode Code.gs dan Dashboard.html otomatis tersalin ke Google Drive milikmu sendiri, tanpa perlu copy-paste kode.',
    ],
  },
  {
    step: '3',
    title: 'Buka Apps Script & buat Deployment Web App',
    details: [
      'Di Google Sheet hasil salinan, klik menu atas Ekstensi -> Apps Script.',
      'Setelah tab Apps Script terbuka, klik tombol biru Terapkan (Deploy) di pojok kanan atas -> pilih Deployment baru (New deployment).',
      'Klik ikon gerigi (Pilih jenis / Select type) di sebelah kiri -> pilih Aplikasi web (Web app).',
    ],
  },
  {
    step: '4',
    title: 'Atur izin akses & izinkan script pribadi',
    details: [
      'Pada bagian "Jalankan sebagai" (Execute as), pilih: Saya (Me).',
      'Pada bagian "Yang memiliki akses" (Who has access), pilih: Siapa saja (Anyone).',
      'Klik Terapkan (Deploy) -> Izinkan akses (Authorize access) -> pilih akun Google kamu.',
      'Jika muncul layar "Google hasn\'t verified this app", klik Lanjutan (Advanced) di kiri bawah -> klik Go to Audit Kehidupan (unsafe) -> klik Izinkan (Allow). Ini normal karena script berjalan di akun pribadimu sendiri.',
    ],
  },
  {
    step: '5',
    title: 'Buka URL Web App & buat SYNC_KEY otomatis',
    details: [
      'Setelah deploy selesai, klik URL Aplikasi web yang berakhiran /exec untuk membuka Dashboard Web di tab baru.',
      'Di halaman Dashboard, klik tombol "Build Sheet & Create SYNC_KEY Otomatis".',
      'Semua tab Google Sheet otomatis terbuat dan SYNC_KEY rahasiamu langsung muncul di layar.',
    ],
  },
  {
    step: '6',
    title: 'Tempel URL & SYNC_KEY di HP, lalu Cadangkan',
    details: [
      'Kirim URL Web App (/exec) dan SYNC_KEY dari laptop ke HP.',
      'Tempel keduanya pada kolom koneksi di atas -> tekan Simpan -> lalu tekan Cadangkan.',
      'Selesai! Data HP aman tercadangkan di Google Sheet pribadimu dan Dashboard Web langsung terisi.',
    ],
  },
];

export const AppsScriptGuidePanel: React.FC<AppsScriptGuidePanelProps> = ({
  onNotice,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(MASTER_SHEET_COPY_URL);
      setCopiedLink(true);
      onNotice?.('Link template tersalin! Kirim ke laptop lalu buka di browser.');
      window.setTimeout(() => setCopiedLink(false), 2600);
    } catch {
      onNotice?.('Gagal menyalin otomatis. Salin manual link di kotak atas.');
    }
  };

  const handleShareLink = async () => {
    const shareText = `Link Template Google Sheet Audit Kehidupan (buka di browser laptop untuk setup awal):\n${MASTER_SHEET_COPY_URL}`;
    try {
      if (Capacitor.isNativePlatform()) {
        await Share.share({
          title: 'Setup Cadangan Audit Kehidupan',
          text: shareText,
          url: MASTER_SHEET_COPY_URL,
          dialogTitle: 'Kirim link ke laptop (WA / Telegram / Catatan)',
        });
        return;
      }
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: 'Setup Cadangan Audit Kehidupan',
          text: shareText,
          url: MASTER_SHEET_COPY_URL,
        });
        return;
      }
    } catch {
      // Fall back to clipboard copy if user cancels or share unavailable
    }
    await handleCopyLink();
  };

  return (
    <div className="space-y-3">
      {/* Single Laptop-First Copy Link Card */}
      <div
        className="space-y-2.5 rounded-2xl border p-3.5"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div>
          <div className="text-xs font-bold">
            1. Salin Link Template (Setup Awal via Laptop)
          </div>
          <p className="mt-0.5 text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Cukup 1 proses tanpa copy-paste kode. Salin link di bawah lalu buka di browser laptop untuk duplikasi Google Sheet + Apps Script ke Drive pribadimu.
          </p>
        </div>

        <div
          className="select-all break-all rounded-xl border px-3 py-2 font-mono text-[10.5px]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)',
          }}
        >
          {MASTER_SHEET_COPY_URL}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <button
            type="button"
            onClick={handleCopyLink}
            className="pressable flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold"
            style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
          >
            <AppIcon name={copiedLink ? 'check' : 'copy'} size={15} />
            <span>
              {copiedLink ? 'Link Tersalin! Buka di Laptop' : 'Salin Link Template'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleShareLink}
            className="pressable flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <AppIcon name="upload" size={14} />
            <span>Kirim Link ke WA / Catatan</span>
          </button>
        </div>
      </div>

      {/* Detailed 6-Step Linear Setup Guide (All steps visible & crystal clear) */}
      <div
        className="overflow-hidden rounded-2xl border"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div
          className="border-b px-3.5 py-2.5 text-xs font-bold"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          Panduan Lengkap Setup Awal (6 Langkah di Laptop)
        </div>
        <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
          {LAPTOP_SETUP_STEPS.map((item) => (
            <div key={item.step} className="space-y-1.5 px-3.5 py-3">
              <div className="flex items-center gap-2.5">
                <span
                  className="num-tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                  style={{
                    backgroundColor: 'var(--fab-bg)',
                    color: 'var(--fab-fg)',
                  }}
                >
                  {item.step}
                </span>
                <span className="text-xs font-bold">{item.title}</span>
              </div>
              <ul
                className="space-y-1 pl-[34px] text-[11.5px] leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                {item.details.map((line, i) => (
                  <li key={i} className="list-disc">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
