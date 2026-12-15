/**
 * Records a voice note with the microphone for "Tanya AI".
 * The Web Speech API is missing in the Android WebView, so the audio itself goes to
 * Gemini instead. It is re-encoded as 16 kHz mono WAV: Android records WebM/Opus,
 * which Gemini does not list as a supported audio format.
 */

const MAX_RECORD_MS = 30_000;
const TARGET_RATE = 16_000;

export interface VoiceClip {
  base64: string;
  mimeType: string;
  durationMs: number;
}

export interface VoiceRecording {
  /** Stops and returns the clip; null when nothing usable was recorded */
  stop: () => Promise<VoiceClip | null>;
  cancel: () => void;
}

export function supportsVoiceRecording(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof window !== 'undefined' &&
    typeof window.MediaRecorder !== 'undefined'
  );
}

export interface VoiceRecordingOptions {
  /** Called at the 30 s limit, or after a pause when `stopOnSilence` is on */
  onAutoStop?: () => void;
  /** Loudness 0..1 about 20 times a second, for a talking animation */
  onLevel?: (level: number) => void;
  /** Hands-free: stop by itself once the speaker pauses after talking */
  stopOnSilence?: boolean;
  /** Hands-free: nothing was said within a few seconds */
  onNoSpeech?: () => void;
}

const SILENCE_AFTER_SPEECH_MS = 1300;
const WAIT_FOR_SPEECH_MS = 7000;

export async function startVoiceRecording(options: VoiceRecordingOptions = {}): Promise<VoiceRecording> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
  });
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  const startedAt = performance.now();
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  let finished = false;
  const stopMeter = startLevelMeter(stream, options);
  const release = () => {
    stopMeter();
    stream.getTracks().forEach((t) => t.stop());
  };
  const onAutoStop = options.onAutoStop;
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => {
      release();
      resolve();
    };
  });
  recorder.start(250);

  const autoTimer = window.setTimeout(() => onAutoStop?.(), MAX_RECORD_MS);

  return {
    stop: async () => {
      if (finished) return null;
      finished = true;
      window.clearTimeout(autoTimer);
      if (recorder.state !== 'inactive') recorder.stop();
      await stopped;
      const durationMs = performance.now() - startedAt;
      if (durationMs < 500 || chunks.length === 0) return null;
      const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
      try {
        return { ...(await blobToWav(blob)), durationMs };
      } catch {
        // Could not decode here: send the recording as it is
        return {
          base64: await blobToBase64(blob),
          mimeType: (blob.type || 'audio/webm').split(';')[0],
          durationMs,
        };
      }
    },
    cancel: () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(autoTimer);
      if (recorder.state !== 'inactive') recorder.stop();
      else release();
    },
  };
}

/**
 * Measures loudness while recording. The noise floor is learned from the room, so
 * speech is "clearly louder than the background" rather than a fixed threshold.
 * Returns a stop function; does nothing where Web Audio is missing.
 */
function startLevelMeter(stream: MediaStream, options: VoiceRecordingOptions): () => void {
  const { onLevel, stopOnSilence, onAutoStop, onNoSpeech } = options;
  if (!onLevel && !stopOnSilence) return () => {};
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return () => {};

  let ctx: AudioContext;
  try {
    ctx = new AudioCtx();
  } catch {
    return () => {};
  }
  void ctx.resume().catch(() => {});
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const buf = new Float32Array(analyser.fftSize);

  const started = performance.now();
  let floor = 0.01;
  let spoke = false;
  let lastVoice = 0;
  let fired = false;

  const timer = window.setInterval(() => {
    analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    const now = performance.now();
    const voiced = rms > Math.max(0.018, floor * 2.6);
    // The floor follows quiet moments only, so talking never raises it
    if (!voiced) floor = floor * 0.95 + rms * 0.05;
    if (voiced) {
      spoke = true;
      lastVoice = now;
    }
    onLevel?.(Math.min(1, Math.max(0, (rms - floor) * 9)));

    if (!stopOnSilence || fired) return;
    if (spoke && now - lastVoice > SILENCE_AFTER_SPEECH_MS) {
      fired = true;
      onAutoStop?.();
    } else if (!spoke && now - started > WAIT_FOR_SPEECH_MS) {
      fired = true;
      onNoSpeech?.();
    }
  }, 50);

  return () => {
    window.clearInterval(timer);
    void ctx.close().catch(() => {});
  };
}

async function blobToWav(blob: Blob): Promise<{ base64: string; mimeType: string }> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) throw new Error('no AudioContext');
  const ctx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    void ctx.close();
  }

  const length = Math.max(1, Math.ceil(decoded.duration * TARGET_RATE));
  const offline = new OfflineAudioContext(1, length, TARGET_RATE);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start();
  const rendered = await offline.startRendering();
  const pcm = rendered.getChannelData(0);

  const buffer = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcm.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, TARGET_RATE, true);
  view.setUint32(28, TARGET_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return { base64: arrayBufferToBase64(buffer), mimeType: 'audio/wav' };
}

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

async function blobToBase64(blob: Blob): Promise<string> {
  return arrayBufferToBase64(await blob.arrayBuffer());
}
