import { WEB_SPEECH_PRIVACY_NOTICE, type VoiceEngine } from "./types";

export { WEB_SPEECH_PRIVACY_NOTICE };

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === "undefined") return false;
  const root = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return typeof root.SpeechRecognition === "function" || typeof root.webkitSpeechRecognition === "function";
}

export function createWebSpeechEngine(): VoiceEngine {
  return {
    id: "web-speech",
    mode: "stream",
    async speak(text, { rate, signal }) {
      if (typeof window === "undefined" || !("speechSynthesis" in window) || signal?.aborted) return;
      window.speechSynthesis.cancel();
      await new Promise<void>((resolve) => {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = rate;
        const onAbort = () => {
          window.speechSynthesis.cancel();
          resolve();
        };
        signal?.addEventListener("abort", onAbort, { once: true });
        utterance.onend = () => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        };
        utterance.onerror = () => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        };
        window.speechSynthesis.speak(utterance);
      });
    },
    stop() {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    },
  };
}
