import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { ObservedChange } from "@/ui";
import {
  attachHumanEditBridge,
  flushHumanEdits,
  setRunnerSessionActive,
  type HumanEditBridge,
  type HumanUiChange,
} from "./agent-bridge";

type Listener = (change: ObservedChange) => void;

function fakeAgent() {
  let listener: Listener | undefined;
  return {
    subscribe(next: Listener) {
      listener = next;
      return () => {
        if (listener === next) listener = undefined;
      };
    },
    emit(change: ObservedChange) {
      listener?.(change);
    },
  };
}

function humanChange(value: string, extras: Partial<ObservedChange> = {}): ObservedChange {
  return {
    ref: extras.ref ?? "note",
    component: extras.component ?? "input",
    id: extras.id ?? extras.ref ?? "note",
    key: extras.key ?? "value",
    previous: extras.previous ?? "",
    value,
    reason: extras.reason ?? "input",
    source: extras.source ?? "keyboard",
    ...(extras.label ? { label: extras.label } : {}),
  };
}

function jsonResponse(ok: boolean, status = ok ? 200 : 500): Response {
  return new Response(JSON.stringify({ ok }), { status });
}

function changesFromInit(init?: RequestInit): HumanUiChange[] {
  const rawBody = typeof init?.body === "string" ? init.body : "{}";
  return (JSON.parse(rawBody) as { changes: HumanUiChange[] }).changes;
}

function deliveredValues(sent: HumanUiChange[][]): string[] {
  return sent.flatMap((batch) => batch.map((change) => String(change.value)));
}

