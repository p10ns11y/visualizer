import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { VoiceDock } from "./VoiceDock";

type FakeTrack = { enabled: boolean; stop: ReturnType<typeof vi.fn>; kind: string };

type FakeRec = {
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
};

function stubSpeech() {
  const recs: FakeRec[] = [];
  vi.stubGlobal(
    "SpeechRecognition",
    class {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult = null;
      onerror = null;
      onend = null;
      start = vi.fn();
      stop = vi.fn();
      constructor() {
        recs.push(this);
      }
    },
  );
  return recs;
}

function stubClipMic(options?: { delay?: Promise<void> }) {
  const track: FakeTrack = { enabled: true, stop: vi.fn(), kind: "audio" };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  const getUserMedia = vi.fn(async () => {
    if (options?.delay) await options.delay;
    return stream;
  });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
  class FakeAudioContext {
    sampleRate = 48_000;
    destination = {};
    createMediaStreamSource() {
      return { connect() {}, disconnect() {} };
    }
    createAnalyser() {
      return { fftSize: 64, frequencyBinCount: 32, getByteFrequencyData() {} };
    }
    createScriptProcessor() {
      return { connect() {}, disconnect() {}, onaudioprocess: null };
    }
    close() {
      return Promise.resolve();
    }
  }
  vi.stubGlobal("AudioContext", FakeAudioContext);
  return { track, getUserMedia };
}

function saveEngine(engine: "web-speech" | "browser-local" | "local-server" | "runner-node") {
  localStorage.setItem(
    "visualizer.voice.v1",
    JSON.stringify({
      engine,
      rate: 1,
      ttsEnabled: true,
      routeLayer: "auto",
      serverUrl: "http://localhost:8000/v1",
      serverSttModel: "Systran/faster-whisper-small",
      serverTtsModel: "kokoro",
      serverVoice: "af_heart",
    }),
  );
}

