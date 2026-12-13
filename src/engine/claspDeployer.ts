import codeGsRaw from '../../apps-script/Code.gs?raw';
import dashboardHtmlRaw from '../../apps-script/Dashboard.html?raw';
import { APP_VERSION } from '../version';
import {
  ensureFreshGoogleAccessToken,
  readClaspLocalState,
  saveClaspLocalState,
  type ClaspLocalState,
} from './googleOAuth';

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const SCRIPT_API_BASE = 'https://script.googleapis.com/v1/projects';

const INITIAL_SHEET_TABS = [
  'Transactions',
  'Categories',
  'SavingsGoals',
  'RecurringBills',
  'Holidays',
  'SplitContacts',
  'Periods',
  'Settings',
  'SyncMeta',
] as const;

export const APPS_SCRIPT_MANIFEST_JSON = JSON.stringify(
  {
    timeZone: 'Asia/Jakarta',
    dependencies: {},
    exceptionLogging: 'STACKDRIVER',
    runtimeVersion: 'V8',
    webapp: {
      executeAs: 'USER_DEPLOYING',
      access: 'ANYONE_ANONYMOUS',
    },
  },
  null,
  2
);

export type ClaspStepId =
  | 'auth'
  | 'sheet'
  | 'project'
  | 'content'
  | 'version'
  | 'deploy';

export interface ClaspProgressEvent {
  step: ClaspStepId;
  label: string;
}

export interface ClaspDeployResult {
  ok: boolean;
  code?: 'APPS_SCRIPT_API_DISABLED' | 'AUTH_REQUIRED' | 'API_ERROR';
  claspState?: ClaspLocalState;
  message: string;
}

interface GoogleApiErrorBody {
  error?: {
    code?: number;
    message?: string;
    status?: string;
  };
}

async function parseGoogleError(res: Response): Promise<{
  message: string;
  isAppsScriptApiDisabled: boolean;
}> {
  let detail = '';
  try {
    const json = (await res.json()) as GoogleApiErrorBody;
    detail = String(json?.error?.message || '').trim();
  } catch {
    // ignore non-JSON body
  }
  const lower = detail.toLowerCase();
  const isAppsScriptApiDisabled =
    res.status === 403 &&
    (lower.includes('apps script api') ||
      lower.includes('user has not enabled') ||
      lower.includes('script.google.com/home/usersettings'));
  return {
    message: detail || `HTTP ${res.status}`,
    isAppsScriptApiDisabled,
  };
}

function extractWebAppUrl(deployment: {
  deploymentId?: string;
  entryPoints?: Array<{
    entryPointType?: string;
    webApp?: { url?: string };
  }>;
}): string {
  const webEntry = deployment.entryPoints?.find(
    (e) => e.entryPointType === 'WEB_APP' && e.webApp?.url
  );
  if (webEntry?.webApp?.url) return webEntry.webApp.url;
  if (deployment.deploymentId) {
    return `https://script.google.com/macros/s/${deployment.deploymentId}/exec`;
  }
  return '';
}

export function buildAppsScriptFilesPayload(
  codeSource: string = codeGsRaw,
  dashboardSource: string = dashboardHtmlRaw
) {
  return {
    files: [
      {
        name: 'appsscript',
        type: 'JSON',
        source: APPS_SCRIPT_MANIFEST_JSON,
      },
      {
        name: 'Code',
        type: 'SERVER_JS',
        source: codeSource,
      },
      {
        name: 'Dashboard',
        type: 'HTML',
        source: dashboardSource,
      },
    ],
  };
}

async function createAuditSpreadsheet(
  accessToken: string,
  title: string
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const res = await fetch(SHEETS_API_BASE, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: title.trim() || 'Cadangan Audit Kehidupan',
        locale: 'id_ID',
        timeZone: 'Asia/Jakarta',
      },
      sheets: INITIAL_SHEET_TABS.map((name) => ({
        properties: { title: name },
      })),
    }),
  });
  if (!res.ok) {
    const err = await parseGoogleError(res);
    throw new Error(`Gagal membuat Google Sheet: ${err.message}`);
  }
  const data = (await res.json()) as {
    spreadsheetId?: string;
    spreadsheetUrl?: string;
  };
  if (!data.spreadsheetId) {
    throw new Error('Google Sheets tidak mengembalikan spreadsheetId.');
  }
  return {
    spreadsheetId: data.spreadsheetId,
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
  };
}

