import React, { useCallback, useEffect, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { AppIcon } from '../icons/Icons';
import { setWakeEnabled, useWakeEnabled } from './rekaSettings';
import {
  getPaymentAccess,
  needsRestrictedSettingsHelp,
  openAppDetailsSettings,
  openPaymentAccessSettings,
  paymentNotificationsSupported,
  requestSuggestionNotifications,
} from '../../engine/paymentBridge';
import { liveSpeechAvailable } from '../../engine/speechListener';

/** Settings for the assistant: "Halo Réka", and reading payment notifications */
export const RekaSettingsCard: React.FC = () => {
  const wake = useWakeEnabled();
  const [wakeSupported, setWakeSupported] = useState(false);
  const [access, setAccess] = useState({ listenerEnabled: false, postEnabled: false });
  const [accessKnown, setAccessKnown] = useState(false);
  const supported = paymentNotificationsSupported();

  const refresh = useCallback(async () => {
    setAccess(await getPaymentAccess());
    setAccessKnown(true);
  }, []);

  useEffect(() => {
    void liveSpeechAvailable().then(setWakeSupported);
    if (!supported) return;
    void refresh();
    // Coming back from Android's settings screen: show the new state
    const sub = CapApp.addListener('resume', () => void refresh());
    return () => {
      sub.then((h) => h.remove()).catch(() => {});
    };
  }, [refresh, supported]);

  const row = 'flex items-center gap-3 py-3';
  const sub = { color: 'var(--text-muted)' } as const;

  return (
    <section
      aria-labelledby="reka-settings-title"
      className="rounded-[20px] border px-4 py-1"
      style={{ backgroundColor: 'var(--bg-surface)', borderColor: 'var(--border-subtle)' }}
    >
      <h2 id="reka-settings-title" className="pt-3 font-display text-sm font-bold">
        Réka
      </h2>

      <div className={row}>
        <div className="min-w-0 flex-1">
          <div className="text-[13.5px] font-semibold">Panggil dengan "Halo Réka"</div>
          <p className="text-[11.5px]" style={sub}>
            {wakeSupported
              ? 'Mikrofon mendengarkan selama aplikasi terbuka di layar utama. Berhenti sendiri saat aplikasi ditutup.'
              : 'Butuh pengenal suara Google di HP ini.'}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={wake}
          disabled={!wakeSupported}
          onClick={() => setWakeEnabled(!wake)}
          aria-label='Panggil dengan "Halo Réka"'
          className="relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-40"
          style={{ backgroundColor: wake ? 'var(--safe-fg)' : 'var(--bg-surface-3)' }}
        >
          <span
            className="absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform"
            style={{ left: 2, transform: wake ? 'translateX(20px)' : 'none' }}
          />
        </button>
      </div>

      <div className="border-t" style={{ borderColor: 'var(--border-subtle)' }} />

      <div className="py-3">
        <div className="text-[13.5px] font-semibold">Catat dari notifikasi pembayaran</div>
        <p className="text-[11.5px]" style={sub}>
          Bayar pakai QRIS, e-wallet, atau bank, lalu Réka menawarkan untuk mencatatnya. Dibaca di HP ini saja; notifikasi chat tidak dibaca.
        </p>
        {!supported ? (
          <p className="mt-2 text-[11.5px] font-semibold" style={sub}>
            Hanya tersedia di aplikasi Android.
          </p>
        ) : (
          <div className="mt-2.5 space-y-2">
            <button
              type="button"
              onClick={() => void openPaymentAccessSettings()}
              className="pressable flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl border px-3 text-left text-[12.5px] font-bold"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              <span className="flex items-center gap-2">
                <span style={{ color: access.listenerEnabled ? 'var(--safe-fg)' : 'var(--text-muted)' }}>
                  <AppIcon name={access.listenerEnabled ? 'check' : 'alert'} size={15} />
                </span>
                {access.listenerEnabled ? 'Akses notifikasi aktif' : 'Izinkan akses notifikasi'}
              </span>
              <span className="text-[11px] font-semibold" style={sub}>
                {access.listenerEnabled ? 'Ubah' : 'Buka pengaturan'}
              </span>
            </button>
            {accessKnown && !access.listenerEnabled && needsRestrictedSettingsHelp() && (
              <div className="rounded-xl px-3 py-2.5 text-[11.5px] leading-relaxed" style={{ backgroundColor: 'var(--bg-surface-2)' }}>
                <p className="font-bold" style={{ color: 'var(--text-primary)' }}>
                  Muncul "Aplikasi tidak diberi akses" atau "Setelan terbatas"?
                </p>
                <p className="mt-1" style={{ color: 'var(--text-secondary)' }}>
                  Android membatasi izin ini untuk aplikasi yang dipasang di luar Play Store. Buka info aplikasi RÉKA, ketuk ⋮ di kanan atas, pilih <strong>Izinkan setelan terbatas</strong>, lalu nyalakan lagi akses notifikasi.
                </p>
                <button
                  type="button"
                  onClick={() => void openAppDetailsSettings()}
                  className="pressable mt-2 min-h-[40px] rounded-lg px-3 text-[12px] font-bold"
                  style={{ backgroundColor: 'var(--fab-bg)', color: 'var(--fab-fg)' }}
                >
                  Buka info aplikasi RÉKA
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={async () => {
                await requestSuggestionNotifications();
                await refresh();
              }}
              disabled={access.postEnabled}
              className="pressable flex min-h-[42px] w-full items-center justify-between gap-2 rounded-xl border px-3 text-left text-[12.5px] font-bold disabled:opacity-100"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              <span className="flex items-center gap-2">
                <span style={{ color: access.postEnabled ? 'var(--safe-fg)' : 'var(--text-muted)' }}>
                  <AppIcon name={access.postEnabled ? 'check' : 'alert'} size={15} />
                </span>
                {access.postEnabled ? 'RÉKA boleh kirim notifikasi "Catat?"' : 'Izinkan RÉKA kirim notifikasi "Catat?"'}
              </span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
