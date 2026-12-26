import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { emptySnapshot } from "@p10ns11y/sdk";
import { useVoiceCommands } from "./use-voice";
import { stopAllMicSessions } from "./mic-session";

type FakeRec = {
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  onend: (() => void) | null;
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
      onspeechstart = null;
      onend = null;
      onerror = null;
      start = vi.fn();
      stop = vi.fn();
      constructor() {
        recs.push(this);
      }
    },
  );
  return recs;
}

describe("useVoiceCommands", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("stops recognition on stop, unmount, and a global mic-session halt", () => {
    const recs = stubSpeech();
    const { result, unmount } = renderHook(() =>
      useVoiceCommands({
        state: emptySnapshot(),
        selection: [],
        onState: vi.fn(),
        onUndo: vi.fn(),
        onSay: vi.fn(),
      }),
    );

    act(() => {
      result.current.toggle();
    });
    expect(recs[0]?.start).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.stop();
    });
    expect(recs[0]?.stop).toHaveBeenCalled();

    act(() => {
      result.current.toggle();
    });
    expect(recs).toHaveLength(2);
    act(() => {
      stopAllMicSessions();
    });
    expect(recs[1]?.stop).toHaveBeenCalled();

    act(() => {
      result.current.toggle();
    });
    unmount();
    expect(recs[2]?.stop).toHaveBeenCalled();
  });
});
