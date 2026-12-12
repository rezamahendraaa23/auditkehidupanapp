export interface AppLogoSearchResult {
  id: string;
  name: string;
  seller: string;
  iconUrl: string;
}

// Queries Apple's official public iTunes Search API via JSONP (100% free, zero API key, zero CORS).
// Returns real official App Store icons (PLN Mobile, Mobile JKN/BPJS, myXL, Netflix, Canva, Spotify, etc.).
export function searchOfficialAppLogos(
  query: string,
  country = 'id',
  limit = 8
): Promise<AppLogoSearchResult[]> {
  const clean = query.trim();
  if (!clean) return Promise.resolve([]);
  if (typeof document === 'undefined') return Promise.resolve([]);

  return new Promise((resolve, reject) => {
    const cbName = `__akItunesCb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const win = window as unknown as Record<string, unknown>;
    const script = document.createElement('script');

    const cleanup = () => {
      delete win[cbName];
      if (script.parentNode) script.parentNode.removeChild(script);
    };

    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('Waktu pencarian logo habis. Periksa koneksi internet.'));
    }, 9000);

    win[cbName] = (payload: {
      results?: Array<{
        trackId?: number;
        trackName?: string;
        artistName?: string;
        artworkUrl100?: string;
        artworkUrl60?: string;
      }>;
    }) => {
      window.clearTimeout(timer);
      cleanup();
      const raw = Array.isArray(payload?.results) ? payload.results : [];
      const mapped: AppLogoSearchResult[] = raw
        .filter((r) => r && (r.artworkUrl100 || r.artworkUrl60) && r.trackName)
        .map((r) => ({
          id: String(r.trackId ?? Math.random()),
          name: String(r.trackName || '').trim(),
          seller: String(r.artistName || '').trim(),
          iconUrl: String(r.artworkUrl100 || r.artworkUrl60 || ''),
        }));
      resolve(mapped);
    };

    script.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      reject(new Error('Gagal terhubung ke pencarian logo App Store.'));
    };

    script.src = `https://itunes.apple.com/search?term=${encodeURIComponent(clean)}&country=${encodeURIComponent(country)}&entity=software&limit=${limit}&callback=${cbName}`;
    document.head.appendChild(script);
  });
}
