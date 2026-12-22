/// <reference lib="webworker" />

type WorkerRequest =
  | { id: number; kind: "warmup" }
  | { id: number; kind: "transcribe"; samples: Float32Array }
  | { id: number; kind: "speak"; text: string; rate: number };

type WorkerResponse =
  | { id: number; kind: "progress"; progress: number; statusText: string }
  | { id: number; kind: "result"; text?: string; samples?: Float32Array; sampleRate?: number }
  | { id: number; kind: "error"; message: string };

const STT_MODEL = "onnx-community/moonshine-tiny-ONNX";
const TTS_MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";

type AsrFn = (audio: Float32Array) => Promise<{ text?: string } | { text?: string }[]>;
type KokoroInstance = {
  generate: (
    text: string,
    opts?: { voice?: string; speed?: number },
  ) => Promise<{ audio: Float32Array; sampling_rate: number }>;
};

let asrPromise: Promise<AsrFn> | undefined;
let ttsPromise: Promise<KokoroInstance> | undefined;

function emit(msg: WorkerResponse, transfer?: Transferable[]) {
  if (transfer?.length) self.postMessage(msg, transfer);
  else self.postMessage(msg);
}

async function getAsr(id: number): Promise<AsrFn> {
  if (!asrPromise) {
    asrPromise = (async () => {
      emit({ id, kind: "progress", progress: 10, statusText: "Loading Moonshine STT…" });
      const { pipeline } = await import("@huggingface/transformers");
      const fn = (await pipeline("automatic-speech-recognition", STT_MODEL, {
        dtype: "q8",
        device: "wasm",
        progress_callback: (info: { progress?: number; status?: string }) => {
          if (typeof info.progress === "number") {
            emit({
              id,
              kind: "progress",
              progress: Math.round(info.progress),
              statusText: `Loading Moonshine (${Math.round(info.progress)}%)…`,
            });
          }
        },
      })) as unknown as AsrFn;
      return fn;
    })().catch((err) => {
      asrPromise = undefined;
      throw err;
    });
  }
  return asrPromise;
}

async function getTts(id: number): Promise<KokoroInstance> {
  if (!ttsPromise) {
    ttsPromise = (async () => {
      emit({ id, kind: "progress", progress: 15, statusText: "Loading Kokoro-82M TTS…" });
      const { KokoroTTS } = await import("kokoro-js");
      const tts = (await KokoroTTS.from_pretrained(TTS_MODEL, {
        dtype: "q8",
        device: "wasm",
      })) as unknown as KokoroInstance;
      return tts;
    })().catch((err) => {
      ttsPromise = undefined;
      throw err;
    });
  }
  return ttsPromise;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    if (req.kind === "warmup") {
      await getAsr(req.id);
      emit({ id: req.id, kind: "progress", progress: 100, statusText: "Local AI ready." });
      emit({ id: req.id, kind: "result" });
      return;
    }
    if (req.kind === "transcribe") {
      const asr = await getAsr(req.id);
      const out = await asr(req.samples);
      const text = Array.isArray(out) ? out.map((x) => x.text ?? "").join(" ") : (out.text ?? "");
      emit({ id: req.id, kind: "result", text: text.trim() });
      return;
    }
    if (req.kind === "speak") {
      const tts = await getTts(req.id);
      const generated = await tts.generate(req.text, { voice: "af_heart", speed: req.rate });
      const samples = new Float32Array(generated.audio);
      emit({ id: req.id, kind: "result", samples, sampleRate: generated.sampling_rate || 24_000 }, [samples.buffer]);
    }
  } catch (error) {
    emit({ id: req.id, kind: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