async function createBoundScriptProject(
  accessToken: string,
  spreadsheetId: string,
  title: string
): Promise<{ scriptId: string }> {
  const res = await fetch(SCRIPT_API_BASE, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      title: `${title.trim() || 'Audit Kehidupan'} Backend`,
      parentId: spreadsheetId,
    }),
  });
  if (!res.ok) {
    const err = await parseGoogleError(res);
    if (err.isAppsScriptApiDisabled) {
      const apiErr = new Error(
        'Google Apps Script API belum diaktifkan di akun Google kamu. Buka script.google.com/home/usersettings lalu aktifkan toggle Google Apps Script API ke ON.'
      ) as Error & { code?: string };
      apiErr.code = 'APPS_SCRIPT_API_DISABLED';
      throw apiErr;
    }
    throw new Error(`Gagal membuat project Apps Script: ${err.message}`);
  }
  const data = (await res.json()) as { scriptId?: string };
  if (!data.scriptId) {
    throw new Error('Google Apps Script tidak mengembalikan scriptId.');
  }
  return { scriptId: data.scriptId };
}

async function pushScriptContent(
  accessToken: string,
  scriptId: string
): Promise<void> {
  const res = await fetch(`${SCRIPT_API_BASE}/${encodeURIComponent(scriptId)}/content`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(buildAppsScriptFilesPayload()),
  });
  if (!res.ok) {
    const err = await parseGoogleError(res);
    if (err.isAppsScriptApiDisabled) {
      const apiErr = new Error(
        'Google Apps Script API belum aktif di akun Google kamu.'
      ) as Error & { code?: string };
      apiErr.code = 'APPS_SCRIPT_API_DISABLED';
      throw apiErr;
    }
    throw new Error(`Gagal mengunggah Code.gs & Dashboard.html: ${err.message}`);
  }
}

async function createScriptVersion(
  accessToken: string,
  scriptId: string,
  description: string
): Promise<number> {
  const res = await fetch(`${SCRIPT_API_BASE}/${encodeURIComponent(scriptId)}/versions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ description }),
  });
  if (!res.ok) {
    const err = await parseGoogleError(res);
    throw new Error(`Gagal membuat versi Apps Script: ${err.message}`);
  }
  const data = (await res.json()) as { versionNumber?: number };
  if (!data.versionNumber) {
    throw new Error('Versi Apps Script tidak berhasil dibuat.');
  }
  return data.versionNumber;
}

async function createOrUpdateWebAppDeployment(params: {
  accessToken: string;
  scriptId: string;
  versionNumber: number;
  existingDeploymentId?: string;
}): Promise<{ deploymentId: string; webAppUrl: string }> {
  const { accessToken, scriptId, versionNumber, existingDeploymentId } = params;
  const description = `Audit Kehidupan v${APP_VERSION}`;

  if (existingDeploymentId) {
    const res = await fetch(
      `${SCRIPT_API_BASE}/${encodeURIComponent(scriptId)}/deployments/${encodeURIComponent(existingDeploymentId)}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          deploymentConfig: {
            scriptId,
            versionNumber,
            manifestFileName: 'appsscript',
            description,
          },
        }),
      }
    );
    if (!res.ok) {
      const err = await parseGoogleError(res);
      throw new Error(`Gagal memperbarui deployment Web App: ${err.message}`);
    }
    const data = (await res.json()) as {
      deploymentId?: string;
      entryPoints?: Array<{ entryPointType?: string; webApp?: { url?: string } }>;
    };
    const depId = data.deploymentId || existingDeploymentId;
    return {
      deploymentId: depId,
      webAppUrl: extractWebAppUrl({ deploymentId: depId, entryPoints: data.entryPoints }),
    };
  }

  const res = await fetch(
    `${SCRIPT_API_BASE}/${encodeURIComponent(scriptId)}/deployments`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        versionNumber,
        manifestFileName: 'appsscript',
        description,
      }),
    }
  );
  if (!res.ok) {
    const err = await parseGoogleError(res);
    throw new Error(`Gagal deploy Web App: ${err.message}`);
  }
  const data = (await res.json()) as {
    deploymentId?: string;
    entryPoints?: Array<{ entryPointType?: string; webApp?: { url?: string } }>;
  };
  if (!data.deploymentId) {
    throw new Error('Google tidak mengembalikan deploymentId.');
  }
  return {
    deploymentId: data.deploymentId,
    webAppUrl: extractWebAppUrl(data),
  };
}

/**
 * Full 1-click Clasp-like installation directly from the Android app:
 * 1) Creates new Google Sheet with all 9 tabs
 * 2) Creates bound Apps Script project
 * 3) Pushes appsscript.json + Code.gs + Dashboard.html
 * 4) Creates version 1
 * 5) Deploys Web App and returns live /exec URL
 */
