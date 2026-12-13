import { Capacitor, registerPlugin } from '@capacitor/core';

export const GOOGLE_APPS_SCRIPT_API_SETTINGS_URL =
  'https://script.google.com/home/usersettings';
export const GOOGLE_CLOUD_CREDENTIALS_URL =
  'https://console.cloud.google.com/apis/credentials';

export const GOOGLE_CLASP_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/script.projects',
  'https://www.googleapis.com/auth/script.deployments',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

const LOCAL_CLASP_STORAGE_KEY = 'ak_local_clasp_state_v1';

export interface ClaspLocalState {
  clientId: string;
  clientSecret: string;
  accessToken: string;
  refreshToken: string;
  tokenExpiresAt: number; // epoch ms
  userEmail: string;
  spreadsheetId: string;
  spreadsheetUrl: string;
  scriptId: string;
  deploymentId: string;
  webAppUrl: string;
  lastDeployedVersion: string;
  lastDeployedAt: string;
}

const EMPTY_CLASP_STATE: ClaspLocalState = {
  clientId: '',
  clientSecret: '',
  accessToken: '',
  refreshToken: '',
  tokenExpiresAt: 0,
  userEmail: '',
  spreadsheetId: '',
  spreadsheetUrl: '',
  scriptId: '',
  deploymentId: '',
  webAppUrl: '',
  lastDeployedVersion: '',
  lastDeployedAt: '',
};

interface GoogleOAuthNativePlugin {
  authorize(options: {
    authBaseUrl: string;
    clientId: string;
    scope: string;
    state: string;
    codeChallenge: string;
  }): Promise<{
    code: string;
    state: string;
    redirectUri: string;
  }>;
  cancel(): Promise<void>;
}

const GoogleOAuthNative = registerPlugin<GoogleOAuthNativePlugin>('GoogleOAuth');

