import { useEffect, useRef, useState } from "react";

type Heard = { readonly isFinal: boolean; readonly 0: { readonly transcript: string } };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<Heard> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type RecognitionClass = new () => Recognition;

function recognitionClass(): RecognitionClass | null {
  const scope = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export function joinSpoken(text: string, spoken: string): string {
  const heard = spoken.trim();
  if (heard === "") return text;
  return text.trim() === "" ? heard : `${text.replace(/\s+$/, "")} ${heard}`;
}

export type Dictation = { supported: boolean; listening: boolean; toggle: () => void };

/** Browser speech recognition. Only final results reach `onText`; the control is absent where the browser has none. */
export function useDictation(text: string, onText: (text: string) => void, onNotice: (message: string) => void): Dictation {
  const [Engine] = useState(recognitionClass);
  const [listening, setListening] = useState(false);
  const active = useRef<Recognition | null>(null);
  const latest = useRef(text);
  latest.current = text;
  useEffect(() => () => active.current?.stop(), []);

  function toggle() {
    if (Engine === null) return;
    if (active.current !== null) {
      active.current.stop();
      return;
    }
    const engine = new Engine();
    engine.lang = document.documentElement.lang || "en";
    engine.continuous = true;
    engine.interimResults = false;
    engine.onresult = ({ resultIndex, results }) => {
      for (let index = resultIndex; index < results.length; index += 1) {
        const heard = results[index];
        if (heard?.isFinal !== true) continue;
        const next = joinSpoken(latest.current, heard[0].transcript);
        latest.current = next;
        onText(next);
      }
    };
    engine.onerror = ({ error }) => {
      if (error === "not-allowed" || error === "service-not-allowed") onNotice("Microphone access was denied. You can still type.");
      else if (error !== "aborted" && error !== "no-speech") onNotice("Dictation stopped. You can still type.");
    };
    engine.onend = () => {
      active.current = null;
      setListening(false);
    };
    active.current = engine;
    setListening(true);
    engine.start();
  }

  return { supported: Engine !== null, listening, toggle };
}
