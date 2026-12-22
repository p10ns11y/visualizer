import { z } from "zod";

export const TranscribeBody = z.object({
  samples: z
    .array(z.number())
    .min(1)
    .max(16_000 * 60),
  sampleRate: z.number().int().min(8_000).max(48_000).default(16_000),
  model: z.string().min(1).max(120).optional(),
});

export const SpeakBody = z.object({
  text: z.string().min(1).max(2_000),
  rate: z.number().min(0.5).max(2).default(1),
  voice: z.string().min(1).max(64).default("af_heart"),
});

export type RunnerVoiceBackend = {
  status: () => { available: boolean; sttModel: string; ttsModel: string; sttLoaded: boolean; ttsLoaded: boolean };
  transcribe: (samples: Float32Array, sampleRate: number, model?: string) => Promise<string>;
  speak: (text: string, opts: { rate: number; voice: string }) => Promise<{ wav: Uint8Array; sampleRate: number }>;
};

const DEFAULT_STT_MODEL = "onnx-community/moonshine-tiny-ONNX";
const DEFAULT_TTS_MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";

export function encodeWavPcm16(samples: Float32Array, sampleRate: number): Uint8Array {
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
  return new Uint8Array(buffer);
}

type AsrFn = (audio: Float32Array, opts?: Record<string, unknown>) => Promise<{ text?: string } | { text?: string }[]>;
type KokoroInstance = {
  generate: (
    text: string,
    opts?: { voice?: string; speed?: number },
  ) => Promise<{ audio: Float32Array; sampling_rate: number }>;
};

export function createRunnerVoiceBackend(): RunnerVoiceBackend {
  let asrPromise: Promise<AsrFn> | undefined;
  let ttsPromise: Promise<KokoroInstance> | undefined;
  let sttLoaded = false;
  let ttsLoaded = false;
  let activeSttModel = DEFAULT_STT_MODEL;

  async function loadAsr(model: string): Promise<AsrFn> {
    if (asrPromise && activeSttModel === model) return asrPromise;
    activeSttModel = model;
    asrPromise = (async () => {
      const mod = (await import("@huggingface/transformers")) as {
        pipeline: (task: string, modelId: string, opts?: Record<string, unknown>) => Promise<AsrFn>;
      };
      const fn = await mod.pipeline("automatic-speech-recognition", model, { dtype: "q8" });
      sttLoaded = true;
      return fn;
    })().catch((err) => {
      asrPromise = undefined;
      throw err;
    });
    return asrPromise;
  }

  async function loadTts(): Promise<KokoroInstance> {
    if (ttsPromise) return ttsPromise;
    ttsPromise = (async () => {
      const mod = (await import("kokoro-js")) as {
        KokoroTTS: { from_pretrained: (modelId: string, opts?: Record<string, unknown>) => Promise<KokoroInstance> };
      };
      const tts = await mod.KokoroTTS.from_pretrained(DEFAULT_TTS_MODEL, { dtype: "q8" });
      ttsLoaded = true;
      return tts;
    })().catch((err) => {
      ttsPromise = undefined;
      throw err;
    });
    return ttsPromise;
  }

  return {
    status() {
      return {
        available: true,
        sttModel: activeSttModel,
        ttsModel: DEFAULT_TTS_MODEL,
        sttLoaded,
        ttsLoaded,
      };
    },
    async transcribe(samples, _sampleRate, model = DEFAULT_STT_MODEL) {
      const asr = await loadAsr(model);
      const out = await asr(samples);
      const text = Array.isArray(out) ? out.map((x) => x.text ?? "").join(" ") : (out.text ?? "");
      return text.trim();
    },
    async speak(text, { rate, voice }) {
      const tts = await loadTts();
      const generated = await tts.generate(text, { voice, speed: rate });
      const sampleRate = generated.sampling_rate || 24_000;
      return { wav: encodeWavPcm16(generated.audio, sampleRate), sampleRate };
    },
  };
}
