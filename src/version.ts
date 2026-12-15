export const APP_VERSION = '1.6.2';
export const GITHUB_REPO = 'rezamahendraaa23/auditkehidupanapp';
export const GITHUB_RELEASES_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
export const GITHUB_RELEASES_PAGE = `https://github.com/${GITHUB_REPO}/releases`;

export interface UpdateCheckResult {
  status: 'up-to-date' | 'update-available' | 'no-release' | 'offline' | 'error';
  currentVersion: string;
  latestVersion?: string;
  releaseName?: string;
  releaseNotes?: string;
  publishedAt?: string;
  downloadUrl?: string;
  apkSizeBytes?: number;
  releasePageUrl?: string;
  message: string;
}

export function normalizeSemver(tag: string): [number, number, number] {
  const clean = tag.trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((p) => Number.parseInt(p, 10) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function isNewerVersion(candidateTag: string, currentVersion: string): boolean {
  const [cMaj, cMin, cPat] = normalizeSemver(candidateTag);
  const [curMaj, curMin, curPat] = normalizeSemver(currentVersion);
  if (cMaj !== curMaj) return cMaj > curMaj;
  if (cMin !== curMin) return cMin > curMin;
  return cPat > curPat;
}

export async function checkForAppUpdate(): Promise<UpdateCheckResult> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      status: 'offline',
      currentVersion: APP_VERSION,
      message: 'Perangkat sedang offline. Sambungkan internet untuk memeriksa pembaruan.',
    };
  }

  try {
    const res = await fetch(GITHUB_RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
    });

    if (res.status === 404) {
      return {
        status: 'no-release',
        currentVersion: APP_VERSION,
        releasePageUrl: GITHUB_RELEASES_PAGE,
        message: 'Belum ada rilis APK yang dipublikasikan di GitHub Releases.',
      };
    }

    if (!res.ok) {
      return {
        status: 'error',
        currentVersion: APP_VERSION,
        message: `Gagal memeriksa GitHub Releases (HTTP ${res.status}).`,
      };
    }

    const data = (await res.json()) as {
      tag_name?: string;
      name?: string;
      body?: string;
      published_at?: string;
      html_url?: string;
      assets?: Array<{
        name?: string;
        size?: number;
        browser_download_url?: string;
      }>;
    };

    const latestTag = data.tag_name || '';
    const latestClean = latestTag.replace(/^v/i, '');
    const apkAsset = (data.assets || []).find((a) =>
      (a.name || '').toLowerCase().endsWith('.apk')
    );

    if (latestTag && isNewerVersion(latestTag, APP_VERSION)) {
      return {
        status: 'update-available',
        currentVersion: APP_VERSION,
        latestVersion: latestClean,
        releaseName: data.name || latestTag,
        releaseNotes: (data.body || '').trim(),
        publishedAt: data.published_at,
        downloadUrl: apkAsset?.browser_download_url || data.html_url || GITHUB_RELEASES_PAGE,
        apkSizeBytes: apkAsset?.size,
        releasePageUrl: data.html_url || GITHUB_RELEASES_PAGE,
        message: `Versi baru v${latestClean} tersedia untuk diunduh.`,
      };
    }

    return {
      status: 'up-to-date',
      currentVersion: APP_VERSION,
      latestVersion: latestClean || APP_VERSION,
      releasePageUrl: data.html_url || GITHUB_RELEASES_PAGE,
      message: `Aplikasi sudah di versi terbaru (v${APP_VERSION}).`,
    };
  } catch (err) {
    return {
      status: 'error',
      currentVersion: APP_VERSION,
      message:
        err instanceof Error
          ? `Gagal memeriksa pembaruan: ${err.message}`
          : 'Gagal terhubung ke GitHub.',
    };
  }
}