export function supportsNativeGoogleOAuth(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function readClaspLocalState(): ClaspLocalState {
  try {
    if (typeof localStorage === 'undefined') return { ...EMPTY_CLASP_STATE };
    const raw = localStorage.getItem(LOCAL_CLASP_STORAGE_KEY);
    if (!raw) return { ...EMPTY_CLASP_STATE };
    const parsed = JSON.parse(raw) as Partial<ClaspLocalState>;
    return { ...EMPTY_CLASP_STATE, ...parsed };
  } catch {
    return { ...EMPTY_CLASP_STATE };
  }
}

export function saveClaspLocalState(patch: Partial<ClaspLocalState>): ClaspLocalState {
  const next: ClaspLocalState = {
    ...readClaspLocalState(),
    ...patch,
  };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCAL_CLASP_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function clearClaspAuthSession(): ClaspLocalState {
  return saveClaspLocalState({
    accessToken: '',
    refreshToken: '',
    tokenExpiresAt: 0,
    userEmail: '',
  });
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateRandomUrlSafeString(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export async function createPkceChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

export async function exchangeAuthCodeForTokens(params: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  codeVerifier: string;
}): Promise<{
  ok: boolean;
  accessToken?: string;
  refreshToken?: string;
  expiresIn?: number;
  message: string;
}> {
  const body = new URLSearchParams({
    code: params.code,
    client_id: params.clientId.trim(),
    redirect_uri: params.redirectUri,
    grant_type: 'authorization_code',
    code_verifier: params.codeVerifier,
  });
  if (params.clientSecret.trim()) {
    body.set('client_secret', params.clientSecret.trim());
  }

  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };
    if (!res.ok || !data.access_token) {
      const detail = data.error_description || data.error || `HTTP ${res.status}`;
      return {
        ok: false,
        message: `Gagal menukar kode login Google (${detail}). Periksa Client ID & Client Secret.`,
      };
    }
    return {
      ok: true,
      accessToken: data.access_token,
      refreshToken: data.refresh_token || '',
      expiresIn: Number(data.expires_in) || 3500,
      message: 'Token Google berhasil diperoleh.',
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Gagal menghubungi server token Google (${err.message}).`
          : 'Gagal menghubungi server token Google.',
    };
  }
}

export async function refreshGoogleAccessToken(params: {
  refreshToken: string;
  clientId: string;
  clientSecret: string;
}): Promise<{ ok: boolean; accessToken?: string; expiresIn?: number; message: string }> {
  const body = new URLSearchParams({
    refresh_token: params.refreshToken,
    client_id: params.clientId.trim(),
    grant_type: 'refresh_token',
  });
  if (params.clientSecret.trim()) {
    body.set('client_secret', params.clientSecret.trim());
  }

  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const data = (await res.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };
    if (!res.ok || !data.access_token) {
      return {
        ok: false,
        message:
          data.error_description ||
          data.error ||
          'Sesi login Google kedaluwarsa. Silakan login ulang.',
      };
    }
    return {
      ok: true,
      accessToken: data.access_token,
      expiresIn: Number(data.expires_in) || 3500,
      message: 'Sesi Google diperbarui.',
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? `Gagal memperbarui sesi Google (${err.message}).`
          : 'Gagal memperbarui sesi Google.',
    };
  }
}

export async function fetchGoogleUserEmail(accessToken: string): Promise<string> {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return '';
    const data = (await res.json()) as { email?: string };
    return String(data.email || '').trim();
  } catch {
    return '';
  }
}

/**
 * Runs native Android loopback OAuth 2.0 PKCE login via system Chrome.
 * Never embeds any OAuth secret in source code; uses user's own Desktop OAuth client.
 */
export async function signInWithGoogleForClasp(params: {
  clientId: string;
  clientSecret: string;
}): Promise<{ ok: boolean; state?: ClaspLocalState; message: string }> {
  const cleanId = params.clientId.replace(/\s+/g, '');
  const cleanSecret = params.clientSecret.replace(/\s+/g, '');

  if (!cleanId) {
    return {
      ok: false,
      message: 'Masukkan OAuth Client ID (Desktop app) dari Google Cloud Console dulu.',
    };
  }
  if (!supportsNativeGoogleOAuth()) {
    return {
      ok: false,
      message:
        'Login OAuth otomatis berjalan di aplikasi Android (APK). Pasang APK v1.3.1 di HP untuk login Google 1-klik.',
    };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      message: 'Perangkat sedang offline. Sambungkan internet untuk login Google.',
    };
  }

  saveClaspLocalState({ clientId: cleanId, clientSecret: cleanSecret });

  try {
    const codeVerifier = generateRandomUrlSafeString(32);
    const codeChallenge = await createPkceChallenge(codeVerifier);
    const expectedState = generateRandomUrlSafeString(16);

    const authRes = await GoogleOAuthNative.authorize({
      authBaseUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      clientId: cleanId,
      scope: GOOGLE_CLASP_SCOPES,
      state: expectedState,
      codeChallenge,
    });

    if (authRes.state && authRes.state !== expectedState) {
      return {
        ok: false,
        message: 'Verifikasi keamanan state OAuth tidak cocok. Silakan ulangi login.',
      };
    }

    const tokenRes = await exchangeAuthCodeForTokens({
      code: authRes.code,
      clientId: cleanId,
      clientSecret: cleanSecret,
      redirectUri: authRes.redirectUri,
      codeVerifier,
    });

    if (!tokenRes.ok || !tokenRes.accessToken) {
      return { ok: false, message: tokenRes.message };
    }

    const email = await fetchGoogleUserEmail(tokenRes.accessToken);
    const next = saveClaspLocalState({
      clientId: cleanId,
      clientSecret: cleanSecret,
      accessToken: tokenRes.accessToken,
      refreshToken: tokenRes.refreshToken || readClaspLocalState().refreshToken,
      tokenExpiresAt: Date.now() + Math.max(60, (tokenRes.expiresIn ?? 3500) - 60) * 1000,
      userEmail: email || 'Akun Google Terhubung',
    });

    return {
      ok: true,
      state: next,
      message: `Login berhasil sebagai ${next.userEmail}.`,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof Error
          ? err.message
          : 'Login Google dibatalkan atau gagal.',
    };
  }
}

export async function ensureFreshGoogleAccessToken(): Promise<{
  ok: boolean;
  accessToken?: string;
  message: string;
}> {
  const cur = readClaspLocalState();
  if (cur.accessToken && cur.tokenExpiresAt > Date.now() + 30_000) {
    return { ok: true, accessToken: cur.accessToken, message: 'Token aktif.' };
  }
  if (cur.refreshToken && cur.clientId) {
    const refreshed = await refreshGoogleAccessToken({
      refreshToken: cur.refreshToken,
      clientId: cur.clientId,
      clientSecret: cur.clientSecret,
    });
    if (refreshed.ok && refreshed.accessToken) {
      saveClaspLocalState({
        accessToken: refreshed.accessToken,
        tokenExpiresAt:
          Date.now() + Math.max(60, (refreshed.expiresIn ?? 3500) - 60) * 1000,
      });
      return { ok: true, accessToken: refreshed.accessToken, message: 'Token diperbarui.' };
    }
    return { ok: false, message: refreshed.message };
  }
  return {
    ok: false,
    message: 'Belum login ke akun Google. Ketuk Login dengan Google terlebih dahulu.',
  };
}
