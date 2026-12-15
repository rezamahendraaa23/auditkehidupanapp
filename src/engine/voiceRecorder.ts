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

export async function startVoiceRecording(onAutoStop?: () => void): Promise<VoiceRecording> {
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
  const release = () => stream.getTracks().forEach((t) => t.stop());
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
