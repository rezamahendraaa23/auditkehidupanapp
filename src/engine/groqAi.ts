/**
 * Groq: the fast, free brain for Réka (OpenAI-compatible API, called straight from the
 * app; Groq allows browser origins). The key stays on this device only, like the
 * Gemini key, and is never synced.
 */

const GROQ_BASE = 'https://api.groq.com/openai/v1';
const LOCAL_GROQ_KEY_STORAGE = 'ak_local_groq_api_key_v1';
const TIMEOUT_MS = 25_000;

/** Best answers first; the smaller model has its own free quota and is faster still */
export const GROQ_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'] as const;

export function sanitizeGroqApiKey(raw: string | null | undefined): string {
  return String(raw ?? '').replace(/\s+/g, '');
}

export function readGroqApiKey(): string {
  try {
    return sanitizeGroqApiKey(localStorage.getItem(LOCAL_GROQ_KEY_STORAGE));
  } catch {
    return '';
  }
}

export function saveGroqApiKey(raw: string): string {
  const clean = sanitizeGroqApiKey(raw);
  try {
    if (clean) localStorage.setItem(LOCAL_GROQ_KEY_STORAGE, clean);
    else localStorage.removeItem(LOCAL_GROQ_KEY_STORAGE);
  } catch {
    // Storage unavailable
  }
  return clean;
}

async function readError(res: Response): Promise<string> {
  try {
    const j = (await res.json()) as { error?: { message?: string } };
    return j?.error?.message?.trim() ?? '';
  } catch {
    return '';
  }
}

/** Checks the key by listing models: fast and uses no quota */
export async function testGroqKey(key: string): Promise<{ ok: boolean; message: string; models?: string[] }> {
  const clean = sanitizeGroqApiKey(key);
  if (!clean) return { ok: false, message: 'Tempel API Key dari console.groq.com dulu.' };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const started = Date.now();
    const res = await fetch(`${GROQ_BASE}/models`, {
      headers: { Authorization: `Bearer ${clean}` },
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = await readError(res);
      return {
        ok: false,
        message:
          res.status === 401
            ? 'Groq menolak key ini. Cek lagi, mungkin ada huruf yang kepotong.'
            : detail || `Groq error (HTTP ${res.status}).`,
      };
    }
    const json = (await res.json()) as { data?: Array<{ id?: string }> };
    const ids = (json.data ?? []).map((m) => String(m.id ?? ''));
    const usable = GROQ_MODELS.filter((m) => ids.includes(m));
    return {
      ok: true,
      models: usable,
      message: `Key Groq valid (${Date.now() - started} ms).`,
    };
  } catch {
    return {
      ok: false,
      message: controller.signal.aborted
        ? 'Groq tidak merespons dalam 10 detik. Cek koneksi internet.'
        : 'Gagal menghubungi Groq. Cek koneksi internet.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export type GroqOutcome =
  | { ok: true; text: string; model: string }
  | { ok: false; retryable: boolean; error: string };

/**
 * One JSON answer from Groq. Tries the models in order; a full quota (429), a server
 * error or a timeout moves to the next. A rejected key or bad request does not.
 */
export async function askGroqJson(params: {
  apiKey: string;
  system: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  signal?: AbortSignal;
}): Promise<GroqOutcome> {
  let last: GroqOutcome = { ok: false, retryable: true, error: 'Tidak bisa terhubung ke Groq.' };
  for (const model of GROQ_MODELS) {
    if (params.signal?.aborted) return { ok: false, retryable: false, error: 'Dibatalkan.' };
    const attempt = new AbortController();
    const onAbort = () => attempt.abort();
    params.signal?.addEventListener('abort', onAbort);
    const timer = setTimeout(() => attempt.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${GROQ_BASE}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${params.apiKey}`, 'Content-Type': 'application/json' },
        signal: attempt.signal,
        body: JSON.stringify({
          model,
          messages: [{ role: 'system', content: params.system }, ...params.messages],
          response_format: { type: 'json_object' },
          // A short think keeps it quick; the math lives in the summary it is given
          reasoning_effort: 'low',
          temperature: 0.8,
          max_completion_tokens: 4096,
        }),
      });
      if (!res.ok) {
        const detail = await readError(res);
        if (res.status === 401 || res.status === 403) {
          return { ok: false, retryable: false, error: 'Key Groq ditolak. Atur ulang key di Réka.' };
        }
        last = {
          ok: false,
          retryable: [400, 404, 413, 429].includes(res.status) || res.status >= 500,
          error:
            res.status === 429 || res.status === 413
              ? 'Kuota gratis Groq lagi penuh.'
              : detail || `Groq error (HTTP ${res.status}).`,
        };
        if (last.retryable) continue;
        return last;
      }
      const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const text = json.choices?.[0]?.message?.content ?? '';
      if (!text.trim()) {
        last = { ok: false, retryable: true, error: 'Jawaban Groq kosong.' };
        continue;
      }
      return { ok: true, text, model };
    } catch {
      if (params.signal?.aborted) return { ok: false, retryable: false, error: 'Dibatalkan.' };
      last = {
        ok: false,
        retryable: true,
        error: attempt.signal.aborted ? 'Groq tidak merespons.' : 'Gagal menghubungi Groq.',
      };
    } finally {
      clearTimeout(timer);
      params.signal?.removeEventListener('abort', onAbort);
    }
  }
  return last;
}