describe("VoiceDock privacy", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("stops browser speech when muted, closed, or unmounted", async () => {
    const recs = stubSpeech();
    const user = userEvent.setup();
    const view = render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Allow listening" }));
    expect(recs).toHaveLength(1);
    expect(recs[0]?.start).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Mute microphone" }));
    expect(recs[0]?.stop).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Unmute microphone" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Unmute microphone" }));
    expect(recs.length).toBeGreaterThan(1);

    view.rerender(<VoiceDock open={false} onClose={vi.fn()} onSubmit={vi.fn()} />);
    expect(recs.at(-1)?.stop).toHaveBeenCalled();

    const again = stubSpeech();
    const mounted = render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Allow listening" }));
    expect(again[0]?.start).toHaveBeenCalled();
    mounted.unmount();
    expect(again[0]?.stop).toHaveBeenCalled();
  });

  it("does not start browser speech while consent is still pending", () => {
    const recs = stubSpeech();
    render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Allow listening" })).toBeTruthy();
    expect(recs).toHaveLength(0);
  });

  it("cancels clip capture when mute lands during getUserMedia", async () => {
    saveEngine("local-server");
    let release: (() => void) | undefined;
    const delay = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { track, getUserMedia } = stubClipMic({ delay });
    const user = userEvent.setup();
    render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);

    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: "Finish speaking and transcribe" }));
    await act(async () => {
      release?.();
    });

    await waitFor(() => expect(track.stop).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Unmute microphone" })).toBeTruthy();
  });

  it("cancels clip capture when the dock closes during getUserMedia", async () => {
    saveEngine("local-server");
    let release: (() => void) | undefined;
    const delay = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { track, getUserMedia } = stubClipMic({ delay });
    const view = render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);

    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    view.rerender(<VoiceDock open={false} onClose={vi.fn()} onSubmit={vi.fn()} />);
    await act(async () => {
      release?.();
    });

    await waitFor(() => expect(track.stop).toHaveBeenCalled());
    expect(screen.queryByRole("region", { name: "Voice assistant" })).toBeNull();
  });

  it("does not start the microphone after close during engine warmup", async () => {
    saveEngine("runner-node");
    let release: ((value: { ok: boolean }) => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      ),
    );
    const { getUserMedia } = stubClipMic();
    const view = render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    view.rerender(<VoiceDock open={false} onClose={vi.fn()} onSubmit={vi.fn()} />);
    await act(async () => {
      release?.({ ok: true });
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("does not start clip capture after mute and an engine switch", async () => {
    stubSpeech();
    const { getUserMedia } = stubClipMic();
    const user = userEvent.setup();
    render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Allow listening" }));
    await user.click(screen.getByRole("button", { name: "Mute microphone" }));
    await user.click(screen.getByRole("button", { name: "Voice speed, engine, and routing layer" }));
    const engineGroup = await screen.findByRole("radiogroup", { name: "Voice engine", hidden: true });
    await user.click(within(engineGroup).getByRole("radio", { name: "Server", hidden: true }));

    expect(screen.getByRole("button", { name: "Unmute microphone" })).toBeTruthy();
    await act(async () => {
      await Promise.resolve();
    });
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("does not start capture when switching to browser speech before consent", async () => {
    saveEngine("runner-node");
    let release: ((value: { ok: boolean }) => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise((resolve) => {
            release = resolve;
          }),
      ),
    );
    stubSpeech();
    const { getUserMedia } = stubClipMic();
    const user = userEvent.setup();
    render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);

    await waitFor(() => expect(fetch).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: "Voice speed, engine, and routing layer" }));
    await user.click(await screen.findByRole("radio", { name: "Browser", hidden: true }));

    expect(screen.getByRole("button", { name: "Allow listening" })).toBeTruthy();
    await act(async () => {
      release?.({ ok: true });
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("stops clip tracks when the dock closes after capture is live", async () => {
    saveEngine("local-server");
    const { track, getUserMedia } = stubClipMic();
    const view = render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);

    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole("button", { name: "Finish speaking and transcribe" })).toBeTruthy());
    const stopsBeforeClose = track.stop.mock.calls.length;
    view.rerender(<VoiceDock open={false} onClose={vi.fn()} onSubmit={vi.fn()} />);
    expect(track.stop.mock.calls.length).toBeGreaterThan(stopsBeforeClose);
    expect(track.enabled).toBe(false);
  });

  it("cancels clip capture after rapid mute, close, and reopen during getUserMedia", async () => {
    saveEngine("local-server");
    let release: (() => void) | undefined;
    const delay = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { track, getUserMedia } = stubClipMic({ delay });
    const user = userEvent.setup();
    const view = render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);

    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: "Finish speaking and transcribe" }));
    view.rerender(<VoiceDock open={false} onClose={vi.fn()} onSubmit={vi.fn()} />);
    await act(async () => {
      release?.();
    });

    await waitFor(() => expect(track.stop).toHaveBeenCalled());
    expect(track.enabled).toBe(false);

    view.rerender(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);
    await waitFor(() => expect(getUserMedia.mock.calls.length).toBeGreaterThan(1));
    view.rerender(<VoiceDock open={false} onClose={vi.fn()} onSubmit={vi.fn()} />);
    await waitFor(() => expect(track.enabled).toBe(false));
  });

  it("stops browser speech after rapid mute, close, and reopen", async () => {
    const recs = stubSpeech();
    const user = userEvent.setup();
    const view = render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Allow listening" }));
    expect(recs[0]?.start).toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Mute microphone" }));
    view.rerender(<VoiceDock open={false} onClose={vi.fn()} onSubmit={vi.fn()} />);
    expect(recs[0]?.stop).toHaveBeenCalled();
    view.rerender(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Allow listening" })).toBeTruthy();
    expect(recs.filter((rec) => rec.start.mock.calls.length > rec.stop.mock.calls.length)).toHaveLength(0);
  });

  it("does not start the microphone after close during browser-local warmup", async () => {
    saveEngine("browser-local");
    let onWorkerMessage: ((event: MessageEvent) => void) | null = null;
    const postMessage = vi.fn();
    vi.stubGlobal(
      "Worker",
      class {
        onerror = null;
        postMessage = postMessage;
        terminate = vi.fn();
        set onmessage(handler: ((event: MessageEvent) => void) | null) {
          onWorkerMessage = handler;
        }
        get onmessage() {
          return onWorkerMessage;
        }
      },
    );
    const { getUserMedia } = stubClipMic();
    const view = render(<VoiceDock open onClose={vi.fn()} onSubmit={vi.fn()} />);

    await waitFor(() => expect(postMessage).toHaveBeenCalled());
    view.rerender(<VoiceDock open={false} onClose={vi.fn()} onSubmit={vi.fn()} />);
    await act(async () => {
      onWorkerMessage?.({ data: { id: 1, kind: "result" } } as MessageEvent);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(getUserMedia).not.toHaveBeenCalled();
  });
});
