import { playAudioBlob } from "./audio-capture";
import type { VoiceEngine, VoiceSettings } from "./types";

function cleanBase(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

export function createLocalServerEngine(
  getSettings: () => Pick<VoiceSettings, "serverUrl" | "serverSttModel" | "serverTtsModel" | "serverVoice">,
): VoiceEngine {
  let controller: AbortController | null = null;

  return {
    id: "local-server",
    mode: "clip",
    async transcribeClip(clip, signal) {
      const { serverUrl, serverSttModel } = getSettings();
      const base = cleanBase(serverUrl);
      if (!base) throw new Error("Set a local server URL (e.g. http://localhost:8000/v1).");
      const form = new FormData();
      form.append("file", clip.wav, "clip.wav");
      form.append("model", serverSttModel);
      const reply = await fetch(`${base}/audio/transcriptions`, {
        method: "POST",
        body: form,
        signal,
      });
      if (!reply.ok) {
        const msg = await reply.text().catch(() => "");
        throw new Error(msg || `Local voice server returned ${reply.status}.`);
      }
      const data = (await reply.json()) as { text?: string };
      return (data.text ?? "").trim();
    },
    async speak(text, { rate, signal }) {
      const { serverUrl, serverTtsModel, serverVoice } = getSettings();
      const base = cleanBase(serverUrl);
      if (!base) return;
      controller?.abort();
      controller = new AbortController();
      const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
      const reply = await fetch(`${base}/audio/speech`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: serverTtsModel,
          input: text,
          voice: serverVoice,
          speed: rate,
          response_format: "wav",
        }),
        signal: combined,
      });
      if (!reply.ok) {
        throw new Error(`Local TTS server returned ${reply.status}.`);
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