export async function installAppsScriptEndToEnd(params: {
  sheetTitle: string;
  onProgress?: (ev: ClaspProgressEvent) => void;
}): Promise<ClaspDeployResult> {
  params.onProgress?.({ step: 'auth', label: 'Memeriksa sesi login Google...' });
  const token = await ensureFreshGoogleAccessToken();
  if (!token.ok || !token.accessToken) {
    return { ok: false, code: 'AUTH_REQUIRED', message: token.message };
  }

  try {
    params.onProgress?.({ step: 'sheet', label: 'Membuat Google Spreadsheet baru...' });
    const sheet = await createAuditSpreadsheet(token.accessToken, params.sheetTitle);

    params.onProgress?.({
      step: 'project',
      label: 'Membuat project Apps Script terikat ke Sheet...',
    });
    const project = await createBoundScriptProject(
      token.accessToken,
      sheet.spreadsheetId,
      params.sheetTitle
    );

    params.onProgress?.({
      step: 'content',
      label: 'Mengunggah Code.gs & Dashboard.html...',
    });
    await pushScriptContent(token.accessToken, project.scriptId);

    params.onProgress?.({ step: 'version', label: 'Membuat versi deployment...' });
    const versionNumber = await createScriptVersion(
      token.accessToken,
      project.scriptId,
      `Audit Kehidupan v${APP_VERSION}`
    );

    params.onProgress?.({ step: 'deploy', label: 'Mempublikasikan Web App...' });
    const deployed = await createOrUpdateWebAppDeployment({
      accessToken: token.accessToken,
      scriptId: project.scriptId,
      versionNumber,
    });

    const saved = saveClaspLocalState({
      spreadsheetId: sheet.spreadsheetId,
      spreadsheetUrl: sheet.spreadsheetUrl,
      scriptId: project.scriptId,
      deploymentId: deployed.deploymentId,
      webAppUrl: deployed.webAppUrl,
      lastDeployedVersion: APP_VERSION,
      lastDeployedAt: new Date().toISOString(),
    });

    return {
      ok: true,
      claspState: saved,
      message:
        'Google Sheet & Apps Script Web App selesai dibuat otomatis! Buka Dashboard sekarang untuk membuat SYNC_KEY.',
    };
  } catch (err) {
    const typed = err as Error & { code?: string };
    return {
      ok: false,
      code:
        typed.code === 'APPS_SCRIPT_API_DISABLED'
          ? 'APPS_SCRIPT_API_DISABLED'
          : 'API_ERROR',
      message: typed.message || 'Gagal memasang Apps Script secara otomatis.',
    };
  }
}

/**
 * 1-click Clasp-like update (`clasp push && clasp deploy -i <id>`):
 * Pushes the latest bundled Code.gs & Dashboard.html to the existing deployment
 * WITHOUT changing the Web App URL or SYNC_KEY.
 */
export async function updateAppsScriptEndToEnd(params: {
  onProgress?: (ev: ClaspProgressEvent) => void;
}): Promise<ClaspDeployResult> {
  const cur = readClaspLocalState();
  if (!cur.scriptId || !cur.deploymentId) {
    return {
      ok: false,
      code: 'API_ERROR',
      message:
        'Belum ada instalasi Apps Script otomatis yang tercatat. Jalankan Install Otomatis terlebih dahulu.',
    };
  }

  params.onProgress?.({ step: 'auth', label: 'Memeriksa sesi login Google...' });
  const token = await ensureFreshGoogleAccessToken();
  if (!token.ok || !token.accessToken) {
    return { ok: false, code: 'AUTH_REQUIRED', message: token.message };
  }

  try {
    params.onProgress?.({
      step: 'content',
      label: 'Mengunggah Code.gs & Dashboard.html terbaru...',
    });
    await pushScriptContent(token.accessToken, cur.scriptId);

    params.onProgress?.({ step: 'version', label: 'Membuat versi baru...' });
    const versionNumber = await createScriptVersion(
      token.accessToken,
      cur.scriptId,
      `Update Audit Kehidupan v${APP_VERSION}`
    );

    params.onProgress?.({
      step: 'deploy',
      label: 'Memperbarui Web App tanpa mengganti URL...',
    });
    const deployed = await createOrUpdateWebAppDeployment({
      accessToken: token.accessToken,
      scriptId: cur.scriptId,
      versionNumber,
      existingDeploymentId: cur.deploymentId,
    });

    const saved = saveClaspLocalState({
      deploymentId: deployed.deploymentId,
      webAppUrl: deployed.webAppUrl || cur.webAppUrl,
      lastDeployedVersion: APP_VERSION,
      lastDeployedAt: new Date().toISOString(),
    });

    return {
      ok: true,
      claspState: saved,
      message: `Apps Script berhasil diperbarui ke v${APP_VERSION} dengan URL & SYNC_KEY yang sama!`,
    };
  } catch (err) {
    const typed = err as Error & { code?: string };
    return {
      ok: false,
      code:
        typed.code === 'APPS_SCRIPT_API_DISABLED'
          ? 'APPS_SCRIPT_API_DISABLED'
          : 'API_ERROR',
      message: typed.message || 'Gagal memperbarui Apps Script.',
    };
  }
}
