import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vite-plus/test";
import type { TieBreak } from "./decision";
import { createRunnerRoutes } from "./server";

let server: Server | undefined;
let closeRoutes: (() => Promise<void>) | undefined;

async function start(tieBreak?: TieBreak): Promise<string> {
  const routes = createRunnerRoutes({}, undefined, { tieBreak });
  closeRoutes = () => routes.close();
  const created = createServer((req, res) => {
    const pathname = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
    void routes.handle(req, res, pathname).then((handled) => {
      if (!handled) {
        res.writeHead(404);
        res.end();
      }
    });
  });
  server = created;
  await new Promise<void>((resolve) => created.listen(0, "127.0.0.1", resolve));
  const addr = created.address() as AddressInfo;
  return `http://127.0.0.1:${addr.port}`;
}

afterEach(async () => {
  await closeRoutes?.();
  closeRoutes = undefined;
  const active = server;
  if (active) {
    await new Promise<void>((resolve) => active.close(() => resolve()));
    server = undefined;
  }
});

describe("POST /runner/predict", () => {
  it("returns prefilled predictions and keeps real unknowns open without tie-break", async () => {
    const base = await start();
    const res = await fetch(`${base}/runner/predict`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "a bakery order web app", type: "webApp" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      plan: { prefilledCount: number; unknownCards: string[] };
    };
    expect(body.ok).toBe(true);
    expect(body.plan.prefilledCount).toBe(3);
    expect(body.plan.unknownCards).toContain("auth");
  });

  it("upgrades real unknowns with decision-model tie-break when confident", async () => {
    const tieBreak: TieBreak = {
      async decide() {
        return { verdict: "allow", confidence: 0.85 };
      },
    };
    const base = await start(tieBreak);
    const res = await fetch(`${base}/runner/predict`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "a bakery order web app", type: "webApp" }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      hints: Record<string, { source: string; confidence: number }>;
      plan: { unknownCards: string[] };
    };
    expect(body.ok).toBe(true);
    expect(body.hints.auth?.source).toBe("decision-model");
    expect(body.hints.auth?.confidence).toBeGreaterThanOrEqual(0.75);
    expect(body.plan.unknownCards).toEqual([]);
  });

  it("rejects malformed prediction payloads with 400", async () => {
    const base = await start();
    const res = await fetch(`${base}/runner/predict`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: 12345 }),
    });
    expect(res.status).toBe(400);
  });
});
