import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildAppsScriptFilesPayload,
  installAppsScriptEndToEnd,
  updateAppsScriptEndToEnd,
} from '../claspDeployer';
import { saveClaspLocalState } from '../googleOAuth';

function makeMemoryLocalStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
}

describe('Clasp-like direct Google Apps Script deployer', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', makeMemoryLocalStorage());
    saveClaspLocalState({
      clientId: 'demo-client-id.apps.googleusercontent.com',
      clientSecret: 'demo-secret',
      accessToken: 'demo-access-token',
      refreshToken: 'demo-refresh-token',
      tokenExpiresAt: Date.now() + 3600_000,
      userEmail: 'user@example.com',
      spreadsheetId: '',
      spreadsheetUrl: '',
      scriptId: '',
      deploymentId: '',
      webAppUrl: '',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('builds valid appsscript.json, Code.gs, and Dashboard.html payload', () => {
    const payload = buildAppsScriptFilesPayload('function doGet(){}', '<h1>OK</h1>');
    expect(payload.files).toHaveLength(3);
    expect(payload.files[0].name).toBe('appsscript');
    expect(payload.files[0].type).toBe('JSON');
    expect(payload.files[0].source).toContain('ANYONE_ANONYMOUS');
    expect(payload.files[1]).toEqual({
      name: 'Code',
      type: 'SERVER_JS',
      source: 'function doGet(){}',
    });
    expect(payload.files[2]).toEqual({
      name: 'Dashboard',
      type: 'HTML',
      source: '<h1>OK</h1>',
    });
  });

  it('creates spreadsheet, bound script, uploads files, versions, and deploys Web App', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          spreadsheetId: 'sheet_123',
          spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/sheet_123/edit',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ scriptId: 'script_456' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ scriptId: 'script_456' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ versionNumber: 1 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          deploymentId: 'AKfycbDeploy1',
          entryPoints: [
            {
              entryPointType: 'WEB_APP',
              webApp: { url: 'https://script.google.com/macros/s/AKfycbDeploy1/exec' },
            },
          ],
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const steps: string[] = [];
    const res = await installAppsScriptEndToEnd({
      sheetTitle: 'Cadangan Audit Kehidupan',
      onProgress: (ev) => steps.push(ev.step),
    });

    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(steps).toEqual(['auth', 'sheet', 'project', 'content', 'version', 'deploy']);
    expect(res.claspState?.spreadsheetId).toBe('sheet_123');
    expect(res.claspState?.scriptId).toBe('script_456');
    expect(res.claspState?.deploymentId).toBe('AKfycbDeploy1');
    expect(res.claspState?.webAppUrl).toBe(
      'https://script.google.com/macros/s/AKfycbDeploy1/exec'
    );
  });

  it('detects when user has not enabled Google Apps Script API and returns structured code', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          spreadsheetId: 'sheet_123',
          spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/sheet_123/edit',
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        json: async () => ({
          error: {
            code: 403,
            message:
              'User has not enabled the Apps Script API. Enable it by visiting https://script.google.com/home/usersettings then retry.',
          },
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const res = await installAppsScriptEndToEnd({
      sheetTitle: 'Cadangan Audit Kehidupan',
    });

    expect(res.ok).toBe(false);
    expect(res.code).toBe('APPS_SCRIPT_API_DISABLED');
  });

  it('updates existing deployment in-place without changing Web App URL', async () => {
    saveClaspLocalState({
      scriptId: 'script_456',
      deploymentId: 'AKfycbDeploy1',
      webAppUrl: 'https://script.google.com/macros/s/AKfycbDeploy1/exec',
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ versionNumber: 2 }) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          deploymentId: 'AKfycbDeploy1',
          entryPoints: [
            {
              entryPointType: 'WEB_APP',
              webApp: { url: 'https://script.google.com/macros/s/AKfycbDeploy1/exec' },
            },
          ],
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const res = await updateAppsScriptEndToEnd({});
    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[2][1]?.method).toBe('PUT');
    expect(res.claspState?.webAppUrl).toBe(
      'https://script.google.com/macros/s/AKfycbDeploy1/exec'
    );
  });
});
