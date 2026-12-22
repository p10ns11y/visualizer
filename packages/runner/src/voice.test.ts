import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { createRunnerRoutes } from "./server";
import { encodeWavPcm16, type RunnerVoiceBackend } from "./voice";

const servers: ReturnType<typeof createServer>[] = [];

afterEach(async () => {
  while (servers.length) {
    const s = servers.pop();
    await new Promise<void>((resolve) => s?.close(() => resolve()));
  }
});

async function startServer(voice: RunnerVoiceBackend) {
  const routes = createRunnerRoutes({}, () => {}, { voice });
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    void routes.handle(req, res, url.pathname).then((handled) => {
      if (!handled) {
        res.writeHead(404);
        res.end();
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  servers.push(server);
  const { port } = server.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

describe("runner voice & decide routes", () => {
  it("encodes valid RIFF/WAVE headers for PCM16 samples", () => {
    const wav = encodeWavPcm16(new Float32Array([0, 0.5, -0.5, 1]), 16_000);
    expect(Buffer.from(wav.subarray(0, 4)).toString("ascii")).toBe("RIFF");
    expect(Buffer.from(wav.subarray(8, 12)).toString("ascii")).toBe("WAVE");
    expect(wav.byteLength).toBe(44 + 8);
  });

  it("serves voice status, transcription, speech synthesis, and decision classification", async () => {
    const fakeVoice: RunnerVoiceBackend = {
      status: () => ({
        available: true,
        sttModel: "moonshine-tiny",
        ttsModel: "kokoro-82m",
        sttLoaded: true,
        ttsLoaded: true,
      }),
      transcribe: async (samples) => `heard ${samples.length} samples`,
      speak: async () => ({ wav: encodeWavPcm16(new Float32Array([0.1, -0.1]), 24_000), sampleRate: 24_000 }),
    };

    const base = await startServer(fakeVoice);

    const status = await fetch(`${base}/runner/voice/status`).then((r) => r.json());
    expect(status).toMatchObject({ available: true, sttModel: "moonshine-tiny", ttsModel: "kokoro-82m" });

    const stt = await fetch(`${base}/runner/voice/transcribe`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ samples: [0.1, 0.2, 0.3], sampleRate: 16_000 }),
    }).then((r) => r.json());
    expect(stt).toEqual({ text: "heard 3 samples" });

    const tts = await fetch(`${base}/runner/voice/speak`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "Hello from Kokoro", rate: 1.25 }),
    });
    expect(tts.status).toBe(200);
    expect(tts.headers.get("content-type")).toBe("audio/wav");
    const wavBytes = new Uint8Array(await tts.arrayBuffer());
    expect(Buffer.from(wavBytes.subarray(0, 4)).toString("ascii")).toBe("RIFF");

    const decide = await fetch(`${base}/runner/decide`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "delete all tables", detail: "drop database", kind: "command", mode: "full" }),
    }).then((r) => r.json());
    expect(decide).toMatchObject({
      decision: { verdict: "ask", lane: "human" },
    });
  });
});
