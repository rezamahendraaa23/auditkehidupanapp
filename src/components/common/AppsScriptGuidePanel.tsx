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

interface GuideItem {
  title: string;
  lines: string[];
}

// Same content as apps-script/PANDUAN-SETUP.md; keep the two in step.
const KEY_RULES: string[] = [
  'Kunci buatan sendiri: minimal 6, maksimal 32 huruf (A-Z) dan/atau angka (0-9), tanpa simbol.',
  'Huruf besar/kecil, spasi, dan tanda hubung tidak dihitung: "abcd-1234" sama dengan "ABCD1234".',
  'Kunci otomatis: 12 karakter acak tanpa huruf atau angka yang mirip, ditampilkan seperti K7QM-3VXP-9HDT.',
  'Kunci dari versi lama (misalnya diawali "ak_") tetap berlaku, tidak perlu diganti.',
];

const SETUP_STEPS: GuideItem[] = [
  {
    title: 'Buat salinan template Google Sheet',
    lines: [
      'Kirim link template di atas ke laptop, lalu buka di browser (Chrome paling aman). Login dengan akun Google pribadimu kalau diminta.',
      'Muncul layar "Buat salinan dokumen?" (Copy document). Boleh ganti nama, misalnya "RÉKA Cadangan".',
      'Klik tombol biru Buat salinan (Make a copy). Sheet salinan terbuka di tab baru dan sekarang milikmu.',
    ],
  },
  {
    title: 'Buka Apps Script',
    lines: [
      'Di Google Sheet salinan, klik menu atas Ekstensi (Extensions), lalu Apps Script.',
      'Tab baru berisi editor kode terbuka. Kalau muncul error, tutup tab itu dan ulangi dari menu Ekstensi.',
    ],
  },
  {
    title: 'Pastikan Code.gs dan Dashboard.html ada',
    lines: [
      'Lihat panel kiri, bagian File (Files): harus ada Code.gs dan Dashboard.html.',
      'Kalau Code.gs kosong atau versi lama: klik Code.gs, tekan Ctrl + A lalu Delete, tempel isi file apps-script/Code.gs terbaru.',
      'Kalau Dashboard belum ada: klik ikon + di samping File, pilih HTML, beri nama persis Dashboard (tanpa .html), lalu tempel isi apps-script/Dashboard.html.',
      'Tekan Ctrl + S (atau ikon disket) untuk menyimpan.',
    ],
  },
  {
    title: 'Jalankan fungsi awal dan beri izin',
    lines: [
      'Di bilah atas editor, pilih fungsi setupAuditKehidupan, lalu klik Jalankan (Run).',
      'Muncul "Otorisasi diperlukan" (Authorization required): klik Tinjau izin (Review permissions), pilih akunmu.',
      'Muncul "Google hasn\'t verified this app": klik Lanjutan (Advanced) di kiri bawah, lalu Go to (nama proyek) (unsafe). Ini normal, script ini milikmu dan hanya berjalan di akunmu.',
      'Klik Izinkan (Allow). Tunggu Log eksekusi menulis "Tab sheet RÉKA sudah siap".',
    ],
  },
  {
    title: 'Deploy sebagai web app',
    lines: [
      'Klik tombol biru Terapkan (Deploy) di kanan atas, pilih Deployment baru (New deployment).',
      'Klik ikon gerigi di samping "Pilih jenis" (Select type), pilih Aplikasi web (Web app).',
      'Jalankan sebagai (Execute as): Saya (Me). Yang memiliki akses (Who has access): Siapa saja (Anyone). Jangan pilih yang "memiliki akun Google".',
      'Klik Terapkan (Deploy). Kalau diminta izin lagi, ulangi alur izin di langkah 4.',
    ],
  },
  {
    title: 'Salin URL web app (/exec)',
    lines: [
      'Setelah deploy, salin URL aplikasi web yang berakhiran /exec (bukan /dev).',
      'Simpan sementara, misalnya kirim ke WhatsApp sendiri, lalu klik Selesai (Done).',
    ],
  },
  {
    title: 'Buat SYNC_KEY',
    lines: [
      'Buka URL /exec di tab baru. Muncul halaman "Siapkan sheet dan kunci sinkron".',
      'Ketik kunci sendiri (ikuti aturan kunci di bawah), atau klik Buat otomatis, atau biarkan kosong supaya dibuatkan.',
      'Klik Siapkan sheet dan buat kunci, lalu salin SYNC_KEY dan URL yang muncul.',
      'Cara cadangan: di Apps Script buka Setelan Project (ikon gerigi), Properti skrip, tambahkan properti SYNC_KEY berisi kuncimu. Lupa kunci? Nilainya terlihat di tempat yang sama.',
    ],
  },
  {
    title: 'Tempel URL dan SYNC_KEY di RÉKA',
    lines: [
      'Di HP, buka Pengaturan, Cadangan. Tempel URL /exec dan SYNC_KEY di kolom koneksi di atas.',
      'Tekan Simpan koneksi. Nyalakan Cadangkan otomatis kalau mau data dikirim sendiri setiap HP online.',
    ],
  },
  {
    title: 'Uji dengan Cadangkan',
    lines: [
      'Tekan Cadangkan. Kalau berhasil, muncul "Cadangan tersimpan rapi ke Google Sheet (N transaksi)".',
      'Cek tab Transactions di Google Sheet. Menekan Cadangkan berkali-kali aman, data tidak dobel.',
    ],
  },
  {
    title: 'Buka dashboard',
    lines: [
      'Tekan Buka dashboard di atas: dashboard terbuka tanpa mengetik kunci.',
      'Dari laptop: buka URL /exec, ketik SYNC_KEY, lalu Buka dashboard.',
    ],
  },
  {
    title: 'Memperbarui kode',
    lines: [
      'Sejak versi 2.4.1 tidak perlu lagi: setiap kali aplikasi di-update, Apps Script ikut memperbarui dirinya sendiri dari rilis resmi RÉKA. URL dan SYNC_KEY tetap sama.',
      'Cara manual (kalau Pengaturan, Cadangan memintanya): tempel Code.gs dan Dashboard.html versi baru, lalu Ctrl + S.',
      'Klik Terapkan (Deploy), Kelola deployment (Manage deployments), ikon pensil Edit.',
      'Di kolom Versi (Version) pilih Versi baru (New version), lalu Terapkan. URL dan SYNC_KEY tetap sama.',
      'Jangan pakai Deployment baru untuk memperbarui, karena URL-nya akan berubah.',
    ],
  },
  {
    title: 'Mengganti SYNC_KEY',
    lines: [
      'Di dashboard, klik Kunci dan API, lalu Ganti SYNC_KEY. Ketik kunci baru atau klik Buat otomatis, lalu konfirmasi.',
      'Kunci lama langsung tidak berlaku. Ganti juga kolom SYNC_KEY di sini dan tekan Simpan koneksi, kalau tidak cadangan akan ditolak.',
    ],
  },
];

