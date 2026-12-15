/**
 * Which Gemini models to call. Google retires model names (gemini-2.0-flash went away,
 * then 2.5), so the app asks Google for the models this key can use and picks the
 * newest Flash ones, instead of hard-coding names that stop working. Cached for a while
 * so a message does not cost an extra request.
 */

const CACHE_KEY = 'ak_gemini_models_v1';
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const LIST_TIMEOUT_MS = 8000;

/** Used when the list cannot be read (offline, odd response); aliases Google keeps current */
export const FALLBACK_MODELS = ['gemini-flash-latest', 'gemini-flash-lite-latest'];

interface ListedModel {
  name?: string;
  supportedGenerationMethods?: string[];
}

interface RankedModel {
  id: string;
  version: number;
  lite: boolean;
  preview: boolean;
  alias: boolean;
}

/**
 * From Google's model list, the Flash models that can generate content, best first:
 * full Flash before Lite, stable before preview (previews get retired fast), newest
 * version; one Lite is always kept for its separate free quota. Image, audio, TTS,
 * live and embedding variants are left out.
 */
export function rankFlashModels(models: ListedModel[], limit = 3): string[] {
  const ranked: RankedModel[] = [];
  for (const m of models) {
    const id = String(m.name ?? '').replace(/^models\//, '');
    if (!m.supportedGenerationMethods?.includes('generateContent')) continue;
    if (!/flash/.test(id) || /image|audio|tts|live|embed|thinking|exp/.test(id)) continue;
    const v = id.match(/^gemini-(\d+(?:\.\d+)?)-flash/);
    const alias = /^gemini-flash(-lite)?-latest$/.test(id);
    if (!v && !alias) continue;
    ranked.push({
      id,
      version: v ? Number(v[1]) : 0,
      lite: /lite/.test(id),
      preview: /preview/.test(id),
      alias,
    });
  }
  ranked.sort(
    (a, b) =>
      Number(a.lite) - Number(b.lite) ||
      Number(a.preview) - Number(b.preview) ||
      b.version - a.version ||
      Number(a.alias) - Number(b.alias) ||
      a.id.length - b.id.length
  );
  // Best full models, but keep one Lite in the list: it has its own free quota
  const full = ranked.filter((r) => !r.lite).map((r) => r.id);
  const lite = ranked.filter((r) => r.lite).map((r) => r.id);
  const out = full.slice(0, lite.length ? limit - 1 : limit);
  for (const id of [...lite.slice(0, 1), ...full.slice(out.length), ...lite.slice(1)]) {
    if (out.length >= limit) break;
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** "gemini-3.8-flash" -> "Gemini 3.8 Flash" */
export function modelLabel(id: string): string {
  return id
    .replace(/^gemini-/, 'Gemini ')
    .replace(/-latest$/, ' terbaru')
    .replace(/-preview.*$/, ' (preview)')
    .replace(/-/g, ' ')
    .replace(/\b(flash|lite|pro)\b/g, (w) => w.charAt(0).toUpperCase() + w.slice(1));
}

function keyTag(key: string): string {
  return key.slice(-6);
}

function readCache(key: string): string[] | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as { tag: string; at: number; models: string[] };
    if (c.tag !== keyTag(key) || Date.now() - c.at > CACHE_TTL_MS || !c.models?.length) return null;
    return c.models;
  } catch {
    return null;
  }
}

function writeCache(key: string, models: string[]) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ tag: keyTag(key), at: Date.now(), models }));
  } catch {
    // Storage unavailable: just ask again next time
  }
}

/** Forget the cached list, e.g. after a listed model answered "not found" */
export function forgetGeminiModels() {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // Ignore
  }
}

export async function discoverGeminiModels(
  apiKey: string,
  options: { fresh?: boolean } = {}
): Promise<string[]> {
  if (!options.fresh) {
    const cached = readCache(apiKey);
    if (cached) return cached;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIST_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000&key=${encodeURIComponent(apiKey)}`,
      { method: 'GET', signal: controller.signal }
    );
    if (!res.ok) return FALLBACK_MODELS;
    const json = (await res.json()) as { models?: ListedModel[] };
    const ranked = rankFlashModels(json.models ?? []);
    if (!ranked.length) return FALLBACK_MODELS;
    writeCache(apiKey, ranked);
    return ranked;
  } catch {
    return FALLBACK_MODELS;
  } finally {
    clearTimeout(timer);
  }
}
