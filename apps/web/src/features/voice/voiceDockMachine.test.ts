import { describe, expect, it } from "vite-plus/test";
import { createActor } from "xstate";
import { voiceDockMachine } from "./voiceDockMachine";

describe("voiceDockMachine", () => {
  it("opens directly into listening or loading and toggles expand/mute/tts", () => {
    const actor = createActor(voiceDockMachine).start();
    expect(actor.getSnapshot().value).toBe("closed");

    actor.send({ type: "OPEN", engine: "web-speech" });
    expect(actor.getSnapshot().value).toBe("awaitingConsent");
    expect(actor.getSnapshot().context.expanded).toBe(false);

    actor.send({ type: "ACK_CONSENT" });
    expect(actor.getSnapshot().value).toBe("listening");
    expect(actor.getSnapshot().context.consentAcked).toBe(true);

    actor.send({ type: "TOGGLE_EXPAND" });
    expect(actor.getSnapshot().context.expanded).toBe(true);

    actor.send({ type: "TOGGLE_MUTE" });
    expect(actor.getSnapshot().context.muted).toBe(true);

    actor.send({ type: "TOGGLE_TTS" });
    expect(actor.getSnapshot().context.ttsEnabled).toBe(false);

    actor.send({ type: "CLOSE" });
    expect(actor.getSnapshot().value).toBe("closed");
    expect(actor.getSnapshot().context.muted).toBe(false);
  });

  it("handles local model loading, transcribing, speaking, and error recovery", () => {
    const actor = createActor(voiceDockMachine).start();

    actor.send({ type: "OPEN", engine: "browser-local", needsLoad: true });
    expect(actor.getSnapshot().value).toBe("loading");

    actor.send({ type: "LOAD_PROGRESS", progress: 42, statusText: "Downloading Moonshine…" });
    expect(actor.getSnapshot().context.progress).toBe(42);

    actor.send({ type: "LOAD_READY" });
    expect(actor.getSnapshot().value).toBe("listening");

    actor.send({ type: "TRANSCRIBE_START" });
    expect(actor.getSnapshot().value).toBe("transcribing");

    actor.send({ type: "TRANSCRIPT_READY", text: "add a search bar" });
    expect(actor.getSnapshot().value).toBe("listening");
    expect(actor.getSnapshot().context.transcript).toBe("add a search bar");

    actor.send({ type: "SPEAK_START" });
    expect(actor.getSnapshot().value).toBe("speaking");

    actor.send({ type: "SPEAK_END" });
    expect(actor.getSnapshot().value).toBe("listening");

    actor.send({ type: "FAIL", message: "Mic permission denied." });
    expect(actor.getSnapshot().value).toBe("error");
    expect(actor.getSnapshot().context.errorMessage).toBe("Mic permission denied.");

    actor.send({ type: "RETRY" });
    expect(actor.getSnapshot().value).toBe("listening");
    expect(actor.getSnapshot().context.errorMessage).toBe("");
  });

  it("ignores TRANSCRIBE_START while closed and clears error on CLOSE", () => {
    const actor = createActor(voiceDockMachine).start();
    actor.send({ type: "TRANSCRIBE_START" });
    expect(actor.getSnapshot().value).toBe("closed");

    actor.send({ type: "OPEN", engine: "browser-local" });
    actor.send({ type: "FAIL", message: "Server offline" });
    actor.send({ type: "CLOSE" });
    expect(actor.getSnapshot().value).toBe("closed");
    expect(actor.getSnapshot().context.errorMessage).toBe("");
  });

  it("requires ACK_CONSENT before web-speech listening and clears transcript on CLOSE", () => {
    const actor = createActor(voiceDockMachine).start();
    actor.send({ type: "OPEN", engine: "web-speech" });
    expect(actor.getSnapshot().value).toBe("awaitingConsent");
    actor.send({ type: "TRANSCRIPT_READY", text: "should ignore" });
    expect(actor.getSnapshot().context.transcript).toBe("");

    actor.send({ type: "ACK_CONSENT" });
    actor.send({ type: "TRANSCRIPT_READY", text: "keep this" });
    expect(actor.getSnapshot().context.transcript).toBe("keep this");

    actor.send({ type: "CLEAR_TRANSCRIPT" });
    expect(actor.getSnapshot().context.transcript).toBe("");
    actor.send({ type: "TRANSCRIPT_READY", text: "again" });
    actor.send({ type: "CLOSE" });
    expect(actor.getSnapshot().value).toBe("closed");
    expect(actor.getSnapshot().context.transcript).toBe("");
    expect(actor.getSnapshot().context.consentAcked).toBe(false);
  });

  it("ignores TOGGLE_MUTE while closed, loading, or awaiting consent", () => {
    const actor = createActor(voiceDockMachine).start();
    actor.send({ type: "TOGGLE_MUTE" });
    expect(actor.getSnapshot().context.muted).toBe(false);

    actor.send({ type: "OPEN", engine: "web-speech" });
    expect(actor.getSnapshot().value).toBe("awaitingConsent");
    actor.send({ type: "TOGGLE_MUTE" });
    expect(actor.getSnapshot().context.muted).toBe(false);

    actor.send({ type: "SET_ENGINE", engine: "browser-local", needsLoad: true });
    expect(actor.getSnapshot().value).toBe("loading");
    actor.send({ type: "TOGGLE_MUTE" });
    expect(actor.getSnapshot().context.muted).toBe(false);
  });
});
