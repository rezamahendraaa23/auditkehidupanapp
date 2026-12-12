import type { Holiday } from '../types/finance';

export const API_INDONESIA_HOLIDAY_ENDPOINT =
  'https://use.apiindonesia.id/api/v1/libur';

export interface ApiIndonesiaHolidayItem {
  id?: string;
  date?: string;
  name?: string;
  type?: string;
  is_joint_leave?: number | boolean;
  source?: string;
}

export interface HolidaySyncResult {
  ok: boolean;
  holidays: Holiday[];
  message: string;
  via?: 'direct' | 'apps-script';
}

export function mapApiIndonesiaHolidays(
  rawList: ApiIndonesiaHolidayItem[],
  includeJointLeave = true
): Holiday[] {
  const mapped: Holiday[] = [];
  const seen = new Set<string>();

  for (const item of rawList) {
    if (!item || typeof item.date !== 'string' || !item.name) continue;
    const iso = item.date.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || seen.has(iso)) continue;

    const isJoint = item.is_joint_leave === 1 || item.is_joint_leave === true;
    if (isJoint && !includeJointLeave) continue;

    const cleanName = item.name.trim();
    const label =
      isJoint && !cleanName.toLowerCase().includes('cuti bersama')
        ? `${cleanName} (Cuti Bersama)`
        : cleanName;

    seen.add(iso);
    mapped.push({
      date: iso,
      name: label,
      isCustom: false,
      deletedAt: null,
    });
  }

  return mapped.sort((a, b) => a.date.localeCompare(b.date));
}

// Fetches SKB 3 Menteri Indonesian holidays from apiindonesia.id using the user's own local API key.
// Never hardcodes or ships an API key inside source code or public git.
export function fetchIndonesiaHolidaysFromApi(
  year: number,
  apiKey: string,
  includeJointLeave = true
): Promise<HolidaySyncResult> {
  return fetchIndonesiaHolidaysFromApiInternal(year, apiKey, includeJointLeave);
}

