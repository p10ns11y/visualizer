import type { AudioClip } from "./types";

export function encodeWavBlob(samples: Float32Array, sampleRate: number): Blob {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, numSamples * 2, true);
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}

export function downsampleTo16k(input: Float32Array, sourceRate: number): Float32Array {
  const targetRate = 16_000;
  if (sourceRate === targetRate) return input;
  const ratio = sourceRate / targetRate;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j] ?? 0;
      count++;
    }
    out[i] = count > 0 ? sum / count : 0;
  }
  return out;
}

export type MicCaptureHandle = {
  stop: () => AudioClip;
  cancel: () => void;
  setEnabled: (enabled: boolean) => void;
};

function stopTracks(stream: MediaStream): void {
  for (const track of stream.getTracks()) {
    track.enabled = false;
    track.stop();
  }
}

function abortError(): DOMException {
  return new DOMException("The microphone request was cancelled.", "AbortError");
}

export async function startMicCapture(
  onLevels?: (bars: [number, number, number]) => void,
  signal?: AbortSignal,
): Promise<MicCaptureHandle> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("Microphone capture is not available in this browser.");
  }
  if (signal?.aborted) throw abortError();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  if (signal?.aborted) {
    stopTracks(stream);
    throw abortError();
  }
  let ctx: AudioContext;
  try {
    ctx = new AudioContext();
  } catch (err) {
    stopTracks(stream);
    throw err;
  }
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 64;
  source.connect(analyser);

  const chunks: Float32Array[] = [];
  // ScriptProcessorNode works reliably across browsers without needing an external AudioWorklet file.
  const processor = ctx.createScriptProcessor(4096, 1, 1);
  processor.onaudioprocess = (event) => {
    const data = event.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(data));
  };
  source.connect(processor);
  processor.connect(ctx.destination);

  const freq = new Uint8Array(analyser.frequencyBinCount);
  let rafId = 0;
  let active = true;
  const tick = () => {
    if (!active) return;
    analyser.getByteFrequencyData(freq);
    const low = (freq[2] ?? 0) / 255;
    const mid = (freq[6] ?? 0) / 255;
    const high = (freq[12] ?? 0) / 255;
    onLevels?.([low, mid, high]);
    rafId = window.requestAnimationFrame(tick);
  };
  if (onLevels) rafId = window.requestAnimationFrame(tick);

  const cleanup = () => {
    if (!active) return;
    active = false;
    if (rafId) window.cancelAnimationFrame(rafId);
    processor.disconnect();
    source.disconnect();
    stopTracks(stream);
    void ctx.close();
  };

  const onAbort = () => {
    cleanup();
    chunks.length = 0;
  };
  signal?.addEventListener("abort", onAbort, { once: true });

  return {
    stop() {
      signal?.removeEventListener("abort", onAbort);
      const sampleRate = ctx.sampleRate || 48_000;
      cleanup();
      const total = chunks.reduce((acc, c) => acc + c.length, 0);
      const merged = new Float32Array(total);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.length;
      }
      const samples = downsampleTo16k(merged, sampleRate);
      return { samples, sampleRate: 16_000, wav: encodeWavBlob(samples, 16_000) };
    },
    cancel() {
      signal?.removeEventListener("abort", onAbort);
      cleanup();
      chunks.length = 0;
    },
    setEnabled(enabled: boolean) {
      if (!active) return;
      for (const track of stream.getTracks()) track.enabled = enabled;
    },
  };
}

export async function playAudioBlob(blob: Blob, rate = 1, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return;
  const url = URL.createObjectURL(blob);
  const audio = new Audio(url);
  audio.playbackRate = rate;
  return new Promise<void>((resolve, reject) => {
    const finish = () => {
      URL.revokeObjectURL(url);
      signal?.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      audio.pause();
      finish();
      resolve();
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    audio.onended = () => {
      finish();
      resolve();
    };
    audio.onerror = () => {
      finish();
      reject(new Error("Could not play synthesized audio."));
    };
    void audio.play().catch((err) => {
      finish();
      reject(err instanceof Error ? err : new Error("Audio playback was blocked."));
    });
  });
}
