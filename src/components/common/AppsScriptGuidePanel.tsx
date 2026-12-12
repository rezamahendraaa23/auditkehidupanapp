import React, { useState } from 'react';
import codeGsRaw from '../../../apps-script/Code.gs?raw';
import dashboardHtmlRaw from '../../../apps-script/Dashboard.html?raw';
import { triggerFileDownload } from '../../engine/csv';
import { AppIcon } from '../icons/Icons';

interface AppsScriptGuidePanelProps {
  compact?: boolean;
  onNotice?: (text: string) => void;
}

const INSTALL_STEPS = [
  {
    step: '1',
    title: 'Buat Google Spreadsheet Baru',
    body: 'Buka Google Drive, buat Spreadsheet kosong (misal beri nama "Cadangan Audit Kehidupan"), lalu klik menu Ekstensi -> Apps Script.',
  },
  {
    step: '2',
    title: 'Tempel Code.gs & Dashboard.html',
    body: 'Hapus isi bawaan Code.gs lalu tempel kode Code.gs yang kamu unduh atau salin di atas. Kemudian klik ikon "+" di sebelah Files -> pilih HTML -> beri nama persis "Dashboard" -> tempel isi Dashboard.html lalu simpan (Ctrl+S).',
  },
  {
    step: '3',
    title: 'Deploy Web App',
    body: 'Klik Deploy -> New deployment -> pilih jenis Web app (Execute as: Me, Who has access: Anyone) -> klik Deploy, izinkan akses Sheet, lalu buka URL Web App tersebut di browser.',
  },
  {
    step: '4',
    title: 'Klik "Build Sheet & Create SYNC_KEY" di Dashboard',
    body: 'Saat Dashboard Web terbuka pertama kali, langsung muncul tombol otomatis "Build Sheet & Create SYNC_KEY Otomatis". Klik 1 kali untuk membuat 8 tab Sheet dan menghasilkan SYNC_KEY tanpa perlu masuk Project Settings.',
  },
  {
    step: '5',
    title: 'Salin URL & SYNC_KEY ke Aplikasi HP',
    body: 'Tekan tombol Salin di Dashboard Web lalu tempel URL Web App dan SYNC_KEY ke kolom koneksi di aplikasi ini. Data kamu tetap 100% offline di HP dan aman dari duplikasi saat dicadangkan berulang kali.',
  },
];

export const AppsScriptGuidePanel: React.FC<AppsScriptGuidePanelProps> = ({
  compact = false,
  onNotice,
}) => {
  const [openStep, setOpenStep] = useState<string | null>(compact ? null : '1');
  const [copiedFile, setCopiedFile] = useState<'code' | 'dash' | null>(null);

  const handleDownloadCode = () => {
    triggerFileDownload(
      'Code.gs',
      codeGsRaw,
      'text/javascript;charset=utf-8;'
    );
    onNotice?.('File Code.gs berhasil diunduh.');
  };

  const handleDownloadDashboard = () => {
    triggerFileDownload(
      'Dashboard.html',
      dashboardHtmlRaw,
      'text/html;charset=utf-8;'
    );
    onNotice?.('File Dashboard.html berhasil diunduh.');
  };

  const handleCopy = async (kind: 'code' | 'dash') => {
    const content = kind === 'code' ? codeGsRaw : dashboardHtmlRaw;
    try {
      await navigator.clipboard.writeText(content);
      setCopiedFile(kind);
      onNotice?.(
        kind === 'code'
          ? 'Kode Code.gs disalin ke clipboard.'
          : 'Kode Dashboard.html disalin ke clipboard.'
      );
      window.setTimeout(() => setCopiedFile(null), 2400);
    } catch {
      // Fallback to direct download if clipboard permission denied in WebView
      if (kind === 'code') handleDownloadCode();
      else handleDownloadDashboard();
    }
  };

  return (
    <div className="space-y-3">
      {/* 1-Tap Download & Copy Bundle for Code.gs + Dashboard.html */}
      <div
        className="rounded-2xl border p-3.5"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="text-xs font-bold">
          Unduh Paket Google Apps Script (Offline Siap Pakai)
        </div>
        <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
          Termasuk API sinkronisasi anti-duplikat (Code.gs) dan Dashboard Web interaktif (Dashboard.html).
        </p>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleDownloadCode}
            className="pressable flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-bold"
            style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
          >
            <AppIcon name="download" size={14} />
            <span>Download Code.gs</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadDashboard}
            className="pressable flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold"
            style={{
              backgroundColor: 'var(--bg-surface-2)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          >
            <AppIcon name="download" size={14} />
            <span>Dashboard.html</span>
          </button>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleCopy('code')}
            className="pressable min-h-[36px] rounded-xl border px-2 text-[11px] font-semibold"
            style={{
              borderColor: 'var(--border-subtle)',
              color: copiedFile === 'code' ? 'var(--safe-fg)' : 'var(--text-secondary)',
            }}
          >
            {copiedFile === 'code' ? 'Code.gs Tersalin' : 'Salin Code.gs'}
          </button>
          <button
            type="button"
            onClick={() => handleCopy('dash')}
            className="pressable min-h-[36px] rounded-xl border px-2 text-[11px] font-semibold"
            style={{
              borderColor: 'var(--border-subtle)',
              color: copiedFile === 'dash' ? 'var(--safe-fg)' : 'var(--text-secondary)',
            }}
          >
            {copiedFile === 'dash' ? 'Dashboard.html Tersalin' : 'Salin Dashboard.html'}
          </button>
        </div>
      </div>

      {/* Interactive Step-by-Step Setup Tutorial */}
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
          Tutorial Instalasi & Konfigurasi (5 Langkah)
        </div>
        <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
          {INSTALL_STEPS.map((item) => {
            const isOpen = openStep === item.step;
            return (
              <div key={item.step} style={{ borderColor: 'var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => setOpenStep(isOpen ? null : item.step)}
                  aria-expanded={isOpen}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-xs font-semibold"
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className="num-tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
                      style={{
                        backgroundColor: isOpen
                          ? 'var(--fab-bg)'
                          : 'var(--bg-surface-2)',
                        color: isOpen ? 'var(--fab-fg)' : 'var(--text-primary)',
                      }}
                    >
                      {item.step}
                    </span>
                    <span>{item.title}</span>
                  </span>
                  <span
                    className="transition-transform duration-200"
                    style={{
                      transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                      color: 'var(--text-muted)',
                    }}
                  >
                    <AppIcon name="chevron-down" size={14} />
                  </span>
                </button>
                <div
                  className="grid transition-[grid-template-rows] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{ gridTemplateRows: isOpen ? '1fr' : '0fr' }}
                  aria-hidden={!isOpen}
                >
                  <div className="overflow-hidden">
                    <p
                      className="px-3.5 pb-3 pl-[46px] text-[11.5px] leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {item.body}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