async function fetchIndonesiaHolidaysFromApiInternal(
  year: number,
  apiKey: string,
  includeJointLeave = true
): Promise<HolidaySyncResult> {
  const cleanKey = String(apiKey || '').replace(/\s+/g, '');
  if (!cleanKey) {
    return {
      ok: false,
      holidays: [],
      message: 'Masukkan API Key apiindonesia.id terlebih dahulu.',
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      holidays: [],
      message: 'Perangkat sedang offline. Sambungkan internet untuk memperbarui hari libur.',
    };
  }

  try {
    const url = `${API_INDONESIA_HOLIDAY_ENDPOINT}?tahun=${encodeURIComponent(String(year))}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'x-api-key': cleanKey,
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      let detail = '';
      try {
        const errBody = (await res.json()) as { message?: string; error?: string };
        detail = String(errBody?.message || errBody?.error || '').trim();
      } catch {
        // Ignore non-JSON error body
      }
      return {
        ok: false,
        holidays: [],
        message:
          res.status === 401 || res.status === 403
            ? detail
              ? `API Key apiindonesia.id ditolak (HTTP ${res.status}): ${detail}`
              : 'API Key apiindonesia.id ditolak. Periksa kembali nilai x-api-key.'
            : detail
              ? `Gagal mengambil data libur (HTTP ${res.status}): ${detail}`
              : `Gagal mengambil data libur (HTTP ${res.status}).`,
      };
    }

    const body = (await res.json()) as {
      data?: ApiIndonesiaHolidayItem[];
    };
    const rawList = Array.isArray(body?.data) ? body.data : [];
    const mapped = mapApiIndonesiaHolidays(rawList, includeJointLeave);

    if (mapped.length === 0) {
      return {
        ok: false,
        holidays: [],
        message: `Belum ada data hari libur dari apiindonesia.id untuk tahun ${year}.`,
      };
    }

    return {
      ok: true,
      holidays: mapped,
      via: 'direct',
      message: `${mapped.length} tanggal libur tahun ${year} berhasil diperbarui dari apiindonesia.id.`,
    };
  } catch (err) {
    return {
      ok: false,
      holidays: [],
      message:
        err instanceof Error
          ? `Gagal terhubung langsung ke apiindonesia.id (${err.message}).`
          : 'Gagal terhubung ke apiindonesia.id.',
    };
  }
}

// Optional CORS-free server-side relay through the user's own Google Apps Script Web App.
export async function fetchIndonesiaHolidaysViaAppsScript(
  endpointUrl: string,
  syncKey: string,
  year: number,
  includeJointLeave = true,
  optionalApiKey?: string
): Promise<HolidaySyncResult> {
  const cleanUrl = endpointUrl.trim();
  const cleanSyncKey = syncKey.trim();
  if (!cleanUrl || !cleanSyncKey) {
    return {
      ok: false,
      holidays: [],
      message: 'URL Apps Script dan Kunci Sinkronisasi belum diatur.',
    };
  }

  try {
    const res = await fetch(cleanUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'syncHolidays',
        syncKey: cleanSyncKey,
        year,
        includeJointLeave,
        ...(optionalApiKey?.trim() ? { apiKey: optionalApiKey.trim() } : {}),
      }),
    });

    if (!res.ok) {
      return {
        ok: false,
        holidays: [],
        message: `Relay Apps Script gagal (HTTP ${res.status}).`,
      };
    }

    const data = (await res.json()) as {
      ok?: boolean;
      message?: string;
      holidays?: Holiday[];
    };
    if (!data.ok || !Array.isArray(data.holidays)) {
      return {
        ok: false,
        holidays: [],
        message: data.message || 'Gagal memperbarui hari libur lewat Apps Script.',
      };
    }

    return {
      ok: true,
      holidays: data.holidays,
      via: 'apps-script',
      message:
        data.message ||
        `${data.holidays.length} tanggal libur tahun ${year} diperbarui via Apps Script.`,
    };
  } catch (err) {
    return {
      ok: false,
      holidays: [],
      message:
        err instanceof Error
          ? `Gagal menghubungi Apps Script (${err.message}).`
          : 'Gagal menghubungi Apps Script.',
    };
  }
}

export async function syncIndonesiaHolidays(params: {
  year: number;
  apiKey: string;
  includeJointLeave: boolean;
  syncEndpointUrl?: string;
  syncKey?: string;
}): Promise<HolidaySyncResult> {
  const cleanApiKey = String(params.apiKey || '').replace(/\s+/g, '');
  const hasKey = Boolean(cleanApiKey);
  const hasAppsScript = Boolean(
    params.syncEndpointUrl?.trim() && params.syncKey?.trim()
  );

  if (!hasKey && !hasAppsScript) {
    return {
      ok: false,
      holidays: [],
      message:
        'Masukkan API Key apiindonesia.id di kolom di atas (atau pasang API_INDONESIA_KEY di Script Properties Apps Script).',
    };
  }

  if (hasKey) {
    const direct = await fetchIndonesiaHolidaysFromApi(
      params.year,
      cleanApiKey,
      params.includeJointLeave
    );
    if (direct.ok) return direct;
    // If direct call failed (for example CORS in desktop browser) and Apps Script is configured, fall back seamlessly.
    if (hasAppsScript && !direct.message.includes('ditolak')) {
      const viaGas = await fetchIndonesiaHolidaysViaAppsScript(
        params.syncEndpointUrl!,
        params.syncKey!,
        params.year,
        params.includeJointLeave,
        cleanApiKey
      );
      if (viaGas.ok) return viaGas;
    }
    return direct;
  }

  return fetchIndonesiaHolidaysViaAppsScript(
    params.syncEndpointUrl!,
    params.syncKey!,
    params.year,
    params.includeJointLeave
  );
}
