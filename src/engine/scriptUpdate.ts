import codeGsRaw from '../../apps-script/Code.gs?raw';
import dashboardHtmlRaw from '../../apps-script/Dashboard.html?raw';
import { APP_VERSION } from '../version';
import { postToAppsScript } from './appsScriptClient';

/**
 * Keeps the user's Apps Script on the same version as the app. The script downloads the
 * version from the GitHub release itself (action updateCode) and only accepts it when the
 * files match the fingerprints sent here, which come from the copy bundled in this app.
 */

/** Where the files of a release live, for people who update by hand */
export function releaseFileUrl(file: 'Code.gs' | 'Dashboard.html', version = APP_VERSION): string {
  return `https://raw.githubusercontent.com/rezamahendraaa23/auditkehidupanapp/v${version}/apps-script/${file}`;
}

/** Same rule as the script: fingerprints are taken without \r */
async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text.replace(/\r\n/g, '\n'));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function bundledFingerprints(): Promise<{ codeSha256: string; dashboardSha256: string }> {
  return Promise.all([sha256Hex(codeGsRaw), sha256Hex(dashboardHtmlRaw)]).then(([codeSha256, dashboardSha256]) => ({
    codeSha256,
    dashboardSha256,
  }));
}

/** "2.4.1" vs "2.4.0": -1, 0 or 1 (pre-release tags sort before the release) */
export function compareVersions(a: string, b: string): number {
  const [ca, ...ra] = a.split('-');
  const [cb, ...rb] = b.split('-');
  const na = ca.split('.').map(Number);
  const nb = cb.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    if ((na[i] || 0) !== (nb[i] || 0)) return (na[i] || 0) < (nb[i] || 0) ? -1 : 1;
  }
  const pa = ra.join('-');
  const pb = rb.join('-');
  if (pa === pb) return 0;
  if (!pa) return 1;
  if (!pb) return -1;
  return pa.localeCompare(pb, undefined, { numeric: true }) < 0 ? -1 : 1;
}

export type ScriptStatus =
  /** Same version as the app, updates itself */
  | { kind: 'current'; version: string }
  /** Just brought up to this version */
  | { kind: 'updated'; version: string; from: string }
  /**
   * Has to be pasted by hand once: from before automatic updates, or the new version was
   * downloaded but cannot run in that sheet
   */
  | { kind: 'manual' }
  /** Could not be checked or updated now (offline, wrong key, download failed) */
  | { kind: 'failed'; message: string; version?: string };

interface ServerReply {
  ok?: boolean;
  message?: string;
  version?: string;
  autoUpdate?: boolean;
  updated?: boolean;
  failedVersion?: string;
}

/** Asks the script its version and, when older than the app, has it update itself */
export async function syncScriptVersion(endpointUrl: string, syncKey: string): Promise<ScriptStatus> {
  let info: ServerReply;
  try {
    info = await postToAppsScript<ServerReply>(endpointUrl, { action: 'codeInfo', syncKey });
  } catch (err) {
    return { kind: 'failed', message: err instanceof Error ? err.message : 'Apps Script tidak bisa dihubungi.' };
  }
  if (!info.ok) {
    // A script from before 2.4.1 answers "Aksi tidak dikenal."; a wrong key says SYNC_KEY
    const msg = String(info.message ?? '');
    return /tidak dikenal/i.test(msg) ? { kind: 'manual' } : { kind: 'failed', message: msg || 'Apps Script menolak.' };
  }
  const version = String(info.version ?? '');
  if (!version) return { kind: 'manual' };
  if (compareVersions(version, APP_VERSION) >= 0) return { kind: 'current', version };
  // This version was downloaded before but cannot run there: asking again would only
  // report a success that never takes effect
  if (info.failedVersion && compareVersions(String(info.failedVersion), APP_VERSION) >= 0) {
    return { kind: 'manual' };
  }

  let reply: ServerReply;
  try {
    reply = await postToAppsScript<ServerReply>(endpointUrl, {
      action: 'updateCode',
      syncKey,
      version: APP_VERSION,
      ...(await bundledFingerprints()),
    });
  } catch (err) {
    return { kind: 'failed', version, message: err instanceof Error ? err.message : 'Pembaruan Apps Script gagal.' };
  }
  if (!reply.ok) return { kind: 'failed', version, message: String(reply.message ?? 'Pembaruan Apps Script gagal.') };
  return { kind: 'updated', version: String(reply.version ?? APP_VERSION), from: version };
}
