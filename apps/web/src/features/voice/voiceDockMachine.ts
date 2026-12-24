import { setup, types } from "xstate";

export type VoiceEngineId = "web-speech" | "browser-local" | "local-server" | "runner-node";
export type VoiceRate = 0.9 | 1 | 1.25 | 1.5;
export type RouteLayer = "auto" | "deterministic" | "decision" | "llm";

export const VOICE_RATES: readonly VoiceRate[] = [0.9, 1, 1.25, 1.5];

export type VoiceDockContext = {
  expanded: boolean;
  muted: boolean;
  ttsEnabled: boolean;
  rate: VoiceRate;
  engine: VoiceEngineId;
  routeLayer: RouteLayer;
  transcript: string;
  interim: string;
  statusText: string;
  progress: number | null;
  errorMessage: string;
  consentAcked: boolean;
};

export const voiceDockMachine = setup({
  schemas: {
    context: types<VoiceDockContext>(),
    events: {
      OPEN: types<{ engine?: VoiceEngineId; needsLoad?: boolean }>(),
      ACK_CONSENT: types<Record<string, never>>(),
      CLOSE: types<Record<string, never>>(),
      TOGGLE_EXPAND: types<Record<string, never>>(),
      TOGGLE_MUTE: types<Record<string, never>>(),
      TOGGLE_TTS: types<Record<string, never>>(),
      SET_RATE: types<{ rate: VoiceRate }>(),
      SET_ENGINE: types<{ engine: VoiceEngineId; needsLoad?: boolean }>(),
      SET_ROUTE_LAYER: types<{ routeLayer: RouteLayer }>(),
      LOAD_PROGRESS: types<{ progress: number; statusText: string }>(),
      LOAD_READY: types<Record<string, never>>(),
      INTERIM: types<{ text: string }>(),
      TRANSCRIBE_START: types<Record<string, never>>(),
      TRANSCRIPT_READY: types<{ text: string }>(),
      CLEAR_TRANSCRIPT: types<Record<string, never>>(),
      SPEAK_START: types<{ statusText?: string }>(),
      SPEAK_END: types<Record<string, never>>(),
      FAIL: types<{ message: string }>(),
      RETRY: types<Record<string, never>>(),
    },
  },
}).createMachine({
  id: "voiceDock",
  initial: "closed",
  context: {
    expanded: false,
    muted: false,
    ttsEnabled: true,
    rate: 1,
    engine: "web-speech",
    routeLayer: "auto",
    transcript: "",
    interim: "",
    statusText: "",
    progress: null,
    errorMessage: "",
    consentAcked: false,
  },
  states: {
    closed: {
      on: {
        OPEN: ({ context, event }) => {
          const engine = event.engine ?? context.engine;
          const needsConsent = engine === "web-speech" && !context.consentAcked;
          return {
            target: needsConsent ? "awaitingConsent" : event.needsLoad ? "loading" : "listening",
            context: {
              engine,
              muted: false,
              errorMessage: "",
              interim: "",
              statusText: needsConsent
                ? "Allow browser speech recognition to start listening."
                : event.needsLoad
                  ? "Loading local voice models…"
                  : "Listening. Ask anything.",
              progress: !needsConsent && event.needsLoad ? 0 : null,
            },
          };
        },
        SET_ENGINE: ({ event }) => ({ context: { engine: event.engine } }),
        SET_RATE: ({ event }) => ({ context: { rate: event.rate } }),
        SET_ROUTE_LAYER: ({ event }) => ({ context: { routeLayer: event.routeLayer } }),
        TOGGLE_TTS: ({ context }) => ({ context: { ttsEnabled: !context.ttsEnabled } }),
      },
    },
    loading: {
      on: {
        LOAD_PROGRESS: ({ event }) => ({
          context: { progress: event.progress, statusText: event.statusText },
        }),
        LOAD_READY: {
          target: "listening",
          context: { progress: null, statusText: "Listening. Ask anything.", errorMessage: "" },
        },
        TOGGLE_EXPAND: ({ context }) => ({ context: { expanded: !context.expanded } }),
        TOGGLE_TTS: ({ context }) => ({ context: { ttsEnabled: !context.ttsEnabled } }),
        SET_RATE: ({ event }) => ({ context: { rate: event.rate } }),
        SET_ROUTE_LAYER: ({ event }) => ({ context: { routeLayer: event.routeLayer } }),
        SET_ENGINE: ({ context, event }) => {
          const needsConsent = event.engine === "web-speech" && !context.consentAcked;
          return {
            target: needsConsent ? "awaitingConsent" : event.needsLoad ? "loading" : "listening",
            context: {
              engine: event.engine,
              errorMessage: "",
              progress: !needsConsent && event.needsLoad ? 0 : null,
              statusText: needsConsent
                ? "Allow browser speech recognition to start listening."
                : event.needsLoad
                  ? "Loading local voice models…"
                  : "Listening. Ask anything.",
            },
          };
        },
        FAIL: ({ event }) => ({
          target: "error",
          context: { errorMessage: event.message, progress: null },
        }),
        CLEAR_TRANSCRIPT: { context: { transcript: "", interim: "" } },
        CLOSE: {
          target: "closed",
          context: {
            errorMessage: "",
            transcript: "",
            interim: "",
            progress: null,
            muted: false,
            consentAcked: false,
          },
        },
      },
    },
    awaitingConsent: {
      on: {
        ACK_CONSENT: {
          target: "listening",
          context: {
            consentAcked: true,
            muted: false,
            errorMessage: "",
            statusText: "Listening. Ask anything.",
          },
        },
        TOGGLE_EXPAND: ({ context }) => ({ context: { expanded: !context.expanded } }),
        TOGGLE_TTS: ({ context }) => ({ context: { ttsEnabled: !context.ttsEnabled } }),
        SET_RATE: ({ event }) => ({ context: { rate: event.rate } }),
        SET_ROUTE_LAYER: ({ event }) => ({ context: { routeLayer: event.routeLayer } }),
        SET_ENGINE: ({ context, event }) => {
          const needsConsent = event.engine === "web-speech" && !context.consentAcked;
          return {
            target: needsConsent ? "awaitingConsent" : event.needsLoad ? "loading" : "listening",
            context: {
              engine: event.engine,
              errorMessage: "",
              interim: "",
              progress: !needsConsent && event.needsLoad ? 0 : null,
              statusText: needsConsent
                ? "Allow browser speech recognition to start listening."
                : event.needsLoad
                  ? "Loading local voice models…"
                  : "Listening. Ask anything.",
            },
          };
        },
        FAIL: ({ event }) => ({
          target: "error",
          context: { errorMessage: event.message, progress: null },
        }),
        CLEAR_TRANSCRIPT: { context: { transcript: "", interim: "" } },
        CLOSE: {
          target: "closed",
          context: {
            errorMessage: "",
            transcript: "",
            interim: "",
            progress: null,
            muted: false,
            consentAcked: false,
          },
        },
      },
    },
    listening: {
      on: {
        TOGGLE_EXPAND: ({ context }) => ({ context: { expanded: !context.expanded } }),
        TOGGLE_MUTE: ({ context }) => ({
          context: {
            muted: !context.muted,
            interim: !context.muted ? "" : context.interim,
            statusText: !context.muted ? "Microphone muted." : "Listening. Ask anything.",
          },
        }),
        TOGGLE_TTS: ({ context }) => ({ context: { ttsEnabled: !context.ttsEnabled } }),
        SET_RATE: ({ event }) => ({ context: { rate: event.rate } }),
        SET_ROUTE_LAYER: ({ event }) => ({ context: { routeLayer: event.routeLayer } }),
        SET_ENGINE: ({ context, event }) => {
          const needsConsent = event.engine === "web-speech" && !context.consentAcked;
          return {
            target: needsConsent ? "awaitingConsent" : event.needsLoad ? "loading" : "listening",
            context: {
              engine: event.engine,
              errorMessage: "",
              interim: "",
              progress: !needsConsent && event.needsLoad ? 0 : null,
              statusText: needsConsent
                ? "Allow browser speech recognition to start listening."
                : event.needsLoad
                  ? "Loading local voice models…"
                  : "Listening. Ask anything.",
            },
          };
        },
        INTERIM: ({ event }) => ({ context: { interim: event.text } }),
        TRANSCRIBE_START: {
          target: "transcribing",
          context: { statusText: "Transcribing…", interim: "" },
        },
        TRANSCRIPT_READY: ({ context, event }) => ({
          context: {
            transcript: event.text.trim()
              ? context.transcript
                ? `${context.transcript} ${event.text.trim()}`
                : event.text.trim()
              : context.transcript,
            interim: "",
            statusText: "Listening. Ask anything.",
          },
        }),
        CLEAR_TRANSCRIPT: { context: { transcript: "", interim: "" } },
        SPEAK_START: ({ event }) => ({
          target: "speaking",
          context: { statusText: event.statusText ?? "Speaking reply…", interim: "" },
        }),
        FAIL: ({ event }) => ({
          target: "error",
          context: { errorMessage: event.message, interim: "" },
        }),
        CLOSE: {
          target: "closed",
          context: {
            errorMessage: "",
            transcript: "",
            interim: "",
            progress: null,
            muted: false,
            consentAcked: false,
          },
        },
      },
    },
    transcribing: {
      on: {
        TOGGLE_EXPAND: ({ context }) => ({ context: { expanded: !context.expanded } }),
        TOGGLE_TTS: ({ context }) => ({ context: { ttsEnabled: !context.ttsEnabled } }),
        SET_RATE: ({ event }) => ({ context: { rate: event.rate } }),
        SET_ROUTE_LAYER: ({ event }) => ({ context: { routeLayer: event.routeLayer } }),
        TRANSCRIPT_READY: ({ context, event }) => ({
          target: "listening",
          context: {
            transcript: event.text.trim()
              ? context.transcript
                ? `${context.transcript} ${event.text.trim()}`
                : event.text.trim()
              : context.transcript,
            interim: "",
            statusText: "Listening. Ask anything.",
          },
        }),
        FAIL: ({ event }) => ({
          target: "error",
          context: { errorMessage: event.message },
        }),
        CLEAR_TRANSCRIPT: { context: { transcript: "", interim: "" } },
        CLOSE: {
          target: "closed",
          context: {
            errorMessage: "",
            transcript: "",
            interim: "",
            progress: null,
            muted: false,
            consentAcked: false,
          },
        },
      },
    },
    speaking: {
      on: {
        TOGGLE_EXPAND: ({ context }) => ({ context: { expanded: !context.expanded } }),
        TOGGLE_TTS: ({ context }) => ({
          target: "listening",
          context: { ttsEnabled: !context.ttsEnabled, statusText: "Listening. Ask anything." },
        }),
        TOGGLE_MUTE: ({ context }) => ({
          target: "listening",
          context: {
            muted: !context.muted,
            statusText: !context.muted ? "Microphone muted." : "Listening. Ask anything.",
          },
        }),
        SET_RATE: ({ event }) => ({ context: { rate: event.rate } }),
        TRANSCRIPT_READY: ({ context, event }) => ({
          context: {
            transcript: event.text.trim()
              ? context.transcript
                ? `${context.transcript} ${event.text.trim()}`
                : event.text.trim()
              : context.transcript,
            interim: "",
          },
        }),
        CLEAR_TRANSCRIPT: { context: { transcript: "", interim: "" } },
        SPEAK_START: ({ event }) => ({
          target: "speaking",
          context: { statusText: event.statusText ?? "Speaking reply…" },
        }),
        SPEAK_END: {
          target: "listening",
          context: { statusText: "Listening. Ask anything." },
        },
        FAIL: ({ event }) => ({
          target: "error",
          context: { errorMessage: event.message },
        }),
        CLOSE: {
          target: "closed",
          context: {
            errorMessage: "",
            transcript: "",
            interim: "",
            progress: null,
            muted: false,
            consentAcked: false,
          },
        },
      },
    },
    error: {
      on: {
        TOGGLE_EXPAND: ({ context }) => ({ context: { expanded: !context.expanded } }),
        RETRY: ({ context }) => {
          const needsConsent = context.engine === "web-speech" && !context.consentAcked;
          return {
            target: needsConsent ? "awaitingConsent" : "listening",
            context: {
              errorMessage: "",
              statusText: needsConsent
                ? "Allow browser speech recognition to start listening."
                : "Listening. Ask anything.",
              muted: false,
            },
          };
        },
        SET_ENGINE: ({ context, event }) => {
          const needsConsent = event.engine === "web-speech" && !context.consentAcked;
          return {
            target: needsConsent ? "awaitingConsent" : event.needsLoad ? "loading" : "listening",
            context: {
              engine: event.engine,
              errorMessage: "",
              progress: !needsConsent && event.needsLoad ? 0 : null,
              statusText: needsConsent
                ? "Allow browser speech recognition to start listening."
                : event.needsLoad
                  ? "Loading local voice models…"
                  : "Listening. Ask anything.",
            },
          };
        },
        CLEAR_TRANSCRIPT: { context: { transcript: "", interim: "" } },
        CLOSE: {
          target: "closed",
          context: {
            errorMessage: "",
            transcript: "",
            interim: "",
            progress: null,
            muted: false,
            consentAcked: false,
          },
        },
      },
    },
  },
});
