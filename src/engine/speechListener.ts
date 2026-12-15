import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/**
 * Live speech-to-text through Android's own recognizer (native SpeechListener plugin).
 * Gives words while the user talks and a loudness level for the wave; the sentence
 * ends by itself after a short pause. Only on the Android app.
 */

interface SpeechListenerNative {
  available(): Promise<{ available: boolean }>;
  start(options: { language: string }): Promise<void>;
  stop(): Promise<void>;
  cancel(): Promise<void>;
  addListener(event: 'partial' | 'final', cb: (d: { text: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'level', cb: (d: { level: number }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'error', cb: (d: { code: number; reason: string }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'wake', cb: () => void): Promise<PluginListenerHandle>;
  addListener(event: 'wakeError', cb: (d: { reason: string }) => void): Promise<PluginListenerHandle>;
  startWake(options: { phrases: string[] }): Promise<void>;
  stopWake(): Promise<void>;
}

const SpeechListener = registerPlugin<SpeechListenerNative>('SpeechListener');

export type LiveSpeechError = 'no_speech' | 'permission' | 'network' | 'busy' | 'unavailable' | 'other';

export interface LiveSpeechHandlers {
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  /** 0..1 */
  onLevel: (level: number) => void;
  onError: (reason: LiveSpeechError) => void;
}

export interface LiveSpeechSession {
  /** Finish now; what was heard arrives through onFinal */
  stop: () => void;
  /** Throw away what was heard */
  cancel: () => void;
}

let availableCache: boolean | null = null;

export async function liveSpeechAvailable(): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') return false;
  if (availableCache !== null) return availableCache;
  try {
    availableCache = (await SpeechListener.available()).available;
  } catch {
    availableCache = false;
  }
  return availableCache;
}

/** Recognizer loudness (about -2..10 dB) to 0..1 */
export function speechLevelFromDb(db: number): number {
  return Math.min(1, Math.max(0, (db + 1) / 9));
}

export async function startLiveSpeech(handlers: LiveSpeechHandlers): Promise<LiveSpeechSession> {
  const handles: PluginListenerHandle[] = [];
  let done = false;
  const detach = () => {
    done = true;
    handles.splice(0).forEach((h) => void h.remove());
  };

  handles.push(
    await SpeechListener.addListener('partial', (d) => {
      if (!done) handlers.onPartial(d.text ?? '');
    }),
    await SpeechListener.addListener('level', (d) => {
      if (!done) handlers.onLevel(speechLevelFromDb(Number(d.level) || 0));
    }),
    await SpeechListener.addListener('final', (d) => {
      if (done) return;
      detach();
      handlers.onFinal((d.text ?? '').trim());
    }),
    await SpeechListener.addListener('error', (d) => {
      if (done) return;
      detach();
      const r = d.reason as LiveSpeechError;
      handlers.onError(['no_speech', 'permission', 'network', 'busy'].includes(r) ? r : 'other');
    })
  );

  try {
    await SpeechListener.start({ language: 'id-ID' });
  } catch (err) {
    detach();
    const code = (err as { code?: string })?.code;
    throw new Error(code === 'NotAllowedError' ? 'permission' : code === 'Unavailable' ? 'unavailable' : 'other');
  }

  return {
    stop: () => {
      if (!done) void SpeechListener.stop().catch(() => {});
    },
    cancel: () => {
      if (done) return;
      detach();
      void SpeechListener.cancel().catch(() => {});
    },
  };
}

/** Ways people say it; matched without accents or punctuation, as whole words */
export const WAKE_PHRASES = ['halo reka', 'hallo reka', 'halo rika', 'hai reka', 'hei reka', 'hey reka', 'oke reka', 'halo rekha'];

/**
 * "Halo Réka" while the app is open: the native side listens in short rounds and calls
 * onWake once when it hears the phrase (then stops; start again to keep listening).
 * Pauses by itself while the app is in the background.
 */
export async function startWakeWord(handlers: {
  onWake: () => void;
  onError: (reason: string) => void;
}): Promise<() => void> {
  if (!(await liveSpeechAvailable())) {
    handlers.onError('unavailable');
    return () => {};
  }
  const hs = await Promise.all([
    SpeechListener.addListener('wake', () => handlers.onWake()),
    SpeechListener.addListener('wakeError', (d) => handlers.onError(d.reason)),
  ]);
  try {
    await SpeechListener.startWake({ phrases: WAKE_PHRASES });
  } catch (err) {
    hs.forEach((h) => void h.remove());
    handlers.onError((err as { code?: string })?.code === 'NotAllowedError' ? 'permission' : 'other');
    return () => {};
  }
  return () => {
    hs.forEach((h) => void h.remove());
    void SpeechListener.stopWake().catch(() => {});
  };
}
