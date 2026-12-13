import React, { useRef, useState } from 'react';
import { APP_VERSION } from '../../version';
import {
  clearClaspAuthSession,
  GOOGLE_APPS_SCRIPT_API_SETTINGS_URL,
  GOOGLE_CLOUD_CREDENTIALS_URL,
  readClaspLocalState,
  saveClaspLocalState,
  signInWithGoogleForClasp,
  supportsNativeGoogleOAuth,
  type ClaspLocalState,
} from '../../engine/googleOAuth';
import {
  installAppsScriptEndToEnd,
  updateAppsScriptEndToEnd,
  type ClaspProgressEvent,
} from '../../engine/claspDeployer';
import { maskApiKeyPreview } from '../../engine/receiptScanner';
import { triggerActionHaptic } from '../../engine/haptics';
import { AppIcon } from '../icons/Icons';
import { ConfirmDialog } from '../modals/ConfirmDialog';

interface ClaspAutoInstallerPanelProps {
  onWebAppDeployed: (webAppUrl: string) => void;
  onNotice: (text: string, tone?: 'neutral' | 'success' | 'danger') => void;
}

export const ClaspAutoInstallerPanel: React.FC<ClaspAutoInstallerPanelProps> = ({
  onWebAppDeployed,
  onNotice,
}) => {
  const [claspState, setClaspState] = useState<ClaspLocalState>(() =>
    readClaspLocalState()
  );
  const [clientIdInput, setClientIdInput] = useState(() => claspState.clientId);
  const [clientSecretInput, setClientSecretInput] = useState(
    () => claspState.clientSecret
  );
  const [showSecret, setShowSecret] = useState(false);
  const [showOAuthGuide, setShowOAuthGuide] = useState(
    () => !claspState.clientId
  );
  const [sheetTitle, setSheetTitle] = useState('Cadangan Audit Kehidupan');

  const [authBusy, setAuthBusy] = useState(false);
  const [deployBusy, setDeployBusy] = useState(false);
  const [progress, setProgress] = useState<ClaspProgressEvent | null>(null);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    text: string;
    needsApiEnable?: boolean;
  } | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => void;
  } | null>(null);

  const clientIdRef = useRef<HTMLInputElement>(null);
  const clientSecretRef = useRef<HTMLInputElement>(null);

  const isLoggedIn = Boolean(
    claspState.userEmail && (claspState.accessToken || claspState.refreshToken)
  );
  const hasExistingInstall = Boolean(claspState.scriptId && claspState.deploymentId);

  const resolveCredentials = () => ({
    clientId: String(
      clientIdRef.current?.value ?? clientIdInput ?? ''
    ).replace(/\s+/g, ''),
    clientSecret: String(
      clientSecretRef.current?.value ?? clientSecretInput ?? ''
    ).replace(/\s+/g, ''),
  });

  const handleSaveOAuthCreds = (e: React.FormEvent) => {
    e.preventDefault();
    const { clientId, clientSecret } = resolveCredentials();
    if (!clientId) {
      setFeedback({
        ok: false,
        text: 'Masukkan OAuth Client ID (Desktop app) dari Google Cloud Console dulu.',
      });
      onNotice('OAuth Client ID masih kosong.', 'danger');
      return;
    }
    const next = saveClaspLocalState({ clientId, clientSecret });
    setClaspState(next);
    setClientIdInput(clientId);
    setClientSecretInput(clientSecret);
    triggerActionHaptic();
    setFeedback({
      ok: true,
      text: `Kredensial OAuth disimpan lokal di HP (${maskApiKeyPreview(clientId)}).`,
    });
    onNotice('OAuth Client ID disimpan secara lokal.', 'success');
  };

  const handleGoogleLogin = async () => {
    const { clientId, clientSecret } = resolveCredentials();
    setAuthBusy(true);
    setFeedback(null);
    const res = await signInWithGoogleForClasp({ clientId, clientSecret });
    setAuthBusy(false);
    if (res.ok && res.state) {
      setClaspState(res.state);
      setClientIdInput(res.state.clientId);
      setClientSecretInput(res.state.clientSecret);
      setShowOAuthGuide(false);
      triggerActionHaptic();
    }
    setFeedback({ ok: res.ok, text: res.message });
    onNotice(res.message, res.ok ? 'success' : 'danger');
  };

  const handleLogout = () => {
    const next = clearClaspAuthSession();
    setClaspState(next);
    setFeedback({ ok: true, text: 'Sesi login Google dihapus dari HP.' });
    onNotice('Berhasil logout dari akun Google.', 'neutral');
  };

  const runInstallNew = async () => {
    setDeployBusy(true);
    setFeedback(null);
    setProgress({ step: 'auth', label: 'Menyiapkan instalasi otomatis...' });
    const res = await installAppsScriptEndToEnd({
      sheetTitle: sheetTitle.trim() || 'Cadangan Audit Kehidupan',
      onProgress: (ev) => setProgress(ev),
    });
    setDeployBusy(false);
    setProgress(null);

    if (res.ok && res.claspState) {
      setClaspState(res.claspState);
      if (res.claspState.webAppUrl) {
        onWebAppDeployed(res.claspState.webAppUrl);
      }
      triggerActionHaptic();
    }
    setFeedback({
      ok: res.ok,
      text: res.message,
      needsApiEnable: res.code === 'APPS_SCRIPT_API_DISABLED',
    });
    onNotice(res.message, res.ok ? 'success' : 'danger');
  };

  const runUpdateExisting = async () => {
    setDeployBusy(true);
    setFeedback(null);
    setProgress({ step: 'auth', label: 'Menyiapkan pembaruan script...' });
    const res = await updateAppsScriptEndToEnd({
      onProgress: (ev) => setProgress(ev),
    });
    setDeployBusy(false);
    setProgress(null);

    if (res.ok && res.claspState) {
      setClaspState(res.claspState);
      if (res.claspState.webAppUrl) {
        onWebAppDeployed(res.claspState.webAppUrl);
      }
      triggerActionHaptic();
    }
    setFeedback({
      ok: res.ok,
      text: res.message,
      needsApiEnable: res.code === 'APPS_SCRIPT_API_DISABLED',
    });
    onNotice(res.message, res.ok ? 'success' : 'danger');
  };

  return (
    <div className="space-y-3">
      {/* STEP 1: Enable Google Apps Script API (1x per Google account) */}
      <div
        className="space-y-2 rounded-2xl border p-3.5"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-xs font-bold">
              1. Aktifkan Google Apps Script API (1x saja)
            </div>
            <p className="mt-0.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Google mewajibkan toggle Apps Script API diaktifkan dulu di akun Google kamu agar aplikasi bisa membuat Sheet & deploy Web App otomatis.
            </p>
          </div>
        </div>

        <a
          href={GOOGLE_APPS_SCRIPT_API_SETTINGS_URL}
          target="_blank"
          rel="noreferrer"
          className="pressable flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold"
          style={{
            backgroundColor: 'var(--bg-surface-2)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
          }}
        >
          <AppIcon name="settings" size={14} />
          <span>Buka Pengaturan Apps Script API (Set ke ON)</span>
        </a>

        <button
          type="button"
          onClick={() => setShowOAuthGuide((v) => !v)}
          className="flex w-full items-center justify-between pt-1 text-[11px] font-semibold"
          style={{ color: 'var(--text-secondary)' }}
        >
          <span>Cara buat OAuth Client ID gratis (Google Cloud Console)</span>
          <span>{showOAuthGuide ? 'Tutup' : 'Lihat'}</span>
        </button>

        {showOAuthGuide && (
          <div
            className="space-y-1.5 rounded-xl border p-3 text-[11px] leading-relaxed"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <div>1. Buka Google Cloud Console lalu buat 1 project gratis.</div>
            <div>
              2. Aktifkan <strong>Google Sheets API</strong> dan{' '}
              <strong>Google Apps Script API</strong> di menu <em>APIs & Services</em>.
            </div>
            <div>
              3. Di <em>OAuth consent screen</em>, pilih <em>External</em> (mode Testing) lalu tambahkan email Google kamu di <strong>Test Users</strong>.
            </div>
            <div>
              4. Di <em>Credentials -&gt; Create Credentials -&gt; OAuth client ID</em>, pilih jenis <strong>Desktop app</strong>, lalu tempel Client ID &amp; Secret ke langkah 2 di bawah.
            </div>
            <a
              href={GOOGLE_CLOUD_CREDENTIALS_URL}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-flex items-center gap-1 font-bold underline"
              style={{ color: 'var(--safe-fg)' }}
            >
              <span>Buka Google Cloud Credentials</span>
            </a>
          </div>
        )}
      </div>

      {/* STEP 2: OAuth Credentials + Login Google */}
      <div
        className="space-y-2.5 rounded-2xl border p-3.5"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-bold">2. Login Akun Google (OAuth PKCE)</div>
          {isLoggedIn && (
            <span
              className="rounded-full px-2 py-0.5 text-[10px] font-bold"
              style={{
                backgroundColor: 'var(--safe-bg)',
                color: 'var(--safe-fg)',
              }}
            >
              Terhubung
            </span>
          )}
        </div>

        <form onSubmit={handleSaveOAuthCreds} className="space-y-2">
          <div>
            <label
              htmlFor="clasp-client-id"
              className="mb-1 block text-[11px] font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              OAuth Client ID (Desktop app)
            </label>
            <input
              ref={clientIdRef}
              id="clasp-client-id"
              type="text"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={clientIdInput}
              onChange={(e) => setClientIdInput(e.target.value)}
              onInput={(e) => setClientIdInput((e.target as HTMLInputElement).value)}
              placeholder="123456789-xxxx.apps.googleusercontent.com"
              className="min-h-[40px] w-full rounded-xl border px-3 text-xs"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>

          <div>
            <label
              htmlFor="clasp-client-secret"
              className="mb-1 block text-[11px] font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              OAuth Client Secret (Disimpan Lokal di HP Saja)
            </label>
            <div className="flex gap-1.5">
              <input
                ref={clientSecretRef}
                id="clasp-client-secret"
                type={showSecret ? 'text' : 'password'}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                value={clientSecretInput}
                onChange={(e) => setClientSecretInput(e.target.value)}
                onInput={(e) =>
                  setClientSecretInput((e.target as HTMLInputElement).value)
                }
                placeholder="GOCSPX-..."
                className="min-h-[40px] flex-1 rounded-xl border px-3 text-xs"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <button
                type="button"
                onClick={() => setShowSecret((v) => !v)}
                aria-label={showSecret ? 'Sembunyikan secret' : 'Lihat secret'}
                className="pressable flex h-[40px] w-[40px] shrink-0 items-center justify-center rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <AppIcon name={showSecret ? 'eye-off' : 'eye'} size={15} />
              </button>
              <button
                type="submit"
                className="pressable min-h-[40px] shrink-0 rounded-xl border px-3 text-xs font-semibold"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              >
                Simpan
              </button>
            </div>
          </div>
        </form>

        {isLoggedIn ? (
          <div
            className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
            style={{
              backgroundColor: 'var(--safe-bg)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--safe-fg)',
            }}
          >
            <div className="min-w-0 truncate font-semibold">
              {claspState.userEmail}
            </div>
            <button
              type="button"
              onClick={() =>
                setConfirmAction({
                  title: 'Logout dari akun Google?',
                  description:
                    'Sesi OAuth di HP akan dihapus. Google Sheet dan Web App yang sudah terpasang tetap berjalan normal.',
                  confirmLabel: 'Ya, Logout',
                  danger: true,
                  onConfirm: () => {
                    setConfirmAction(null);
                    handleLogout();
                  },
                })
              }
              className="pressable shrink-0 rounded-lg bg-white/80 px-2.5 py-1 text-[11px] font-bold text-zinc-900"
            >
              Logout
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={authBusy || !clientIdInput.trim()}
            onClick={handleGoogleLogin}
            className="pressable flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold disabled:opacity-55"
            style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
          >
            <AppIcon name="sync" size={15} />
            <span>
              {authBusy
                ? 'Menunggu login di browser...'
                : supportsNativeGoogleOAuth()
                  ? 'Login dengan Google'
                  : 'Login Google (Aktif di APK Android)'}
            </span>
          </button>
        )}
      </div>

      {/* STEP 3: 1-Click Install / Update Apps Script */}
      <div
        className="space-y-2.5 rounded-2xl border p-3.5"
        style={{
          backgroundColor: 'var(--bg-canvas)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="text-xs font-bold">
          3. Install &amp; Deploy Otomatis (Sheet + Code.gs + Dashboard)
        </div>

        {!hasExistingInstall ? (
          <>
            <div>
              <label
                htmlFor="clasp-sheet-title"
                className="mb-1 block text-[11px] font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                Nama Google Spreadsheet Baru
              </label>
              <input
                id="clasp-sheet-title"
                type="text"
                value={sheetTitle}
                onChange={(e) => setSheetTitle(e.target.value)}
                placeholder="Cadangan Audit Kehidupan"
                className="min-h-[40px] w-full rounded-xl border px-3 text-xs"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <button
              type="button"
              disabled={deployBusy || !isLoggedIn}
              onClick={runInstallNew}
              className="pressable flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold disabled:opacity-50"
              style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
            >
              <AppIcon name="upload" size={15} />
              <span>
                {deployBusy
                  ? progress?.label || 'Memasang otomatis...'
                  : 'Install Otomatis (Buat Sheet + Deploy Web App)'}
              </span>
            </button>
          </>
        ) : (
          <div className="space-y-2.5">
            <div
              className="rounded-xl border p-3 text-[11px]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold">Apps Script Terpasang Otomatis</span>
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                  style={{
                    backgroundColor: 'var(--safe-bg)',
                    color: 'var(--safe-fg)',
                  }}
                >
                  v{claspState.lastDeployedVersion || APP_VERSION}
                </span>
              </div>
              {claspState.lastDeployedAt && (
                <div className="mt-1" style={{ color: 'var(--text-muted)' }}>
                  Terakhir deploy:{' '}
                  {new Date(claspState.lastDeployedAt).toLocaleString('id-ID')}
                </div>
              )}
              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                {claspState.webAppUrl && (
                  <a
                    href={claspState.webAppUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="pressable flex min-h-[36px] items-center justify-center rounded-lg px-2 text-[11px] font-bold"
                    style={{
                      backgroundColor: 'var(--safe-bg)',
                      color: 'var(--safe-fg)',
                    }}
                  >
                    Buka Dashboard
                  </a>
                )}
                {claspState.spreadsheetUrl && (
                  <a
                    href={claspState.spreadsheetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="pressable flex min-h-[36px] items-center justify-center rounded-lg border px-2 text-[11px] font-semibold"
                    style={{
                      backgroundColor: 'var(--bg-surface-2)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    Buka Google Sheet
                  </a>
                )}
              </div>
            </div>

            <button
              type="button"
              disabled={deployBusy || !isLoggedIn}
              onClick={runUpdateExisting}
              className="pressable flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-3 text-xs font-bold disabled:opacity-50"
              style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
            >
              <AppIcon name="sync" size={15} />
              <span>
                {deployBusy
                  ? progress?.label || 'Memperbarui script...'
                  : `1-Klik Update Script ke v${APP_VERSION}`}
              </span>
            </button>

            <button
              type="button"
              disabled={deployBusy || !isLoggedIn}
              onClick={() =>
                setConfirmAction({
                  title: 'Install baru & buat Google Sheet baru?',
                  description:
                    'Ini akan membuat file Google Spreadsheet dan Web App baru terpisah dari yang sekarang. Data lama di Sheet lama tidak dihapus.',
                  confirmLabel: 'Ya, Buat Baru',
                  onConfirm: () => {
                    setConfirmAction(null);
                    runInstallNew();
                  },
                })
              }
              className="pressable min-h-[38px] w-full rounded-xl border text-[11px] font-semibold disabled:opacity-50"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              Install Ulang (Buat Sheet &amp; Web App Baru)
            </button>
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className="space-y-2 rounded-xl px-3 py-2.5 text-[11.5px] font-medium"
            style={{
              backgroundColor: feedback.ok ? 'var(--safe-bg)' : 'var(--danger-bg)',
              color: feedback.ok ? 'var(--safe-fg)' : 'var(--danger-fg)',
            }}
          >
            <div>{feedback.text}</div>
            {feedback.needsApiEnable && (
              <a
                href={GOOGLE_APPS_SCRIPT_API_SETTINGS_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-block rounded-lg bg-white px-3 py-1.5 text-[11px] font-bold text-zinc-950"
              >
                Aktifkan Apps Script API Sekarang
              </a>
            )}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction?.title ?? ''}
        description={confirmAction?.description ?? ''}
        confirmLabel={confirmAction?.confirmLabel ?? 'Lanjutkan'}
        danger={confirmAction?.danger}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => confirmAction?.onConfirm()}
      />
    </div>
  );
};
