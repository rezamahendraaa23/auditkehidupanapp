import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface ApkDownloadProgress {
  percent: number; // 0..100 or -1 if unknown
  downloadedBytes: number;
  totalBytes: number;
}

interface ApkUpdaterNativePlugin {
  downloadAndInstall(options: {
    url: string;
    fileName?: string;
  }): Promise<{
    status: 'installing' | 'permission_required';
    message: string;
    path?: string;
  }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (progress: ApkDownloadProgress) => void
  ): Promise<PluginListenerHandle>;
}

const ApkUpdaterNative = registerPlugin<ApkUpdaterNativePlugin>('ApkUpdater');

export function supportsInAppApkInstall(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function downloadAndInstallApkUpdate(params: {
  url: string;
  version: string;
  onProgress?: (progress: ApkDownloadProgress) => void;
}): Promise<{ ok: boolean; status: string; message: string }> {
  const { url, version, onProgress } = params;

  if (!supportsInAppApkInstall()) {
    // Web / desktop preview fallback: open download URL directly
    window.open(url, '_blank', 'noopener,noreferrer');
    return {
      ok: true,
      status: 'browser_download',
      message: `Membuka unduhan AuditKehidupan-v${version}.apk di browser.`,
    };
  }

  let listener: PluginListenerHandle | null = null;
  try {
    if (onProgress) {
      listener = await ApkUpdaterNative.addListener('downloadProgress', onProgress);
    }
    const res = await ApkUpdaterNative.downloadAndInstall({
      url,
      fileName: `AuditKehidupan-v${version}.apk`,
    });
    return {
      ok: true,
      status: res.status,
      message: res.message,
    };
  } catch (err) {
    return {
      ok: false,
      status: 'error',
      message:
        err instanceof Error
          ? err.message
          : 'Gagal mengunduh pembaruan APK di dalam aplikasi.',
    };
  } finally {
    if (listener) {
      await listener.remove().catch(() => {});
    }
  }
}
