import type { Surface } from "@p10ns11y/sdk";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  GaugeIcon,
  MicIcon,
  MicOffIcon,
  SendHorizontalIcon,
  Volume2Icon,
  VolumeXIcon,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMachineActor } from "@/lib/actor";
import { LAYER_OPTIONS, decisionSurfaceOf, evaluateDecision } from "@/lib/layer-router";
import { registerMicSession, stopAllMicSessions, stopOtherMicSessions } from "@/lib/mic-session";
import { speechCtor, type SpeechRec } from "@/lib/use-voice";
import { cn } from "@/lib/utils";
import {
  VOICE_ENGINES,
  WEB_SPEECH_PRIVACY_NOTICE,
  createBrowserLocalEngine,
  createLocalServerEngine,
  createRunnerNodeEngine,
  createWebSpeechEngine,
  isSpeechRecognitionSupported,
  loadVoiceSettings,
  saveVoiceSettings,
  startMicCapture,
  summarizeForSpeech,
  type MicCaptureHandle,
  type RouteLayer,
  type VoiceEngine,
  type VoiceEngineId,
  type VoiceRate,
  type VoiceSettings,
} from "@/lib/voice-engines";
import {
  Alert,
  AlertDescription,
  Badge,
  Button,
  Field,
  FieldLabel,
  Input,
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
  Segmented,
} from "@/ui";
import { SurfaceView, type SurfaceAction } from "@/features/runner/SurfaceView";
import { VOICE_RATES, voiceDockMachine } from "./voiceDockMachine";

const BAR_HEIGHTS = ["h-1.5", "h-2.5", "h-3.5", "h-4"] as const;

function levelClass(value: number, active: boolean): string {
  if (!active) return BAR_HEIGHTS[0];
  if (value > 0.65) return BAR_HEIGHTS[3];
  if (value > 0.35) return BAR_HEIGHTS[2];
  if (value > 0.12) return BAR_HEIGHTS[1];
  return BAR_HEIGHTS[0];
}

export type VoiceDockProps = {
  open: boolean;
  onClose: () => void;
  onInsert?: (text: string) => void;
  onSubmit: (text: string, layer: RouteLayer) => void | Promise<void>;
  spokenReply?: string;
  defaultLayer?: RouteLayer;
  autoSubmitOnFinal?: boolean;
  className?: string;
};

