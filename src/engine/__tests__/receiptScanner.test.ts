import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  maskApiKeyPreview,
  sanitizeGeminiApiKey,
  testGeminiApiConnection,
} from '../receiptScanner';
import { mergeRemoteIntoLocalState } from '../sync';
import { createEmptyDatabaseState } from '../../data/defaults';

describe('Gemini receipt scanner helpers and connection test', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sanitizes stray whitespace/newlines and masks key preview cleanly', () => {
    const raw = '  demoKeyTest1234\n567890ABCD  ';
    const clean = sanitizeGeminiApiKey(raw);
    expect(clean).toBe('demoKeyTest1234567890ABCD');
    expect(maskApiKeyPreview(clean)).toBe('demoKe...ABCD');
    expect(maskApiKeyPreview('')).toBe('');
  });

  it('verifies Gemini connection and falls back from 404 model cleanly', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 404,
        json: async () => ({ error: { message: 'Model not found' } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const res = await testGeminiApiConnection('demo-gemini-key-123456', {
      models: ['gemini-old-flash', 'gemini-new-flash'],
    });
    expect(res.ok).toBe(true);
    expect(res.model).toBe('gemini-new-flash');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reports each model as it is checked, and a missing model is not fatal', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);

    const steps: string[] = [];
    const res = await testGeminiApiConnection('demo-gemini-key-123456', {
      models: ['m-a', 'm-b', 'm-c'],
      onProgress: (m, st) => steps.push(`${m}:${st}`),
    });
    expect(res.ok).toBe(true);
    expect(res.model).toBe('m-a');
    expect(steps).toEqual([
      'm-a:checking', 'm-a:ok',
      'm-b:checking', 'm-b:missing',
      'm-c:checking', 'm-c:ok',
    ]);
    // Model lookup only: no generation request body is sent
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'GET' });
  });

  it('surfaces real Google error detail when API key is rejected', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 400,
      json: async () => ({ error: { message: 'API key not valid. Please pass a valid API key.' } }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await testGeminiApiConnection('bad-key-123', { models: ['gemini-flash-latest'] });
    expect(res.ok).toBe(false);
    expect(res.message).toContain('API key not valid');
  });

  it('preserves local API keys during full-replace migration JSON import', () => {
    const local = createEmptyDatabaseState();
    local.settings.geminiApiKey = 'demo-local-gemini-keep';
    local.settings.holidayApiKey = 'demo-local-holiday-keep';
    local.settings.syncKey = 'sync_keep_123';

    const merged = mergeRemoteIntoLocalState(
      local,
      {
        transactions: [],
        categories: local.categories,
        savingsGoals: [],
        recurringBills: [],
        holidays: [],
        settings: {
          ...local.settings,
          defaultPayday: 28,
        },
      },
      true
    );

    expect(merged.settings.geminiApiKey).toBe('demo-local-gemini-keep');
    expect(merged.settings.holidayApiKey).toBe('demo-local-holiday-keep');
    expect(merged.settings.syncKey).toBe('sync_keep_123');
  });
});
