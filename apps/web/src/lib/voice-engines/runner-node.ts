import { playAudioBlob } from "./audio-capture";
import type { VoiceEngine } from "./types";

export function createRunnerNodeEngine(): VoiceEngine {
  let controller: AbortController | null = null;

  return {
    id: "runner-node",
    mode: "clip",
    async warmup(onProgress) {
      onProgress?.(20, "Checking local runner voice…");
      const reply = await fetch("/runner/voice/status");
      if (!reply.ok) {
        throw new Error("Start the app with visualizer start to use Runner voice.");
      }
      onProgress?.(100, "Runner voice ready.");
    },
    async transcribeClip(clip, signal) {
      const reply = await fetch("/runner/voice/transcribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          samples: Array.from(clip.samples),
          sampleRate: clip.sampleRate,
        }),
        signal,
      });
      const body = (await reply.json().catch(() => ({}))) as { text?: string; error?: string };
      if (!reply.ok) throw new Error(body.error ?? "Runner transcription failed.");
      return (body.text ?? "").trim();
    },
    async speak(text, { rate, signal }) {
      controller?.abort();
      controller = new AbortController();
      const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
      const reply = await fetch("/runner/voice/speak", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, rate }),
        signal: combined,
      });
      if (!reply.ok) {
        const body = (await reply.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? "Runner speech synthesis failed.");
      }
      const blob = await reply.blob();
      await playAudioBlob(blob, 1, combined);
    },
    stop() {
      controller?.abort();
      controller = null;
    },
  };
}
