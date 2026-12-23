import { describe, expect, it, vi } from "vite-plus/test";
import { decisionSurfaceOf, localDecisionFallback } from "@/lib/layer-router";
import { createLocalServerEngine, downsampleTo16k, encodeWavBlob, summarizeForSpeech } from "./index";

describe("voice-engines helpers", () => {
  it("strips code fences and markdown when summarizing replies for speech", () => {
    const md =
      "Updated the header.\n\n```ts\nconst x = 1;\n```\n\nAll **tests** pass in [runner](https://example.com).";
    const summary = summarizeForSpeech(md);
    expect(summary).toContain("Updated the header.");
    expect(summary).toContain("All tests pass in runner.");
    expect(summary).not.toContain("const x = 1");
  });

  it("downsamples audio and produces a valid WAV blob", async () => {
    const src = new Float32Array(4800).fill(0.25);
    const down = downsampleTo16k(src, 48_000);
    expect(down.length).toBe(1600);
    const blob = encodeWavBlob(down, 16_000);
    expect(blob.type).toBe("audio/wav");
    expect(blob.size).toBe(44 + 1600 * 2);
  });

  it("posts multipart audio to an OpenAI-compatible local server", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ text: "  refactor header  " }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const engine = createLocalServerEngine(() => ({
      serverUrl: "http://localhost:8000/v1/",
      serverSttModel: "whisper-small",
      serverTtsModel: "kokoro",
      serverVoice: "af_heart",
    }));
    const text = await engine.transcribeClip?.({
      samples: new Float32Array([0.1, 0.2]),
      sampleRate: 16_000,
      wav: new Blob(["wav"], { type: "audio/wav" }),
    });
    expect(text).toBe("refactor header");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8000/v1/audio/transcriptions",
      expect.objectContaining({ method: "POST" }),
    );
    vi.unstubAllGlobals();
  });

  it("classifies irreversible actions to the human lane and projects an A2UI surface", () => {
    const risky = localDecisionFallback("delete all notes");
    expect(risky).toMatchObject({ verdict: "ask", lane: "human" });
    const surface = decisionSurfaceOf("delete all notes", risky);
    expect(surface?.surfaceId).toBe("decision-layer");
    expect(surface?.nodes.some((n) => n.component === "Approval")).toBe(true);
  });

  it("projects valid A2UI surfaces for allow, ask, and reject verdicts", () => {
    const allow = decisionSurfaceOf("rename header", {
      verdict: "allow",
      lane: "rule",
      reason: "Reversible local action allowed by deterministic rules.",
    });
    expect(allow).toBeDefined();
    expect(allow?.surfaceId).toBe("decision-layer");
    const allowSummary = allow?.nodes.find((n) => n.id === "summary");
    expect(allowSummary?.component).toBe("Text");
    if (allowSummary?.component === "Text") {
      expect(allowSummary.props.variant).toBe("h3");
      expect(allowSummary.props.text).toContain("Allowed");
    }

    const reject = decisionSurfaceOf("wipe production db", {
      verdict: "reject",
      lane: "si",
      reason: "Blocked by safety policy.",
    });
    expect(reject).toBeDefined();
    const rejectSummary = reject?.nodes.find((n) => n.id === "summary");
    expect(rejectSummary?.component).toBe("Text");
    if (rejectSummary?.component === "Text") {
      expect(rejectSummary.props.variant).toBe("h3");
      expect(rejectSummary.props.text).toContain("Rejected");
    }

    const ask = decisionSurfaceOf("reset branch", {
      verdict: "ask",
      lane: "human",
      reason: "Needs confirmation.",
    });
    expect(ask).toBeDefined();
    expect(ask?.nodes.some((n) => n.component === "Approval")).toBe(true);
  });
});
