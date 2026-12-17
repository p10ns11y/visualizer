import { confirmLine, hear, hearCommand, type OpCall, type Snapshot, type VoiceState } from "@p10ns11y/sdk";
import { useEffect, useRef, useState } from "react";

type Recognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onspeechstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
};

type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const root = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return root.SpeechRecognition ?? root.webkitSpeechRecognition;
}

function speak(text: string): void {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}

type Options = {
  state: Snapshot;
  selection: string[];
  // A command changed the board.
  onState: (next: Snapshot, previous: Snapshot) => void;
  onUndo: () => void;
  // Every reply, spoken or typed, goes to the one status line.
  onSay: (text: string) => void;
  // Finds the sheet that plain words name ("…on System").
  route?: (text: string) => { sheet: string; rest: string } | null;
};

export type VoiceCommands = {
  canListen: boolean;
  listening: boolean;
  pending: boolean;
  toggle: () => void;
  // True when `text` is a command the board can take now; anything else is plain text.
  recognises: (text: string, base?: Snapshot) => boolean;
  run: (text: string, base?: Snapshot) => void;
  hold: (call: OpCall) => void;
  // Typed and spoken words alike: run a command, or add a note on the sheet the words name, else this sheet.
  send: (text: string) => void;
  answer: (yes: boolean) => void;
};

// Spoken and typed commands share one confirm state, dropped when the board changes some other way.
export function useVoiceCommands({ state, selection, onState, onUndo, onSay, route }: Options): VoiceCommands {
  const [voice, setVoice] = useState<VoiceState>({});
  const [listening, setListening] = useState(false);
  const recognition = useRef<Recognition | null>(null);
  // Read inside the recognition callbacks, which outlive the render that made them.
  const hearing = useRef(false);
  const latest = useRef({ state, voice, selection, onState, onUndo, onSay, route });
  latest.current = { state, voice, selection, onState, onUndo, onSay, route };
  const own = useRef<Snapshot>(state);

  useEffect(() => {
    if (state === own.current) return;
    own.current = state;
    if (latest.current.voice.pending) setVoice({});
  }, [state]);

  useEffect(() => () => recognition.current?.stop(), []);

  function run(text: string, base?: Snapshot) {
    const { state: current, voice: currentVoice, selection: picked } = latest.current;
    const from = base ?? current;
    const turn = hear(currentVoice, from, text, picked);
    setVoice(turn.voice);
    latest.current.onSay(turn.say);
    if (hearing.current) speak(turn.say);
    own.current = turn.changed ? turn.state : from;
    if (turn.undo) latest.current.onUndo();
    else if (turn.changed) latest.current.onState(turn.state, from);
  }

  function recognises(text: string, base?: Snapshot): boolean {
    const { state: current, voice: currentVoice, selection: picked } = latest.current;
    const heard = hearCommand(text, { state: base ?? current, selection: picked });
    if (heard.kind === "unknown") return false;
    return currentVoice.pending !== undefined || (heard.kind !== "yes" && heard.kind !== "no");
  }

  function send(text: string) {
    if (recognises(text)) {
      run(text);
      return;
    }
    const to = latest.current.route?.(text);
    run(to ? `note to ${to.sheet} ${to.rest}` : `note ${text}`);
  }

  function hold(call: OpCall) {
    setVoice({ pending: call });
    const say = confirmLine(call);
    latest.current.onSay(say);
    if (hearing.current) speak(say);
  }

  function toggle() {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const Ctor = recognitionCtor();
    if (!Ctor) return;
    const next = new Ctor();
    next.continuous = true;
    next.interimResults = false;
    next.lang = navigator.language || "en-US";
    next.onspeechstart = () => window.speechSynthesis?.cancel();
    next.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const words = result?.[0]?.transcript.trim();
        if (result?.isFinal && words) send(words);
      }
    };
    next.onend = () => {
      hearing.current = false;
      setListening(false);
    };
    next.onerror = (event) => latest.current.onSay(event.error === "not-allowed" ? "Microphone access was not allowed." : "Listening stopped.");
    recognition.current = next;
    next.start();
    hearing.current = true;
    setListening(true);
    latest.current.onSay("Listening. Your browser may send the sound to its maker to turn it into words. Say a command, like “review”.");
  }

  return {
    canListen: recognitionCtor() !== undefined,
    listening,
    pending: voice.pending !== undefined,
    toggle,
    recognises,
    run,
    hold,
    send,
    answer: (yes) => run(yes ? "yes" : "no"),
  };
}