const TROUBLESHOOTING: GuideItem[] = [
  {
    title: 'SYNC_KEY tidak cocok',
    lines: [
      'Cek lagi kuncinya. Huruf besar/kecil, spasi, dan tanda hubung tidak berpengaruh, tapi satu huruf atau angka salah sudah ditolak.',
      'Lihat kunci yang benar di Apps Script: Setelan Project, Properti skrip, SYNC_KEY.',
      'Kalau kunci baru diganti di dashboard, ganti juga di sini.',
    ],
  },
  {
    title: '"Exception: You do not have permission" atau "Authorization is required"',
    lines: [
      'Jalankan lagi setupAuditKehidupan dari editor dan klik Izinkan (langkah 4).',
      'Lalu Kelola deployment, Edit, Versi baru, Terapkan. Pastikan "Jalankan sebagai" berisi Saya.',
    ],
  },
  {
    title: 'Setelah update, masih versi lama atau tidak tersambung',
    lines: [
      'Kalau tadi memakai Deployment baru, URL-nya berubah: tempel URL /exec yang baru di sini, atau lain kali pakai Kelola deployment, Versi baru.',
      'Kode yang sudah ditempel baru berlaku setelah dibuat Versi baru.',
    ],
  },
  {
    title: 'Balasan bukan JSON atau muncul halaman login Google',
    lines: [
      'Akses web app belum Siapa saja (Anyone). Ubah di Kelola deployment, Edit, lalu buat Versi baru.',
      'Pastikan URL yang ditempel berakhiran /exec.',
    ],
  },
  {
    title: 'Tidak ada yang tersinkron saat offline',
    lines: [
      'Cadangan butuh internet. Data tetap aman di HP selama offline.',
      'Dengan Cadangkan otomatis, cadangan jalan sendiri begitu HP online. Atau tekan Cadangkan setelah tersambung.',
    ],
  },
];

