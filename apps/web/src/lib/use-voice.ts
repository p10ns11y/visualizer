import {
  confirmLine,
  hear,
  hearCommand,
  targetIdsOf,
  type OpCall,
  type Snapshot,
  type VoiceState,
} from "@p10ns11y/sdk";
import { useEffect, useRef, useState } from "react";
import { registerMicSession, stopOtherMicSessions } from "@/lib/mic-session";

export type SpeechRec = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  onresult:
    | ((e: {
        resultIndex: number;
        results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
      }) => void)
    | null;
  onspeechstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

type SpeechCtor = new () => SpeechRec;

export function speechCtor(): SpeechCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const root = window as unknown as { SpeechRecognition?: SpeechCtor; webkitSpeechRecognition?: SpeechCtor };
  return root.SpeechRecognition ?? root.webkitSpeechRecognition;
}

function speak(text: string) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}

type Options = {
  state: Snapshot;
  selection: string[];
  onState: (next: Snapshot, previous: Snapshot) => void;
  onUndo: () => void;
  onSay: (text: string) => void;
  route?: (text: string) => { sheet: string; rest: string } | null;
};

export type VoiceCommands = {
  canListen: boolean;
  listening: boolean;
  pending: boolean;
  toggle: () => void;
  stop: () => void;
  recognises: (text: string, base?: Snapshot) => boolean;
  run: (text: string, base?: Snapshot) => void;
  hold: (call: OpCall) => void;
  send: (text: string) => void;
  answer: (yes: boolean) => void;
};

export function useVoiceCommands(opts: Options): VoiceCommands {
  const [voice, setVoice] = useState<VoiceState>({});
  const [listening, setListening] = useState(false);
  const rec = useRef<SpeechRec | null>(null);
  const hearing = useRef(false);
  const unregisterMic = useRef<(() => void) | null>(null);
  const latest = useRef({ ...opts, voice });
  latest.current = { ...opts, voice };
  const own = useRef<Snapshot>(opts.state);

  function stopListening() {
    const current = rec.current;
    rec.current = null;
    hearing.current = false;
    unregisterMic.current?.();
    unregisterMic.current = null;
    if (current) {
      current.onend = null;
      current.onresult = null;
      current.onerror = null;
      try {
        current.stop();
      } catch {
        // Recognition may already have ended.
      }
    }
    setListening(false);
  }

  useEffect(() => {
    if (opts.state === own.current) return;
    own.current = opts.state;
    if (latest.current.voice.pending) setVoice({});
  }, [opts.state]);

  useEffect(() => () => stopListening(), []);

  function run(text: string, _base?: Snapshot) {
    const cur = latest.current;
    const from = cur.state;
    const turn = hear(cur.voice, from, text, cur.selection);
    setVoice(turn.voice);
    cur.onSay(turn.say);
    if (hearing.current) speak(turn.say);
    own.current = turn.changed ? turn.state : from;
    if (turn.undo) cur.onUndo();
    else if (turn.changed) cur.onState(turn.state, from);
  }

  function recognises(text: string, base?: Snapshot): boolean {
    const cur = latest.current;
    const heard = hearCommand(text, { state: base ?? cur.state, selection: cur.selection });
    if (heard.kind === "unknown") return false;
    return cur.voice.pending !== undefined || (heard.kind !== "yes" && heard.kind !== "no");
  }

  function send(text: string) {
    if (recognises(text)) return run(text);
    const to = latest.current.route?.(text);
    run(to ? `note to ${to.sheet} ${to.rest}` : `note ${text}`);
  }

  function hold(call: OpCall) {
    setVoice({ pending: call, targetIds: targetIdsOf(call) });
    const say = confirmLine(call);
    latest.current.onSay(say);
    if (hearing.current) speak(say);
  }

  function toggle() {
    if (listening) {
      stopListening();
      return;
    }
    const Ctor = speechCtor();
    if (!Ctor) return;
    stopOtherMicSessions();
    const next = new Ctor();
    next.continuous = true;
    next.interimResults = false;
    next.lang = navigator.language || "en-US";
    next.onspeechstart = () => window.speechSynthesis?.cancel();
    next.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const words = e.results[i]?.[0]?.transcript.trim();
        if (e.results[i]?.isFinal && words) send(words);
      }
    };
    next.onend = () => {
      if (rec.current !== next) return;
      rec.current = null;
      hearing.current = false;
      unregisterMic.current?.();
      unregisterMic.current = null;
      setListening(false);
    };
    next.onerror = (e) =>
      latest.current.onSay(e.error === "not-allowed" ? "Microphone access was not allowed." : "Listening stopped.");
    rec.current = next;
    unregisterMic.current = registerMicSession(stopListening);
    next.start();
    hearing.current = true;
    setListening(true);
    latest.current.onSay(
      "Listening. Your browser may send the sound to its maker to turn it into words. Say a command, like “review”.",
    );
  }

  return {
    canListen: speechCtor() !== undefined,
    listening,
    pending: voice.pending !== undefined,
    toggle,
    stop: stopListening,
    recognises,
    run,
    hold,
    send,
    answer: (yes) => run(yes ? "yes" : "no"),
  };
}
