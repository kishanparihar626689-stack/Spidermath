let sharedOutputCtx: AudioContext | null = null;
let nextStartTime = 0;
let activeSources: AudioBufferSourceNode[] = [];

// Persistent mic state: requested once on app open, reused forever without re-prompting
let persistentMicStream: MediaStream | null = null;
let persistentInputCtx: AudioContext | null = null;
let persistentProcessor: ScriptProcessorNode | null = null;
let micPermissionAttempted = false;
let activePcmListener: ((base64: string) => void) | null = null;

export function unlockOutputAudio(): AudioContext {
  if (!sharedOutputCtx || sharedOutputCtx.state === 'closed') {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedOutputCtx = new AudioCtx({ sampleRate: 24000 });
  }
  if (sharedOutputCtx.state === 'suspended') {
    void sharedOutputCtx.resume();
  }
  return sharedOutputCtx;
}

export function clearOutputAudioQueue(): void {
  for (const src of activeSources) {
    try {
      src.stop();
    } catch {
      // ignore already stopped
    }
  }
  activeSources = [];
  if (sharedOutputCtx) {
    nextStartTime = sharedOutputCtx.currentTime;
  } else {
    nextStartTime = 0;
  }
}

export function getOutputAudioLeadMs(): number {
  if (!sharedOutputCtx || activeSources.length === 0) return 0;
  return Math.max(0, Math.round((nextStartTime - sharedOutputCtx.currentTime) * 1000));
}

export function playPcm24kChunk(
  base64Pcm: string,
  onPlaybackActivity?: (playing: boolean) => void,
  playbackRate = 1
): void {
  const ctx = unlockOutputAudio();
  const binary = atob(base64Pcm);
  const byteLen = binary.length;
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  const int16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }

  const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
  audioBuffer.getChannelData(0).set(float32);

  const safeRate = Math.max(0.75, Math.min(1.5, playbackRate || 1));
  const source = ctx.createBufferSource();
  source.buffer = audioBuffer;
  source.playbackRate.value = safeRate;
  source.connect(ctx.destination);

  const startAt = Math.max(ctx.currentTime + 0.06, nextStartTime);
  source.start(startAt);
  nextStartTime = startAt + audioBuffer.duration / safeRate;
  activeSources.push(source);
  onPlaybackActivity?.(true);

  source.onended = () => {
    activeSources = activeSources.filter((s) => s !== source);
    if (activeSources.length === 0) {
      onPlaybackActivity?.(false);
    }
  };
}

function float32ToBase64Pcm16(float32: Float32Array): string {
  const int16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  const bytes = new Uint8Array(int16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Requests microphone access once and keeps the stream & audio processor alive
 * so the browser never prompts repeatedly and hands-free speaking works without clicks.
 */
export async function initPersistentMic(forceRetry = false): Promise<boolean> {
  if (persistentMicStream && persistentMicStream.active) {
    if (persistentInputCtx?.state === 'suspended') {
      await persistentInputCtx.resume();
    }
    return true;
  }

  if (micPermissionAttempted && !forceRetry) {
    return false;
  }
  micPermissionAttempted = true;

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    return false;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    persistentMicStream = stream;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const inputCtx = new AudioCtx({ sampleRate: 16000 });
    if (inputCtx.state === 'suspended') {
      await inputCtx.resume();
    }
    persistentInputCtx = inputCtx;

    const source = inputCtx.createMediaStreamSource(stream);
    const processor = inputCtx.createScriptProcessor(4096, 1, 1);
    persistentProcessor = processor;
    let voiceGateOpenUntil = 0;
    let consecutiveLoudFrames = 0;

    processor.onaudioprocess = (event) => {
      if (!activePcmListener) return;
      const channelData = event.inputBuffer.getChannelData(0);
      let sumSq = 0;
      for (let i = 0; i < channelData.length; i++) {
        const s = channelData[i];
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / channelData.length);
      const isModelSpeaking = activeSources.length > 0;
      const threshold = isModelSpeaking ? 0.036 : 0.005;
      const now = performance.now();

      if (rms >= threshold) {
        consecutiveLoudFrames += 1;
        if (!isModelSpeaking || consecutiveLoudFrames >= 2) {
          voiceGateOpenUntil = now + 520;
        }
      } else {
        consecutiveLoudFrames = 0;
      }

      if (now <= voiceGateOpenUntil) {
        activePcmListener(float32ToBase64Pcm16(channelData));
      }
    };

    source.connect(processor);
    processor.connect(inputCtx.destination);
    return true;
  } catch {
    return false;
  }
}

export async function attachLiveMicListener(
  onPcmBase64: (base64: string) => void
): Promise<boolean> {
  const ready = await initPersistentMic(false);
  if (!ready) return false;
  if (persistentInputCtx?.state === 'suspended') {
    await persistentInputCtx.resume();
  }
  activePcmListener = onPcmBase64;
  return true;
}

export function detachLiveMicListener(): void {
  activePcmListener = null;
}

export function hasActiveMicStream(): boolean {
  return Boolean(persistentMicStream && persistentMicStream.active && persistentProcessor);
}
