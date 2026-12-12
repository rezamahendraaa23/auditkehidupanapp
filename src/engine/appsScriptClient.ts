import { Capacitor, CapacitorHttp } from '@capacitor/core';

const ACCESS_HINT =
  'Buka Apps Script > Deploy > Manage deployments > Edit, set "Who has access" ke "Anyone", lalu Deploy versi baru dan salin ulang URL /exec.';

// Returns a human-readable problem with the URL, or null when it looks like a Web App /exec URL.
export function validateAppsScriptUrl(rawUrl: string): string | null {
  const url = rawUrl.trim();
  if (!/^https:\/\/script\.google\.com\//i.test(url)) {
    return 'URL harus diawali https://script.google.com/ (URL Web App dari menu Deploy).';
  }
  if (/\/dev(\?|$)/i.test(url)) {
    return 'URL berakhiran /dev hanya bisa dibuka pemilik script. Pakai URL yang berakhiran /exec.';
  }
  if (!/\/exec(\?|$)/i.test(url)) {
    return 'URL harus berakhiran /exec. Salin dari Deploy > Manage deployments > Web app URL, bukan dari address bar editor.';
  }
  return null;
}

function parseAppsScriptBody<T>(raw: unknown): T {
  if (raw && typeof raw === 'object') return raw as T;
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text.startsWith('<')) {
    // Google answers with an HTML login/permission page when the deployment is not public
    throw new Error(`Apps Script membalas halaman login Google, bukan data. ${ACCESS_HINT}`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error('Balasan Apps Script bukan JSON yang valid. Pastikan Code.gs terbaru sudah di-deploy.');
  }
}

/**
 * POST a JSON body to the user's Apps Script Web App.
 * On Android it goes through native HTTP, which is not subject to WebView CORS rules;
 * in the browser it uses text/plain so no CORS preflight is sent.
 */
export async function postToAppsScript<T>(endpointUrl: string, body: unknown): Promise<T> {
  const url = endpointUrl.trim();
  const urlProblem = validateAppsScriptUrl(url);
  if (urlProblem) throw new Error(urlProblem);

  const data = JSON.stringify(body);

  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.request({
      url,
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      data,
      connectTimeout: 20000,
      readTimeout: 120000,
    });
    if (res.status === 401 || res.status === 403) {
      throw new Error(`Akses ditolak Google (HTTP ${res.status}). ${ACCESS_HINT}`);
    }
    if (res.status === 404) {
      throw new Error('Web App tidak ditemukan (HTTP 404). Deployment mungkin sudah dihapus, salin ulang URL /exec.');
    }
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Server Google Sheet membalas HTTP ${res.status}.`);
    }
    return parseAppsScriptBody<T>(res.data);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: data,
    });
  } catch {
    throw new Error(
      `Browser memblokir balasan Apps Script (Failed to fetch). Biasanya karena akses deployment belum "Anyone" atau akun Google Workspace kantor membatasi akses publik. ${ACCESS_HINT}`
    );
  }
  if (!response.ok) {
    throw new Error(`Server Google Sheet membalas HTTP ${response.status}.`);
  }
  return parseAppsScriptBody<T>(await response.text());
}