async function waitFor(predicate: () => boolean, timeoutMs = 1_000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("timed out waiting for bridge condition");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

describe("human edit bridge propagation", () => {
  const bridges: HumanEditBridge[] = [];

  afterEach(() => {
    while (bridges.length > 0) bridges.pop()?.stop();
    vi.restoreAllMocks();
  });

  function attach(options: Parameters<typeof attachHumanEditBridge>[1] = {}) {
    const agent = fakeAgent();
    const bridge = attachHumanEditBridge(agent, {
      debounceMs: 0,
      initialSessionActive: true,
      ...options,
    });
    bridges.push(bridge);
    return { agent, bridge };
  }

  it("includes a later edit in the same flush when it arrives during an in-flight send", async () => {
    const sent: HumanUiChange[][] = [];
    let releaseFirst: (() => void) | undefined;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let posts = 0;
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      posts += 1;
      sent.push(changesFromInit(init));
      if (posts === 1) await firstGate;
      return jsonResponse(true);
    });

    const { agent, bridge } = attach({ fetchImpl: fetchImpl as typeof fetch });
    agent.emit(humanChange("first"));
    await waitFor(() => posts === 1);

    agent.emit(humanChange("second"));
    const flushed = bridge.flush();
    releaseFirst?.();
    await flushed;
    expect(deliveredValues(sent)).toEqual(["first", "second"]);
    expect(bridge.pending()).toHaveLength(0);
  });

  it("retries a failed send instead of dropping the edit", async () => {
    const sent: HumanUiChange[][] = [];
    let posts = 0;
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      posts += 1;
      const changes = changesFromInit(init);
      if (posts === 1) return jsonResponse(false, 503);
      sent.push(changes);
      return jsonResponse(true);
    });

    const { agent, bridge } = attach({ fetchImpl: fetchImpl as typeof fetch });
    agent.emit(humanChange("keep-me"));
    await bridge.flush();
    await waitFor(() => deliveredValues(sent).includes("keep-me"));
    expect(posts).toBeGreaterThanOrEqual(2);
    expect(deliveredValues(sent)).toEqual(["keep-me"]);
    expect(bridge.pending()).toHaveLength(0);
  });

  it("keeps unsent edits across a session reconnect and delivers them after reactivation", async () => {
    const sent: HumanUiChange[][] = [];
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      sent.push(changesFromInit(init));
      return jsonResponse(true);
    });

    const { agent, bridge } = attach({
      fetchImpl: fetchImpl as typeof fetch,
      initialSessionActive: false,
      debounceMs: 0,
    });
    agent.emit(humanChange("queued-offline"));
    expect(bridge.pending().map((change) => change.value)).toEqual(["queued-offline"]);
    expect(await bridge.flush()).toBe(false);
    expect(sent).toHaveLength(0);

    bridge.setSessionActive(true);
    await waitFor(() => sent.length > 0);
    expect(deliveredValues(sent)).toEqual(["queued-offline"]);

    bridge.setSessionActive(false);
    agent.emit(humanChange("during-drop"));
    expect(await bridge.flush()).toBe(false);
    expect(bridge.pending().map((change) => change.value)).toEqual(["during-drop"]);

    setRunnerSessionActive(true);
    await waitFor(() => deliveredValues(sent).includes("during-drop"));
    expect(deliveredValues(sent)).toEqual(["queued-offline", "during-drop"]);
  });

  it("does not echo agent-originated edits", async () => {
    const sent: HumanUiChange[][] = [];
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      sent.push(changesFromInit(init));
      return jsonResponse(true);
    });
    const { agent, bridge } = attach({ fetchImpl: fetchImpl as typeof fetch });
    agent.emit(humanChange("from-agent", { source: "agent" }));
    expect(await bridge.flush()).toBe(false);
    expect(sent).toHaveLength(0);
    expect(bridge.pending()).toHaveLength(0);
  });

  it("flushHumanEdits waits for the active bridge barrier", async () => {
    const sent: HumanUiChange[][] = [];
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      sent.push(changesFromInit(init));
      await gate;
      return jsonResponse(true);
    });
    const { agent } = attach({ fetchImpl: fetchImpl as typeof fetch });
    agent.emit(humanChange("barrier"));
    const pendingFlush = flushHumanEdits();
    let settled = false;
    void pendingFlush.then(() => {
      settled = true;
    });
    await waitFor(() => sent.length === 1);
    expect(settled).toBe(false);
    release?.();
    await pendingFlush;
    expect(deliveredValues(sent)).toEqual(["barrier"]);
    expect(settled).toBe(true);
  });

  it("property: rapid edits, overlapping sends, failed posts, and reconnects still deliver every human edit", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.stringMatching(/^[a-z]{1,8}$/), { minLength: 1, maxLength: 10 }),
        fc.array(fc.boolean(), { minLength: 0, maxLength: 4 }),
        fc.boolean(),
        fc.nat({ max: 3 }),
        async (values, failPlan, reconnect, overlapAt) => {
          const sent: HumanUiChange[][] = [];
          let posts = 0;
          let hold: Promise<void> | undefined;
          let releaseHold: (() => void) | undefined;
          const fetchImpl = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
            posts += 1;
            const changes = changesFromInit(init);
            if (hold) await hold;
            const shouldFail = failPlan[posts - 1] === true;
            if (shouldFail) return jsonResponse(false, 503);
            sent.push(changes);
            return jsonResponse(true);
          });

          const agent = fakeAgent();
          const bridge = attachHumanEditBridge(agent, {
            debounceMs: 0,
            fetchImpl: fetchImpl as typeof fetch,
            initialSessionActive: true,
          });
          bridges.push(bridge);

          try {
            for (const [index, value] of values.entries()) {
              if (index === overlapAt) {
                hold = new Promise<void>((resolve) => {
                  releaseHold = resolve;
                });
              }
              agent.emit(humanChange(value, { ref: `f${index}` }));
              if (index === overlapAt) {
                await waitFor(() => posts > 0);
                releaseHold?.();
                hold = undefined;
              }
            }

            if (reconnect) {
              bridge.setSessionActive(false);
              agent.emit(humanChange("reconnect", { ref: "reconnect" }));
              bridge.setSessionActive(true);
            }

            await bridge.flush();
            await waitFor(() => bridge.pending().length === 0, 2_000);

            const expected = reconnect ? [...values, "reconnect"] : values;
            expect(deliveredValues(sent)).toEqual(expected);
            expect(bridge.pending()).toHaveLength(0);
          } finally {
            bridge.stop();
          }
        },
      ),
      { numRuns: 40, seed: 212 },
    );
  });
});
