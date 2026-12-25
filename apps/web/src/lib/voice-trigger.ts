import { isSpeechRecognitionSupported, loadVoiceSettings } from "@/lib/voice-engines";

export function isVoiceTriggerAvailable(): boolean {
  if (isSpeechRecognitionSupported()) return true;
  return loadVoiceSettings().engine !== "web-speech";
}