const DisclosureList: React.FC<{ items: GuideItem[]; numbered: boolean }> = ({ items, numbered }) => (
  <ol className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
    {items.map((item, idx) => (
      <li key={item.title} style={{ borderColor: 'var(--border-subtle)' }}>
        <details className="group">
          <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2.5 px-3.5 py-2.5 [&::-webkit-details-marker]:hidden">
            {numbered && (
              <span
                className="num-tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                {idx + 1}
              </span>
            )}
            <span className="flex-1 text-xs font-bold">{item.title}</span>
            <span
              className="transition-transform duration-200 group-open:rotate-180"
              style={{ color: 'var(--text-muted)' }}
              aria-hidden="true"
            >
              <AppIcon name="chevron-down" size={14} />
            </span>
          </summary>
          <ul
            className="space-y-1.5 pb-3 pr-3.5 text-[11.5px] leading-relaxed"
            style={{ color: 'var(--text-secondary)', paddingLeft: numbered ? 48 : 28 }}
          >
            {item.lines.map((line, i) => (
              <li key={i} className="list-disc">
                {line}
              </li>
            ))}
          </ul>
        </details>
      </li>
    ))}
  </ol>
);

export const AppsScriptGuidePanel: React.FC<AppsScriptGuidePanelProps> = ({
  onNotice,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(MASTER_SHEET_COPY_URL);
      setCopiedLink(true);
      onNotice?.('Link template tersalin. Kirim ke laptop lalu buka di browser.');
      window.setTimeout(() => setCopiedLink(false), 2600);
    } catch {
      onNotice?.('Gagal menyalin otomatis. Salin manual link di kotak atas.');
    }
  };

  const handleShareLink = async () => {
    const shareText = `Link template Google Sheet RÉKA (buka di browser laptop untuk setup awal):\n${MASTER_SHEET_COPY_URL}`;
    try {
      if (Capacitor.isNativePlatform()) {
        await Share.share({
          title: 'Setup cadangan RÉKA',
          text: shareText,
          url: MASTER_SHEET_COPY_URL,
          dialogTitle: 'Kirim link ke laptop (WA / Telegram / catatan)',
        });
        return;
      }
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({
          title: 'Setup cadangan RÉKA',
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

  const sectionStyle = {
    backgroundColor: 'var(--bg-canvas)',
    borderColor: 'var(--border-subtle)',
  };

  return (
    <div className="space-y-3">
      <div className="space-y-2.5 rounded-2xl border p-3.5" style={sectionStyle}>
        <div>
          <div className="text-xs font-bold">Link template untuk setup di laptop</div>
          <p className="mt-0.5 text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Setup paling nyaman di browser laptop. Salin atau kirim link ini, lalu ikuti langkah di bawah. Butuh sekitar 15 menit.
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
            <span>{copiedLink ? 'Link tersalin' : 'Salin link template'}</span>
          </button>

          <button
            type="button"
            onClick={handleShareLink}
            className="pressable flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <AppIcon name="upload" size={14} />
            <span>Kirim link ke WA / catatan</span>
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border" style={sectionStyle}>
        <div className="border-b px-3.5 py-2.5" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="text-xs font-bold">Langkah demi langkah</div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Ketuk tiap langkah untuk melihat detailnya.
          </div>
        </div>
        <DisclosureList items={SETUP_STEPS} numbered />
      </div>

      <div className="rounded-2xl border p-3.5" style={sectionStyle}>
        <div className="text-xs font-bold">Aturan SYNC_KEY</div>
        <ul
          className="mt-1.5 space-y-1 pl-4 text-[11.5px] leading-relaxed"
          style={{ color: 'var(--text-secondary)' }}
        >
          {KEY_RULES.map((line) => (
            <li key={line} className="list-disc">
              {line}
            </li>
          ))}
        </ul>
      </div>

      <div className="overflow-hidden rounded-2xl border" style={sectionStyle}>
        <div
          className="border-b px-3.5 py-2.5 text-xs font-bold"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          Kalau ada masalah
        </div>
        <DisclosureList items={TROUBLESHOOTING} numbered={false} />
      </div>
    </div>
  );
};
