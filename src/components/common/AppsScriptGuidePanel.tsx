import React, { useState } from 'react';
import codeGsRaw from '../../../apps-script/Code.gs?raw';
import dashboardHtmlRaw from '../../../apps-script/Dashboard.html?raw';
import { triggerFileDownload } from '../../engine/csv';
import { AppIcon } from '../icons/Icons';

export const MASTER_SHEET_ID = '1eWQ8m_avpPfQsSwhZl4KFW5zrz8GPBckKrRjfGv3q4M';
export const MASTER_SHEET_COPY_URL = `https://docs.google.com/spreadsheets/d/${MASTER_SHEET_ID}/copy`;

interface AppsScriptGuidePanelProps {
  compact?: boolean;
  onNotice?: (text: string) => void;
}

const FAST_INSTALL_STEPS = [
  {
    step: '1',
    title: 'Klik "Buat Salinan Sheet + Script"',
    body: 'Tekan tombol di atas lalu pilih "Buat salinan" di Google Drive. Google Sheet beserta Code.gs & Dashboard.html langsung tersalin ke Drive pribadimu tanpa perlu copy-paste kode.',
  },
  {
    step: '2',
    title: 'Deploy Web App (1x saja)',
    body: 'Di Google Sheet hasil salinan, buka menu Ekstensi -> Apps Script -> klik Deploy -> New deployment -> pilih jenis Web app (Execute as: Me, Who has access: Anyone) -> klik Deploy lalu izinkan akses.',
  },
  {
    step: '3',
    title: 'Klik "Build Sheet & Create SYNC_KEY"',
    body: 'Buka URL Web App yang muncul -> klik 1 tombol "Build Sheet & Create SYNC_KEY Otomatis" -> salin URL & SYNC_KEY ke kolom koneksi di aplikasi ini. Selesai!',
  },
];

export const AppsScriptGuidePanel: React.FC<AppsScriptGuidePanelProps> = ({
  compact = false,
  onNotice,
}) => {
  const [openStep, setOpenStep] = useState<string | null>(compact ? null : '1');
  const [showManualFiles, setShowManualFiles] = useState(false);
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
      if (kind === 'code') handleDownloadCode();
      else handleDownloadDashboard();
    }
  };

  return (
    <div className="space-y-3">
      {/* Primary 1-Click Template Copy Card (Zero copy-paste, Zero Google Cloud Console) */}
      <div
        className="space-y-2.5 rounded-2xl border p-3.5"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div>
          <div className="text-xs font-bold">
            Pasang Cepat via Template 1-Klik (~30 Detik)
          </div>
          <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Langsung duplikasi Google Sheet + Code.gs + Dashboard.html ke Google Drive pribadimu tanpa copy-paste kode dan tanpa Google Cloud Console.
          </p>
        </div>

        <a
          href={MASTER_SHEET_COPY_URL}
          target="_blank"
          rel="noreferrer"
          className="pressable flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold"
          style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
        >
          <AppIcon name="copy" size={15} />
          <span>Buat Salinan Sheet + Script Otomatis</span>
        </a>
      </div>

      {/* Ultra-short 3-Step Setup Guide */}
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
          Cara Pasang Singkat (3 Langkah)
        </div>
        <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
          {FAST_INSTALL_STEPS.map((item) => {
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

      {/* Collapsible Manual Download / Copy Fallback */}
      <div
        className="overflow-hidden rounded-2xl border"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <button
          type="button"
          onClick={() => setShowManualFiles((v) => !v)}
          aria-expanded={showManualFiles}
          className="flex min-h-[42px] w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-[11.5px] font-semibold"
          style={{ color: 'var(--text-secondary)' }}
        >
          <span>Opsi Manual (Unduh / Salin Code.gs &amp; Dashboard.html)</span>
          <span
            className="transition-transform duration-200"
            style={{
              transform: showManualFiles ? 'rotate(180deg)' : 'rotate(0deg)',
            }}
          >
            <AppIcon name="chevron-down" size={14} />
          </span>
        </button>

        {showManualFiles && (
          <div
            className="space-y-2 border-t p-3"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDownloadCode}
                className="pressable flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                <AppIcon name="download" size={14} />
                <span>Code.gs</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadDashboard}
                className="pressable flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold"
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

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleCopy('code')}
                className="pressable min-h-[36px] rounded-xl border px-2 text-[11px] font-semibold"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color:
                    copiedFile === 'code'
                      ? 'var(--safe-fg)'
                      : 'var(--text-secondary)',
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
                  color:
                    copiedFile === 'dash'
                      ? 'var(--safe-fg)'
                      : 'var(--text-secondary)',
                }}
              >
                {copiedFile === 'dash'
                  ? 'Dashboard.html Tersalin'
                  : 'Salin Dashboard.html'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
