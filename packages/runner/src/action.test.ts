import { createServer, request as httpRequest, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { ADMIT_BYTE_CAP, replyPrompt } from "@p10ns11y/sdk";
import type { Adapter, Sink } from "./adapter";
import { checkRequest } from "./guard";
import { createRunnerRoutes, type RunnerRoutes } from "./server";

class Holding implements Adapter {
  readonly capabilities = { label: "Holding", modes: ["supervised", "autoEdits", "full"] as const };
  #sink: Sink = () => {};
  prompts: string[] = [];
  answers: [string, boolean][] = [];
  async start(sink: Sink) {
    this.#sink = sink;
  }
  emit(raw: unknown) {
    this.#sink(raw);
  }
  async prompt(text: string) {
    this.prompts.push(text);
  }
  answer(requestId: string, allow: boolean) {
    this.answers.push([requestId, allow]);
  }
  async stop() {}
}

const valid = {
  type: "A2UI_SURFACE",
  surfaceId: "board",
  rootId: "root",
  nodes: [
    { id: "root", component: "Column", props: { children: ["pick", "hold", "save", "open", "bad", "ask"] } },
    {
      id: "pick",
      component: "Button",
      props: { label: "Website", action: { event: { name: "pick", context: { appType: "website" } } } },
    },
    { id: "hold", component: "Button", props: { label: "Hand off", action: { event: { name: "hand_off" } } } },
    {
      id: "save",
      component: "Button",
      props: { label: "Save", action: { event: { name: "save_draft", context: { sheet: "app" } } } },
    },
    { id: "open", component: "Button", props: { label: "Open", action: { event: { name: "open_artifact" } } } },
    {
      id: "bad",
      component: "Button",
      props: { label: "Bad", action: { event: { name: "pick", context: { appType: "nope" } } } },
    },
    { id: "ask", component: "Approval", props: { requestId: "perm-9", kind: "write", title: "Write cache.ts" } },
  ],
};

const unknown = {
  type: "A2UI_SURFACE",
  surfaceId: "unknown",
  rootId: "root",
  nodes: [{ id: "root", component: "Iframe", props: {} }],
};

const invalid = {
  type: "A2UI_SURFACE",
  surfaceId: "invalid",
  rootId: "root",
  nodes: [{ id: "root", component: "Diff", props: { path: "a", added: -1, removed: 0 } }],
};

function call(
  port: number,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: string }> {
  return raw(port, method, path, body === undefined ? undefined : Buffer.from(JSON.stringify(body)), headers);
}

function raw(
  port: number,
  method: string,
  path: string,
  body?: Buffer,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        host: "127.0.0.1",
        port,
        method,
        path,
        headers: {
          "content-type": "application/json",
          origin: `http://127.0.0.1:${port}`,
          ...(body ? { "content-length": body.length } : {}),
          ...headers,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
      },
    );
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

describe("AC-20 button actions", () => {
  const holding = new Holding();
  let server: Server;
  let routes: RunnerRoutes;
  let port = 0;

  beforeAll(async () => {
    routes = createRunnerRoutes({ holding: () => holding });
    server = createServer(async (req, res) => {
      const verdict = checkRequest(
        {
          method: req.method ?? "GET",
          host: req.headers.host,
          origin: req.headers.origin,
          fetchSite: req.headers["sec-fetch-site"] as string | undefined,
          contentType: req.headers["content-type"],
        },
        port,
      );
      if (!verdict.ok) {
        res.writeHead(verdict.status).end(verdict.reason);
        return;
      }
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      if (!(await routes.handle(req, res, url.pathname))) res.writeHead(404).end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await routes.close();
    await new Promise((resolve) => server.close(resolve));
  });

  it("admits a surface onto the event stream and rejects unknown or invalid ones", async () => {
    const catalog = JSON.parse(readFileSync(new URL("../../sdk/catalog.json", import.meta.url), "utf8")) as {
      catalogVersion: string;
      components: Record<string, unknown>;
    };
    expect(catalog.catalogVersion).toBe("0.9.1");
    expect(catalog.components).toHaveProperty("Button");
    expect(catalog.components).toHaveProperty("Approval");

    const frames: string[] = [];
    const stream = await new Promise<IncomingMessage>((resolve) => {
      httpRequest({ host: "127.0.0.1", port, path: "/runner/events" }, resolve).end();
    });
    stream.on("data", (chunk: Buffer) => frames.push(chunk.toString()));

    expect((await call(port, "POST", "/runner/start", { agent: "holding" })).status).toBe(200);
    holding.emit(valid);
    holding.emit(unknown);
    holding.emit(invalid);
    await routes.runner?.settled();
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(routes.runner?.session.surfaces.map((surface) => surface.surfaceId)).toEqual(["board"]);
    expect(routes.runner?.rejected).toBe(2);
    const names = frames
      .join("")
      .split("\n\n")
      .filter(Boolean)
      .map(
        (frame) =>
          JSON.parse(frame.replace(/^data: /, "")) as { type: string; name?: string; value?: { surfaceId?: string } },
      );
    expect(
      names.some(
        (event) => event.type === "CUSTOM" && event.name === "a2ui_surface" && event.value?.surfaceId === "board",
      ),
    ).toBe(true);
    expect(names.some((event) => event.type === "CUSTOM" && event.value?.surfaceId === "unknown")).toBe(false);
    stream.destroy();
  });

  it("routes an op, a confirm, a reply, an open, an answer, a bad input, and a missing node", async () => {
    const op = await call(port, "POST", "/runner/action", {
      surfaceId: "board",
      action: { event: { name: "pick", context: { appType: "website" } } },
    });
    expect(op.status).toBe(200);
    expect(JSON.parse(op.body)).toEqual({ kind: "op", call: { name: "pick", input: { appType: "website" } } });

    const held = JSON.parse(
      (await call(port, "POST", "/runner/action", { surfaceId: "board", action: { event: { name: "hand_off" } } }))
        .body,
    );
    expect(held.kind).toBe("confirm");
    expect(held.call).toEqual({ name: "hand_off", input: {} });

    const reply = JSON.parse(
      (
        await call(port, "POST", "/runner/action", {
          surfaceId: "board",
          action: { event: { name: "save_draft", context: { sheet: "app" } } },
        })
      ).body,
    );
    expect(reply).toEqual({ kind: "reply", name: "save_draft", context: { sheet: "app" } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(holding.prompts).toEqual([replyPrompt("save_draft", { sheet: "app" })]);

    expect(
      JSON.parse(
        (
          await call(port, "POST", "/runner/action", {
            surfaceId: "board",
            action: { event: { name: "open_artifact" } },
          })
        ).body,
      ),
    ).toEqual({ kind: "open" });
    expect(holding.prompts).toHaveLength(1);

    expect(
      JSON.parse(
        (
          await call(port, "POST", "/runner/action", {
            surfaceId: "board",
            action: { event: { name: "approve", context: { requestId: "perm-9", allow: false } } },
          })
        ).body,
      ),
    ).toEqual({
      kind: "answer",
    });
    holding.emit({ type: "APPROVAL_REQUEST", requestId: "perm-9", kind: "write", title: "Write cache.ts", detail: "" });
    await routes.runner?.settled();
    expect((await call(port, "POST", "/runner/answer", { requestId: "perm-9", allow: false })).status).toBe(200);
    expect(routes.runner?.session.approvals[0]).toMatchObject({ state: "declined", by: "person" });

    const bad = JSON.parse(
      (
        await call(port, "POST", "/runner/action", {
          surfaceId: "board",
          action: { event: { name: "pick", context: { appType: "nope" } } },
        })
      ).body,
    );
    expect(bad).toEqual({ kind: "rejected", reason: "Invalid input for pick" });
    const missing = JSON.parse(
      (
        await call(port, "POST", "/runner/action", {
          surfaceId: "board",
          action: { event: { name: "not_on_the_surface" } },
        })
      ).body,
    );
    expect(missing.kind).toBe("rejected");
  });

  it("rejects a non-JSON body and an oversized body before routing, and refuses a cross-site write", async () => {
    const before = holding.prompts.length;
    const junk = await raw(port, "POST", "/runner/action", Buffer.from("<<<"));
    expect(junk.status).toBe(400);
    expect(JSON.parse(junk.body)).toEqual({ kind: "rejected", reason: "Payload is not JSON." });
    const oversized = await raw(port, "POST", "/runner/action", Buffer.alloc(ADMIT_BYTE_CAP + 1, 0x20));
    expect(oversized.status).toBe(400);
    expect(JSON.parse(oversized.body).kind).toBe("rejected");
    expect(holding.prompts).toHaveLength(before);
    const foreign = await call(
      port,
      "POST",
      "/runner/action",
      { surfaceId: "board", action: { event: { name: "pick", context: { appType: "website" } } } },
      {
        origin: "https://evil.example",
        "content-type": "text/plain",
      },
    );
    expect(foreign.status).toBe(403);
  });
});
