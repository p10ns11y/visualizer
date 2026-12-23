import type { RouteLayer, VoiceEngineId, VoiceRate } from "@/features/voice/voiceDockMachine";

export type { RouteLayer, VoiceEngineId, VoiceRate };

export type VoiceSettings = {
  engine: VoiceEngineId;
  rate: VoiceRate;
  ttsEnabled: boolean;
  routeLayer: RouteLayer;
  serverUrl: string;
  serverSttModel: string;
  serverTtsModel: string;
  serverVoice: string;
};

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  engine: "web-speech",
  rate: 1,
  ttsEnabled: true,
  routeLayer: "auto",
  serverUrl: "http://localhost:8000/v1",
  serverSttModel: "Systran/faster-whisper-small",
  serverTtsModel: "kokoro",
  serverVoice: "af_heart",
};

export type VoiceEngineMeta = {
  id: VoiceEngineId;
  label: string;
  shortLabel: string;
  detail: string;
  privacyNotice?: string;
  mode: "stream" | "clip";
};

export const WEB_SPEECH_PRIVACY_NOTICE = "Browser speech recognition may send audio to your browser vendor.";

export const VOICE_ENGINES: readonly [VoiceEngineMeta, ...VoiceEngineMeta[]] = [
  {
    id: "web-speech",
    label: "Browser",
    shortLabel: "Browser",
    detail: "Built-in Web Speech API. Instant, 0 MB download.",
    privacyNotice: WEB_SPEECH_PRIVACY_NOTICE,
    mode: "stream",
  },
  {
    id: "browser-local",
    label: "Local AI",
    shortLabel: "Local AI",
    detail: "In-browser Web Worker: Moonshine STT + Kokoro-82M TTS.",
    mode: "clip",
  },
  {
    id: "local-server",
    label: "Server",
    shortLabel: "Server",
    detail: "OpenAI-compatible local server (Speaches, kokoro-fastapi, whisper.cpp).",
    mode: "clip",
  },
  {
    id: "runner-node",
    label: "Runner",
    shortLabel: "Runner",
    detail: "In-process Node runtime inside packages/runner.",
    mode: "clip",
  },
];

export type AudioClip = {
  samples: Float32Array;
  sampleRate: number;
  wav: Blob;
};

export type VoiceProgressHandler = (progress: number, statusText: string) => void;

export type VoiceEngine = {
  readonly id: VoiceEngineId;
  readonly mode: "stream" | "clip";
  warmup?: (onProgress?: VoiceProgressHandler) => Promise<void>;
  transcribeClip?: (clip: AudioClip, signal?: AbortSignal) => Promise<string>;
  speak: (text: string, opts: { rate: number; signal?: AbortSignal }) => Promise<void>;
  stop: () => void;
};

export function summarizeForSpeech(markdown: string, maxChars = 260): string {
  const withoutCode = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#>*_~-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!withoutCode) return "";
  const sentences = withoutCode.match(/[^.!?]+[.!?]?/g) ?? [withoutCode];
  let out = "";
  for (const s of sentences) {
    const next = out ? `${out} ${s.trim()}` : s.trim();
    if (next.length > maxChars && out) break;
    out = next;
    if (out.length >= 140) break;
  }
  return out.length > maxChars ? `${out.slice(0, maxChars - 1).trim()}…` : out;
}

const STORAGE_KEY = "visualizer.voice.v1";

export function loadVoiceSettings(): VoiceSettings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_VOICE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<VoiceSettings>;
    return {
      ...DEFAULT_VOICE_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_VOICE_SETTINGS;
  }
}

export function saveVoiceSettings(settings: VoiceSettings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}
