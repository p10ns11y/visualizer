import { Readable } from "node:stream";
import type { IncomingMessage, ServerResponse } from "node:http";
import { describe, expect, it } from "vite-plus/test";
import type { Adapter } from "./adapter";
import { createRunnerRoutes } from "./server";

function request(method: string, body?: unknown): IncomingMessage {
  const payload = body === undefined ? "" : JSON.stringify(body);
  const stream = Readable.from(payload ? [Buffer.from(payload)] : []);
  return Object.assign(stream, {
    method,
    headers: {
      host: "127.0.0.1:4317",
      "content-type": "application/json",
    },
    socket: { localPort: 4317 },
  }) as unknown as IncomingMessage;
}

function response() {
  let status = 0;
  const chunks: Buffer[] = [];
  const res = {
    writeHead(code: number) {
      status = code;
      return res;
    },
    write(chunk: string | Uint8Array) {
      chunks.push(Buffer.from(chunk));
      return true;
    },
    end(chunk?: string | Uint8Array) {
      if (chunk) chunks.push(Buffer.from(chunk));
      return res;
    },
  } as unknown as ServerResponse;
  return {
    res,
    status: () => status,
    json: () => JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>,
  };
}

describe("POST /runner/ui-changes", () => {
  it("rejects changes without an active session and validates payloads", async () => {
    const prompts: string[] = [];
    let emit: (raw: unknown) => void = () => {};
    let turn = 0;
    const adapter: Adapter = {
      capabilities: { label: "Fake", modes: ["supervised"] },
      continues: () => true,
      async start(sink) {
        emit = sink;
      },
      async prompt(text) {
        const runId = `run-${++turn}`;
        emit({ type: "RUN_STARTED", runId });
        prompts.push(text);
        emit({ type: "RUN_FINISHED", runId, reason: "done" });
      },
      answer() {},
      async stop() {},
    };
    const routes = createRunnerRoutes({ fake: () => adapter });

    const before = response();
    await routes.handle(
      request("POST", {
        changes: [
          {
            ref: "c1",
            component: "input",
            label: "Title",
            key: "value",
            previous: "a",
            value: "b",
            reason: "input",
            source: "keyboard",
          },
        ],
      }),
      before.res,
      "/runner/ui-changes",
    );
    expect(before.status()).toBe(409);

    const startRes = response();
    await routes.handle(request("POST", { agent: "fake" }), startRes.res, "/runner/start");
    expect(startRes.status()).toBe(200);

    const badRes = response();
    await routes.handle(request("POST", { changes: [] }), badRes.res, "/runner/ui-changes");
    expect(badRes.status()).toBe(400);

    const okRes = response();
    await routes.handle(
      request("POST", {
        changes: [
          {
            ref: "c1",
            component: "input",
            label: "Release name",
            key: "value",
            previous: "v1",
            value: "v2",
            reason: "input",
            source: "keyboard",
          },
        ],
      }),
      okRes.res,
      "/runner/ui-changes",
    );
    expect(okRes.status()).toBe(200);
    expect(okRes.json()).toEqual({ ok: true, pending: 1 });

    // First prompt receives the buffered human UI edits once.
    const p1 = response();
    await routes.handle(request("POST", { text: "Continue" }), p1.res, "/runner/prompt");
    await routes.runner?.settled();
    expect(p1.status()).toBe(202);
    expect(prompts[0]).toContain("[Human UI edits since last turn]");
    expect(prompts[0]).toContain("Release name");
    expect(prompts[0]).toContain("Continue");

    // Second prompt does not replay drained edits.
    const p2 = response();
    await routes.handle(request("POST", { text: "Next" }), p2.res, "/runner/prompt");
    await routes.runner?.settled();
    expect(p2.status()).toBe(202);
    expect(prompts[1]).toBe("Next");

    await routes.close();
  });
});
