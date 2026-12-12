import { Button } from "@ui-sdk/react/button";
import { hear, type Snapshot, type VoiceState } from "@p10ns11y/sdk";
import { useEffect, useRef, useState, type FormEvent } from "react";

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
  const root = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return root.SpeechRecognition ?? root.webkitSpeechRecognition;
}

function speak(text: string): void {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}

type Props = {
  state: Snapshot;
  selection: string[];
  onState: (next: Snapshot, previous: Snapshot) => void;
  onUndo: () => void;
};

export function VoiceBar({ state, selection, onState, onUndo }: Props) {
  const [voice, setVoice] = useState<VoiceState>({});
  const [reply, setReply] = useState("");
  const [draft, setDraft] = useState("");
  const [listening, setListening] = useState(false);
  const recognition = useRef<Recognition | null>(null);
  const latest = useRef({ state, voice, selection });
  latest.current = { state, voice, selection };
  const canListen = recognitionCtor() !== undefined;

  function command(text: string) {
    const { state: current, voice: currentVoice, selection: picked } = latest.current;
    const turn = hear(currentVoice, current, text, picked);
    setVoice(turn.voice);
    setReply(turn.say);
    speak(turn.say);
    if (turn.undo) onUndo();
    else if (turn.changed) onState(turn.state, current);
  }

  useEffect(() => () => recognition.current?.stop(), []);

  function toggleListening() {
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
        if (result?.isFinal && result[0]) command(result[0].transcript);
      }
    };
    next.onend = () => setListening(false);
    next.onerror = (event) => setReply(event.error === "not-allowed" ? "Microphone access was not allowed." : "Listening stopped.");
    recognition.current = next;
    next.start();
    setListening(true);
    setReply("Listening. Say a command, like “pick web app”.");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim()) return;
    command(draft);
    setDraft("");
  }

  return (
    <section className="voice-bar" aria-label="Voice and commands" data-lcv="voice">
      {canListen ? (
        <Button className={listening ? "primary voice-mic" : "quiet voice-mic"} aria-pressed={listening} onClick={toggleListening}>
          {listening ? "Listening" : "Talk"}
        </Button>
      ) : null}
      <form onSubmit={submit} className="voice-form">
        <label className="sr-only" htmlFor="voice-command">
          Command
        </label>
        <input
          id="voice-command"
          className="voice-input"
          value={draft}
          placeholder={canListen ? "Or type a command" : "Type a command, like “pick web app”"}
          autoComplete="off"
          onChange={(event) => setDraft(event.target.value)}
        />
      </form>
      {voice.pending ? (
        <fieldset className="voice-confirm">
          <legend className="sr-only">Confirm</legend>
          <Button className="primary" onClick={() => command("yes")}>
            Yes
          </Button>
          <Button className="quiet" onClick={() => command("no")}>
            No
          </Button>
        </fieldset>
      ) : null}
      <p className="voice-reply" role="status" aria-live="polite">
        {reply}
      </p>
    </section>
  );
}
