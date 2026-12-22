import { encodeWavBlob, playAudioBlob } from "./audio-capture";
import type { VoiceEngine, VoiceProgressHandler } from "./types";

type Pending = {
  resolve: (value: { text?: string; samples?: Float32Array; sampleRate?: number }) => void;
  reject: (error: Error) => void;
  onProgress?: VoiceProgressHandler;
};

export function createBrowserLocalEngine(): VoiceEngine {
  let worker: Worker | null = null;
  let nextId = 1;
  let playbackAbort: AbortController | null = null;
  const pending = new Map<number, Pending>();

  function ensureWorker(): Worker {
    if (worker) return worker;
    if (typeof Worker === "undefined") {
      throw new Error("Web Workers are not available in this environment.");
    }
    worker = new Worker(new URL("./voice.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent) => {
      const msg = event.data as {
        id: number;
        kind: "progress" | "result" | "error";
        progress?: number;
        statusText?: string;
        text?: string;
        samples?: Float32Array;
        sampleRate?: number;
        message?: string;
      };
      const slot = pending.get(msg.id);
      if (!slot) return;
      if (msg.kind === "progress") {
        slot.onProgress?.(msg.progress ?? 0, msg.statusText ?? "Loading…");
        return;
      }
      pending.delete(msg.id);
      if (msg.kind === "error") slot.reject(new Error(msg.message ?? "Local AI worker error."));
      else slot.resolve({ text: msg.text, samples: msg.samples, sampleRate: msg.sampleRate });
    };
    worker.onerror = (event) => {
      for (const slot of pending.values()) {
        slot.reject(new Error(event.message || "Local AI worker crashed."));
      }
      pending.clear();
      worker?.terminate();
      worker = null;
    };
    return worker;
  }

  function call(
    payload: Record<string, unknown>,
    opts: { transfer?: Transferable[]; onProgress?: VoiceProgressHandler; signal?: AbortSignal } = {},
  ) {
    const w = ensureWorker();
    const id = nextId++;
    return new Promise<{ text?: string; samples?: Float32Array; sampleRate?: number }>((resolve, reject) => {
      const onAbort = () => {
        pending.delete(id);
        reject(new Error("Cancelled."));
      };
      opts.signal?.addEventListener("abort", onAbort, { once: true });
      pending.set(id, {
        resolve: (val) => {
          opts.signal?.removeEventListener("abort", onAbort);
          resolve(val);
        },
        reject: (err) => {
          opts.signal?.removeEventListener("abort", onAbort);
          reject(err);
        },
        onProgress: opts.onProgress,
      });
      if (opts.transfer?.length) w.postMessage({ id, ...payload }, opts.transfer);
      else w.postMessage({ id, ...payload });
    });
  }

  return {
    id: "browser-local",
    mode: "clip",
    async warmup(onProgress) {
      await call({ kind: "warmup" }, { onProgress });
    },
    async transcribeClip(clip, signal) {
      const samples = new Float32Array(clip.samples);
      const res = await call({ kind: "transcribe", samples }, { transfer: [samples.buffer], signal });
      return (res.text ?? "").trim();
    },
    async speak(text, { rate, signal }) {
      playbackAbort?.abort();
      playbackAbort = new AbortController();
      const combined = signal ? AbortSignal.any([signal, playbackAbort.signal]) : playbackAbort.signal;
      const res = await call({ kind: "speak", text, rate }, { signal: combined });
      if (!res.samples) return;
      const blob = encodeWavBlob(res.samples, res.sampleRate ?? 24_000);
      await playAudioBlob(blob, 1, combined);
    },
    stop() {
      playbackAbort?.abort();
      playbackAbort = null;
    },
  };
}