export function VoiceDock({
  open,
  onClose,
  onInsert,
  onSubmit,
  spokenReply,
  defaultLayer = "auto",
  autoSubmitOnFinal = false,
  className,
}: VoiceDockProps) {
  const [settings, setSettings] = useState<VoiceSettings>(() => ({
    ...loadVoiceSettings(),
    routeLayer: loadVoiceSettings().routeLayer ?? defaultLayer,
  }));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [levels, setLevels] = useState<[number, number, number]>([0.2, 0.4, 0.2]);
  const [decisionSurface, setDecisionSurface] = useState<Surface | undefined>();
  const actor = useMachineActor(voiceDockMachine);
  const [snap, setSnap] = useState(() => actor.current.getSnapshot());

  const recRef = useRef<SpeechRec | null>(null);
  const micRef = useRef<MicCaptureHandle | null>(null);
  const captureSeqRef = useRef(0);
  const captureAbortRef = useRef<AbortController | null>(null);
  const unregisterMicRef = useRef<(() => void) | null>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const onSubmitRef = useRef(onSubmit);
  onSubmitRef.current = onSubmit;
  const autoSubmitRef = useRef(autoSubmitOnFinal);
  autoSubmitRef.current = autoSubmitOnFinal;
  const lastSpokenRef = useRef<string>("");

  const engines = useMemo<Record<VoiceEngineId, VoiceEngine>>(
    () => ({
      "web-speech": createWebSpeechEngine(),
      "browser-local": createBrowserLocalEngine(),
      "local-server": createLocalServerEngine(() => settingsRef.current),
      "runner-node": createRunnerNodeEngine(),
    }),
    [],
  );

  useEffect(() => {
    const sub = actor.current.subscribe((next) => setSnap(next));
    return () => sub.unsubscribe();
  }, [actor]);

  useEffect(() => {
    saveVoiceSettings(settings);
  }, [settings]);

  const captureWanted = useCallback(() => {
    const snapshot = actor.current.getSnapshot();
    if (!openRef.current) return false;
    if (snapshot.context.muted) return false;
    if (snapshot.matches("closed") || snapshot.matches("awaitingConsent")) return false;
    if (snapshot.matches("loading") || snapshot.matches("transcribing") || snapshot.matches("error")) return false;
    if (snapshot.context.engine === "web-speech" && !snapshot.context.consentAcked) return false;
    return snapshot.matches("listening") || snapshot.matches("speaking");
  }, [actor]);

  const stopCapture = useCallback(() => {
    captureSeqRef.current += 1;
    captureAbortRef.current?.abort();
    captureAbortRef.current = null;
    const rec = recRef.current;
    recRef.current = null;
    if (rec) {
      rec.onend = null;
      rec.onresult = null;
      rec.onerror = null;
      try {
        rec.stop();
      } catch {
        // Recognition may already have ended.
      }
    }
    micRef.current?.setEnabled(false);
    micRef.current?.cancel();
    micRef.current = null;
    unregisterMicRef.current?.();
    unregisterMicRef.current = null;
  }, []);

  const startCaptureFor = useCallback(
    async (engineId: VoiceEngineId) => {
      if (!captureWanted()) return;
      stopCapture();
      const seq = captureSeqRef.current;
      const abort = new AbortController();
      captureAbortRef.current = abort;
      stopOtherMicSessions();
      unregisterMicRef.current = registerMicSession(stopCapture);

      const stale = () => seq !== captureSeqRef.current || abort.signal.aborted || !captureWanted();

      if (engineId === "web-speech") {
        const Ctor = speechCtor();
        if (!Ctor) {
          actor.current.send({
            type: "FAIL",
            message: "Browser SpeechRecognition is unavailable here. Switch to Local SI, Server, or Runner.",
          });
          return;
        }
        if (!actor.current.getSnapshot().context.consentAcked) return;
        const rec = new Ctor();
        rec.continuous = true;
        rec.interimResults = true;
        rec.lang = navigator.language || "en-US";
        rec.onresult = (event) => {
          if (stale() || recRef.current !== rec) return;
          let interim = "";
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const row = event.results[i];
            const chunk = row?.[0]?.transcript ?? "";
            if (row?.isFinal) {
              actor.current.send({ type: "TRANSCRIPT_READY", text: chunk });
              const trimmedChunk = chunk.trim();
              const layer = settingsRef.current.routeLayer;
              if (trimmedChunk && autoSubmitRef.current && (layer === "auto" || layer === "deterministic")) {
                void onSubmitRef.current(trimmedChunk, layer);
                actor.current.send({ type: "CLEAR_TRANSCRIPT" });
              }
            } else {
              interim += chunk;
            }
          }
          if (interim) actor.current.send({ type: "INTERIM", text: interim });
        };
        rec.onerror = (e) => {
          if (e.error === "aborted" || e.error === "no-speech") return;
          actor.current.send({ type: "FAIL", message: `Microphone error: ${e.error}` });
        };
        rec.onend = () => {
          if (recRef.current !== rec) return;
          recRef.current = null;
          if (!stale()) void startCaptureFor(engineId);
        };
        recRef.current = rec;
        if (stale()) {
          rec.onend = null;
          try {
            rec.stop();
          } catch {
            // Recognition never started.
          }
          recRef.current = null;
          return;
        }
        try {
          rec.start();
        } catch (err) {
          actor.current.send({
            type: "FAIL",
            message: err instanceof Error ? err.message : "Could not start browser speech recognition.",
          });
        }
        return;
      }

      try {
        const handle = await startMicCapture((bars) => setLevels(bars), abort.signal);
        if (stale()) {
          handle.cancel();
          return;
        }
        micRef.current = handle;
      } catch (err) {
        if (stale() || (err instanceof DOMException && err.name === "AbortError")) return;
        actor.current.send({
          type: "FAIL",
          message: err instanceof Error ? err.message : "Microphone access failed.",
        });
      }
    },
    [actor, captureWanted, stopCapture],
  );

  const muted = snap.context.muted;
  const activeEngineId = snap.context.engine;
  const shouldCapture =
    open &&
    !muted &&
    (snap.matches("listening") || snap.matches("speaking")) &&
    (activeEngineId !== "web-speech" || snap.context.consentAcked);

  useEffect(() => {
    if (!open) {
      stopCapture();
      stopAllMicSessions();
      engines[settingsRef.current.engine]?.stop();
      if (!actor.current.getSnapshot().matches("closed")) {
        actor.current.send({ type: "CLEAR_TRANSCRIPT" });
        actor.current.send({ type: "CLOSE" });
      }
      setDecisionSurface(undefined);
      return () => {
        stopCapture();
        stopAllMicSessions();
      };
    }
    const id = settingsRef.current.engine;
    const needsLoad = Boolean(engines[id].warmup);
    actor.current.send({ type: "OPEN", engine: id, needsLoad });
    actor.current.send({ type: "SET_RATE", rate: settingsRef.current.rate });
    actor.current.send({ type: "SET_ROUTE_LAYER", routeLayer: settingsRef.current.routeLayer });
    if (id === "web-speech" && !isSpeechRecognitionSupported()) {
      actor.current.send({
        type: "FAIL",
        message: "Browser SpeechRecognition is unavailable here. Switch to Local SI, Server, or Runner.",
      });
    }
    return () => {
      stopCapture();
      stopAllMicSessions();
      engines[settingsRef.current.engine]?.stop();
    };
  }, [open, actor, engines, stopCapture]);

  const loading = snap.matches("loading");
  const loadingEngineId = snap.context.engine;

  useEffect(() => {
    if (!open || !loading) return;
    const engine = engines[loadingEngineId];
    if (!engine.warmup) return;
    let cancelled = false;
    void engine
      .warmup((progress, statusText) => {
        if (cancelled || !openRef.current) return;
        actor.current.send({ type: "LOAD_PROGRESS", progress, statusText });
      })
      .then(() => {
        if (cancelled || !openRef.current) return;
        const current = actor.current.getSnapshot();
        if (!current.matches("loading") || current.context.engine !== loadingEngineId) return;
        actor.current.send({ type: "LOAD_READY" });
      })
      .catch((err: unknown) => {
        if (cancelled || !openRef.current) return;
        actor.current.send({
          type: "FAIL",
          message: err instanceof Error ? err.message : `Could not initialize ${loadingEngineId}.`,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [open, loading, loadingEngineId, engines, actor]);

  useEffect(() => {
    if (!shouldCapture) {
      stopCapture();
      if (!open || muted) stopAllMicSessions();
      return () => {
        stopCapture();
      };
    }
    void startCaptureFor(actor.current.getSnapshot().context.engine);
    return () => {
      stopCapture();
    };
  }, [open, shouldCapture, muted, activeEngineId, startCaptureFor, stopCapture, actor]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !settingsOpen) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, settingsOpen, onClose]);

  useEffect(() => {
    if (!open || !snap.context.ttsEnabled || !spokenReply) return;
    const summary = summarizeForSpeech(spokenReply);
    if (!summary || summary === lastSpokenRef.current) return;
    lastSpokenRef.current = summary;
    const engine = engines[snap.context.engine];
    actor.current.send({ type: "SPEAK_START", statusText: summary });
    void engine
      .speak(summary, { rate: snap.context.rate })
      .catch(() => {})
      .finally(() => {
        if (actor.current.getSnapshot().matches("speaking")) {
          actor.current.send({ type: "SPEAK_END" });
        }
      });
  }, [open, spokenReply, snap.context.ttsEnabled, snap.context.engine, snap.context.rate, engines, actor]);

  if (!open) return null;

  const { expanded, ttsEnabled, rate, routeLayer, transcript, interim, statusText, progress, errorMessage } =
    snap.context;
  const activeMeta = VOICE_ENGINES.find((e) => e.id === activeEngineId) ?? VOICE_ENGINES[0];
  const isListening = snap.matches("listening") && !muted;
  const isSpeaking = snap.matches("speaking");
  const isLoading = snap.matches("loading");
  const isTranscribing = snap.matches("transcribing");
  const isError = snap.matches("error");
  const awaitingConsent = snap.matches("awaitingConsent");
  const liveText = [transcript, interim].filter(Boolean).join(" ").trim();
  const speechSupported = isSpeechRecognitionSupported();

  async function handleMicClick() {
    if (isSpeaking) {
      engines[activeEngineId].stop();
      actor.current.send({ type: "SPEAK_END" });
      return;
    }
    if (activeMeta.mode === "clip" && micRef.current && !muted) {
      const clip = micRef.current.stop();
      micRef.current = null;
      actor.current.send({ type: "TRANSCRIBE_START" });
      try {
        const text = (await engines[activeEngineId].transcribeClip?.(clip)) ?? "";
        actor.current.send({ type: "TRANSCRIPT_READY", text });
        if (!text) {
          actor.current.send({ type: "FAIL", message: "No speech detected in clip. Try again." });
        }
      } catch (err) {
        actor.current.send({
          type: "FAIL",
          message: err instanceof Error ? err.message : "Transcription failed.",
        });
      }
      return;
    }
    actor.current.send({ type: "TOGGLE_MUTE" });
  }

  async function handleSend() {
    const text = liveText;
    if (!text) return;
    if (routeLayer === "decision") {
      const result = await evaluateDecision(text);
      setDecisionSurface(decisionSurfaceOf(text, result));
      if (!expanded) actor.current.send({ type: "TOGGLE_EXPAND" });
      if (ttsEnabled) {
        void engines[activeEngineId].speak(`${result.verdict}. ${result.reason}`, { rate });
      }
      return;
    }
    setDecisionSurface(undefined);
    await onSubmit(text, routeLayer);
    actor.current.send({ type: "CLEAR_TRANSCRIPT" });
  }

  function handleDecisionAction(action: SurfaceAction) {
    if (action.name === "approve" && action.context.allow === true && liveText) {
      setDecisionSurface(undefined);
      void onSubmit(liveText, "llm");
      actor.current.send({ type: "CLEAR_TRANSCRIPT" });
      return;
    }
    setDecisionSurface(undefined);
  }

  const patchSettings = (patch: Partial<VoiceSettings>) => {
    setSettings((cur) => ({ ...cur, ...patch }));
  };

  return (
    <section
      data-gem={isError ? "ruby" : isSpeaking ? "amethyst" : "sapphire"}
      data-slot="voice-dock"
      aria-label="Voice assistant"
      className={cn(
        "overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-lg transition-colors duration-200 ease-(--ease-gem)",
        (isListening || isSpeaking) && "gem-halo border-gem/45",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <div className="flex items-center gap-2">
          <span
            className="flex h-5 items-center gap-0.5 px-1"
            aria-hidden="true"
            data-active={isListening || isSpeaking ? "true" : "false"}
          >
            {levels.map((lvl, idx) => (
              <span
                key={idx}
                className={cn(
                  "w-1 rounded-full bg-gem transition-all duration-150",
                  levelClass(isSpeaking ? 0.5 : lvl, isListening || isSpeaking),
                )}
              />
            ))}
          </span>
          <Badge variant="outline" className="type-eyebrow hidden @xs:inline-flex">
            {activeMeta.shortLabel}
          </Badge>
          <Badge variant="secondary" className="type-eyebrow hidden @sm:inline-flex">
            {LAYER_OPTIONS.find((l) => l.value === routeLayer)?.label ?? "Auto"}
          </Badge>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant={muted ? "outline" : "secondary"}
            size="icon"
            type="button"
            className="size-9 rounded-full"
            aria-label={
              activeMeta.mode === "clip" && !muted
                ? "Finish speaking and transcribe"
                : muted
                  ? "Unmute microphone"
                  : "Mute microphone"
            }
            aria-pressed={!muted}
            disabled={
              isLoading || isTranscribing || awaitingConsent || (activeEngineId === "web-speech" && !speechSupported)
            }
            onClick={() => void handleMicClick()}
          >
            {muted ? <MicOffIcon className="size-4" /> : <MicIcon className="size-4" />}
          </Button>

          <Button
            variant={ttsEnabled ? "secondary" : "outline"}
            size="icon"
            type="button"
            className="size-9 rounded-full"
            aria-label={ttsEnabled ? "Mute spoken replies" : "Enable spoken replies"}
            aria-pressed={ttsEnabled}
            onClick={() => {
              if (ttsEnabled) engines[activeEngineId].stop();
              actor.current.send({ type: "TOGGLE_TTS" });
              patchSettings({ ttsEnabled: !ttsEnabled });
            }}
          >
            {ttsEnabled ? <Volume2Icon className="size-4" /> : <VolumeXIcon className="size-4" />}
          </Button>

          <Popover open={settingsOpen} onOpenChange={setSettingsOpen}>
            <PopoverTrigger
              render={
                <Button
                  variant="secondary"
                  size="icon"
                  type="button"
                  className="size-9 rounded-full"
                  aria-label="Voice speed, engine, and routing layer"
                >
                  <GaugeIcon className="size-4" />
                </Button>
              }
            />
            <PopoverContent className="z-50 grid w-80 max-w-full gap-3 rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <PopoverTitle className="type-ui-label text-sm">Voice &amp; Routing</PopoverTitle>
                <Button
                  variant="ghost"
                  size="sm"
                  type="button"
                  className="h-7 gap-1 px-2 text-xs text-muted-foreground"
                  aria-label="Close voice settings"
                  onClick={() => setSettingsOpen(false)}
                >
                  <kbd className="text-micro rounded border border-border bg-muted px-1 py-0.5 font-mono">Esc</kbd>
                  <XIcon className="size-3" aria-hidden="true" />
                </Button>
              </div>

              <div className="grid gap-1.5">
                <span className="type-eyebrow text-muted-foreground">Voice Engine (1–4)</span>
                <Segmented
                  label="Voice engine"
                  value={activeEngineId}
                  options={VOICE_ENGINES.map((e) => ({
                    value: e.id,
                    label: e.shortLabel,
                    disabled: e.id === "web-speech" && !speechSupported,
                  }))}
                  onChange={(next) => {
                    const id = next as VoiceEngineId;
                    patchSettings({ engine: id });
                    actor.current.send({
                      type: "SET_ENGINE",
                      engine: id,
                      needsLoad: Boolean(engines[id].warmup),
                    });
                  }}
                  className="w-full"
                />
                <p className="text-xs text-muted-foreground">
                  {activeEngineId === "web-speech" && !speechSupported
                    ? "Browser SpeechRecognition is unavailable here. Choose Local SI, Server, or Runner."
                    : activeMeta.detail}
                </p>
              </div>

              {activeEngineId === "local-server" ? (
                <Field data-agent-hidden="">
                  <FieldLabel>OpenAI-compatible server URL</FieldLabel>
                  <Input
                    value={settings.serverUrl}
                    placeholder="http://localhost:8000/v1"
                    onChange={(e) => patchSettings({ serverUrl: e.target.value })}
                  />
                </Field>
              ) : null}

              <div className="grid gap-1.5">
                <span className="type-eyebrow text-muted-foreground">Speech Rate</span>
                <Segmented
                  label="Speech rate"
                  value={String(rate)}
                  options={VOICE_RATES.map((r) => ({ value: String(r), label: `${r}×` }))}
                  onChange={(v) => {
                    const parsed = Number(v) as VoiceRate;
                    actor.current.send({ type: "SET_RATE", rate: parsed });
                    patchSettings({ rate: parsed });
                  }}
                  className="w-full"
                />
              </div>

              <div className="grid gap-1.5">
                <span className="type-eyebrow text-muted-foreground">Target Layer</span>
                <Segmented
                  label="Target layer"
                  value={routeLayer}
                  options={LAYER_OPTIONS.map((l) => ({ value: l.value, label: l.label }))}
                  onChange={(v) => {
                    const next = v as RouteLayer;
                    actor.current.send({ type: "SET_ROUTE_LAYER", routeLayer: next });
                    patchSettings({ routeLayer: next });
                  }}
                  className="w-full"
                />
                <p className="text-xs text-muted-foreground">
                  {LAYER_OPTIONS.find((l) => l.value === routeLayer)?.hint}
                </p>
              </div>
            </PopoverContent>
          </Popover>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="ghost"
            size="icon"
            type="button"
            className="size-9 rounded-full"
            aria-label={expanded ? "Collapse voice transcript" : "Expand voice transcript"}
            aria-expanded={expanded}
            onClick={() => actor.current.send({ type: "TOGGLE_EXPAND" })}
          >
            {expanded ? <ChevronDownIcon className="size-4" /> : <ChevronUpIcon className="size-4" />}
          </Button>
          <Button
            variant="destructive"
            size="icon"
            type="button"
            className="size-9 rounded-full"
            aria-label="Close voice session"
            onClick={onClose}
          >
            <XIcon className="size-4" />
          </Button>
        </div>
      </div>

      {activeEngineId === "web-speech" && speechSupported ? (
        <p
          data-slot="voice-privacy-notice"
          className="border-t border-border/60 px-3 py-1.5 text-xs text-muted-foreground"
        >
          {activeMeta.privacyNotice ?? WEB_SPEECH_PRIVACY_NOTICE}
        </p>
      ) : null}

      {awaitingConsent && speechSupported ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-3 py-1.5">
          <p className="text-xs text-muted-foreground">
            Allow browser speech recognition before the microphone starts.
          </p>
          <Button
            size="sm"
            type="button"
            onClick={() => {
              actor.current.send({ type: "ACK_CONSENT" });
            }}
          >
            Allow listening
          </Button>
        </div>
      ) : null}

      {isError && !expanded ? (
        <div
          role="status"
          data-slot="voice-error-notice"
          className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-3 py-1.5 text-xs text-destructive"
        >
          <span>{errorMessage}</span>
          {activeEngineId === "web-speech" && !speechSupported ? (
            <Button
              size="xs"
              variant="outline"
              type="button"
              onClick={() => {
                patchSettings({ engine: "browser-local" });
                actor.current.send({ type: "SET_ENGINE", engine: "browser-local", needsLoad: true });
              }}
            >
              Use Local SI
            </Button>
          ) : null}
        </div>
      ) : null}

      {expanded ? (
        <div className="grid gap-3 border-t border-border/80 bg-gem-wash/20 px-4 py-3">
          {isError ? (
            <Alert variant="destructive">
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                <span>{errorMessage}</span>
                <span className="flex gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    type="button"
                    onClick={() => {
                      actor.current.send({ type: "RETRY" });
                    }}
                  >
                    Retry
                  </Button>
                  {activeEngineId === "web-speech" && !speechSupported ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      type="button"
                      onClick={() => {
                        patchSettings({ engine: "browser-local" });
                        actor.current.send({ type: "SET_ENGINE", engine: "browser-local", needsLoad: true });
                      }}
                    >
                      Use Local SI
                    </Button>
                  ) : null}
                  {activeEngineId !== "web-speech" && speechSupported ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      type="button"
                      onClick={() => {
                        patchSettings({ engine: "web-speech" });
                        actor.current.send({
                          type: "SET_ENGINE",
                          engine: "web-speech",
                          needsLoad: false,
                        });
                      }}
                    >
                      Use Browser
                    </Button>
                  ) : null}
                </span>
              </AlertDescription>
            </Alert>
          ) : (
            <div className="min-h-28 max-h-52 overflow-y-auto">
              <p className={cn("text-base leading-relaxed break-words", !liveText && "text-muted-foreground")}>
                {liveText || statusText || "Listening. Ask anything."}
              </p>
              {isLoading && progress !== null ? (
                <p className="type-mono-num text-xs text-muted-foreground">{progress}% loaded</p>
              ) : null}
              {activeMeta.mode === "clip" && isListening ? (
                <p className="text-xs text-muted-foreground">Tap the mic button when done speaking to transcribe.</p>
              ) : null}
            </div>
          )}

          {decisionSurface ? (
            <div className="rounded-xl border border-border bg-card p-3">
              <SurfaceView surface={decisionSurface} onAction={handleDecisionAction} />
            </div>
          ) : null}

          {liveText ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                type="button"
                data-agent-confirm="Clears the captured voice transcript"
                onClick={() => actor.current.send({ type: "CLEAR_TRANSCRIPT" })}
              >
                Clear
              </Button>
              {onInsert ? (
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() => {
                    onInsert(liveText);
                    actor.current.send({ type: "CLEAR_TRANSCRIPT" });
                  }}
                >
                  Insert
                </Button>
              ) : null}
              <Button variant="secondary" size="sm" type="button" onClick={() => void handleSend()}>
                <SendHorizontalIcon className="size-3.5" aria-hidden="true" />
                Send to {LAYER_OPTIONS.find((l) => l.value === routeLayer)?.label ?? "Auto"}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
