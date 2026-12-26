import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { startMicCapture } from "./audio-capture";

type FakeTrack = { enabled: boolean; stop: ReturnType<typeof vi.fn>; kind: string };

function stubMedia(delay?: { promise: Promise<void> }) {
  const track: FakeTrack = { enabled: true, stop: vi.fn(), kind: "audio" };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  const getUserMedia = vi.fn(async () => {
    if (delay) await delay.promise;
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

describe("startMicCapture", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("stops tracks when the abort signal fires after getUserMedia resolves", async () => {
    let release: (() => void) | undefined;
    const delay = {
      promise: new Promise<void>((resolve) => {
        release = resolve;
      }),
    };
    const { track } = stubMedia(delay);
    const abort = new AbortController();
    const pending = startMicCapture(undefined, abort.signal);
    abort.abort();
    release?.();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(track.stop).toHaveBeenCalled();
    expect(track.enabled).toBe(false);
  });

  it("cancel disables and stops every MediaStreamTrack", async () => {
    const { track } = stubMedia();
    const handle = await startMicCapture();
    handle.setEnabled(false);
    expect(track.enabled).toBe(false);
    handle.cancel();
    expect(track.stop).toHaveBeenCalled();
  });
});
