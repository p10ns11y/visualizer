import { screenSnapshotKeys } from "@visualizer/core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allowComponentAction, askMarkName, boardMarkName, handoffMarkName, stageMarkName } from "./allow.js";
import { agent, connectModelContext } from "./agent.js";
import { App } from "./App.js";
import { clearBursts } from "./motion/burst.js";

type RegisteredTool = {
  name: string;
  execute: (input: object) => Promise<unknown>;
};

function installHost() {
  const tools = new Map<string, RegisteredTool>();
  const registerTool = vi.fn(async (tool: RegisteredTool) => {
    tools.set(tool.name, tool);
  });
  Object.assign(document, { modelContext: { registerTool } });
  return { tools, registerTool };
}

function clearHost() {
  delete (document as { modelContext?: unknown }).modelContext;
}

function liveStage(components: readonly { component: string; offPage?: boolean; stage?: unknown }[]) {
  return components.find((item) => item.component === stageMarkName && item.offPage !== true);
}

function liveAsk(
  components: readonly { component: string; offPage?: boolean; answers?: unknown; gaps?: unknown }[],
) {
  return components.find((item) => item.component === askMarkName && item.offPage !== true);
}

function liveBoard(
  components: readonly { component: string; offPage?: boolean; design?: unknown; tools?: unknown }[],
) {
  return components.find((item) => item.component === boardMarkName && item.offPage !== true);
}

function choose(name: string) {
  const label = [...document.querySelectorAll("[data-choice]")].find(
    (item) => item.closest("label")?.textContent?.trim() === name,
  );
  const nested = label?.querySelector("[role='radio'], button");
  const target = label?.getAttribute("role") === "radio" ? label : nested;
  if (!(target instanceof HTMLElement)) throw new Error(`Missing ${name}`);
  target.click();
}

describe("component allow", () => {
  it("accepts component actions and refuses the stage mark", () => {
    expect(allowComponentAction({ component: "button", action: "press" })).toBe(true);
    expect(allowComponentAction({ component: "collapsible", action: "setOpen" })).toBe(true);
    expect(allowComponentAction({ component: "button", action: "START" })).toBe(false);
    expect(allowComponentAction({ component: stageMarkName, action: "setStage" })).toBe(false);
    expect(allowComponentAction({ component: stageMarkName, action: "press" })).toBe(false);
    expect(allowComponentAction({ component: askMarkName, action: "press" })).toBe(false);
    expect(allowComponentAction({ component: "wire-board", action: "nudge" })).toBe(true);
    expect(allowComponentAction({ component: "wire-board", action: "open" })).toBe(true);
    expect(allowComponentAction({ component: "wire-board", action: "select" })).toBe(true);
    expect(allowComponentAction({ component: "toggle", action: "setPressed" })).toBe(true);
    expect(allowComponentAction({ component: "gap-card", action: "settle" })).toBe(true);
    expect(allowComponentAction({ component: handoffMarkName, action: "press" })).toBe(false);
    expect(allowComponentAction({ component: handoffMarkName, action: "settle" })).toBe(false);
    expect(allowComponentAction({ component: handoffMarkName, action: "nudge" })).toBe(false);
    expect(allowComponentAction({ component: boardMarkName, action: "settle" })).toBe(false);
    expect(allowComponentAction({ component: boardMarkName, action: "nudge" })).toBe(false);
    expect(allowComponentAction({ component: boardMarkName, action: "setPressed" })).toBe(false);
  });
});

describe("bridge", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    clearHost();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    host.remove();
    clearHost();
  });

  function render() {
    act(() => {
      root.render(<App />);
    });
  }

  it("reads stage from the bridge when registerTool is missing", async () => {
    const release = connectModelContext({});
    expect(release()).toBeUndefined();
    render();
    const listed = agent.snapshot();
    expect(liveStage(listed)?.stage).toBe("asking");
    expect(liveAsk(listed)?.answers).toBe("");
    expect(liveAsk(listed)?.gaps).toBe("");
    const found = await agent.query({ kind: askMarkName });
    expect(Array.isArray(found)).toBe(true);
    if (!Array.isArray(found)) return;
    expect(liveAsk(found)?.answers).toBe("");
    expect(liveAsk(found)?.gaps).toBe("");
    act(() => {
      choose("Website");
    });
    expect(liveAsk(agent.snapshot())?.answers).toBe("what=website");
    expect(liveAsk(agent.snapshot())?.gaps).toBe("hosting");
    const pressed = await agent.act({
      steps: [{ ref: "Read", action: "press" }],
    });
    expect(pressed.ok).toBe(true);
    expect(liveStage(agent.snapshot())?.stage).toBe("asking");
    expect(liveAsk(agent.snapshot())?.gaps).toBe("hosting");
    const refused = await agent.act({
      steps: [{ ref: "asking", action: "setStage", args: ["done"] }],
    });
    expect(refused.ok).toBe(false);
    expect(liveStage(agent.snapshot())?.stage).toBe("asking");
    expect(document.querySelector("[data-stage]")?.getAttribute("data-stage")).toBe("asking");
  });

  it("registers snapshot, act, and query when registerTool exists", async () => {
    const { tools, registerTool } = installHost();
    render();
    expect(registerTool).toHaveBeenCalledTimes(3);
    expect([...tools.keys()].sort()).toEqual(["act", "query", "snapshot"]);
    act(() => {
      choose("Users");
    });
    agent.snapshot();
    const listed = await tools.get("snapshot")?.execute({});
    expect(liveStage(listed as { component: string; stage?: unknown }[])?.stage).toBe("asking");
    expect(liveAsk(listed as { component: string; answers?: unknown; gaps?: unknown }[])?.answers).toBe(
      "who=users",
    );
    expect(liveAsk(listed as { component: string; answers?: unknown; gaps?: unknown }[])?.gaps).toBe(
      "auth",
    );
    expect(listed).toEqual(agent.snapshot());
    const refused = await tools.get("act")?.execute({
      steps: [{ ref: "asking", action: "setStage", args: ["done"] }],
    });
    expect(refused).toMatchObject({ ok: false });
    expect(document.querySelector("[data-stage-mark]")?.getAttribute("data-stage-mark")).toBe("asking");
  });

  it("reads design and tool choices, and edits through component actions", async () => {
    render();
    act(() => {
      choose("Website");
    });
    await act(async () => {
      [...document.querySelectorAll("button")].find((item) => item.textContent === "Start")?.click();
    });
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    expect(liveBoard(agent.snapshot())?.design).toBe("selected=;places=;pages=;reading=");
    expect(liveBoard(agent.snapshot())?.tools).toBe("");
    let moved: { ok: boolean } | undefined;
    await act(async () => {
      moved = await agent.act({
        steps: [{ ref: "Wireframe", action: "nudge", args: ["website-2"] }],
      });
    });
    expect(moved?.ok).toBe(true);
    expect(String(liveBoard(agent.snapshot())?.design)).toContain("website-2@");
    expect(document.querySelector("[data-gap='layout']")).not.toBeNull();
    expect(document.querySelectorAll("[data-log] li")).toHaveLength(2);
    let opened: { ok: boolean } | undefined;
    await act(async () => {
      opened = await agent.act({
        steps: [{ ref: "Wireframe", action: "open", args: ["website-2"] }],
      });
    });
    expect(opened?.ok).toBe(true);
    expect(String(liveBoard(agent.snapshot())?.design)).toContain("pages=website-2");
    expect(document.querySelector("[data-page]")?.getAttribute("data-page")).toBe("website-2");
    expect(document.querySelector("[data-gap='route']")).not.toBeNull();
    let settled: { ok: boolean } | undefined;
    await act(async () => {
      settled = await agent.act({
        steps: [{ ref: "Route", action: "settle" }],
      });
    });
    expect(settled?.ok).toBe(true);
    expect(document.querySelector("[data-gap='route']")?.getAttribute("data-settled")).toBe("true");
    const refused = await agent.act({
      steps: [{ ref: "editing", action: "setStage", args: ["done"] }],
    });
    expect(refused.ok).toBe(false);
    expect(document.querySelector("[data-stage]")?.getAttribute("data-stage")).toBe("editing");
    await act(async () => {
      [...document.querySelectorAll("button")].find((item) => item.textContent === "Back")?.click();
    });
    await act(async () => {
      [...document.querySelectorAll("button")].find((item) => item.textContent === "Start")?.click();
    });
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    let picked: { ok: boolean } | undefined;
    await act(async () => {
      picked = await agent.act({
        steps: [{ ref: "TypeScript", action: "setPressed", args: [true] }],
      });
    });
    expect(picked?.ok).toBe(true);
    expect(liveBoard(agent.snapshot())?.tools).toBe("typescript");
    expect(document.querySelector("[data-stage]")?.getAttribute("data-stage")).toBe("choosingTools");
    expect(document.querySelectorAll("[data-log] li")).toHaveLength(4);
  });

  it("stamps the screen snapshot, the log actor, and the agent chip", async () => {
    const animations: Animation[] = [];
    HTMLElement.prototype.animate = function animate() {
      const animation = {
        finished: new Promise<Animation>(() => undefined),
        cancel() {
          return undefined;
        },
      } as Animation;
      animations.push(animation);
      return animation;
    };
    render();
    const raw = document.querySelector("[data-screen-snapshot]")?.getAttribute("data-screen-snapshot") ?? "";
    const snap = JSON.parse(raw) as Record<string, unknown>;
    expect(Object.keys(snap).sort()).toEqual([...screenSnapshotKeys].sort());
    expect(snap.lastChange).toEqual({ source: "human" });
    const actFlag = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    actFlag.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      await agent.act({
        steps: [{ ref: "What are you making?", action: "setValue", args: ["website"] }],
      });
    } finally {
      actFlag.IS_REACT_ACT_ENVIRONMENT = true;
    }
    await act(async () => {
      await agent.act({ steps: [{ ref: "Start", action: "press" }] });
    });
    expect(document.querySelector("[data-agent-touch='true']")).not.toBeNull();
    expect(document.querySelector("[data-gem-chip='aquamarine']")).not.toBeNull();
    expect(document.querySelector("[data-event='START']")?.getAttribute("data-actor")).toBe("agent");
    expect([...document.querySelectorAll("[data-log] li")].every((item) => item.getAttribute("data-actor") === "agent")).toBe(
      true,
    );
    const next = JSON.parse(
      document.querySelector("[data-screen-snapshot]")?.getAttribute("data-screen-snapshot") ?? "{}",
    ) as { lastChange?: { source?: string }; log?: { actor?: string }[] };
    expect(next.lastChange?.source).toBe("agent");
    expect(next.log?.every((entry) => entry.actor === "agent")).toBe(true);
    expect(animations.length).toBeGreaterThan(0);
  });

  it("stamps agent pace when the registered act tool runs", async () => {
    const { tools } = installHost();
    HTMLElement.prototype.animate = function animate() {
      return {
        finished: new Promise<Animation>(() => undefined),
        cancel() {
          return undefined;
        },
      } as Animation;
    };
    render();
    choose("Website");
    let pressed: { ok?: boolean } | undefined;
    await act(async () => {
      pressed = (await tools.get("act")?.execute({
        steps: [{ ref: "Start", action: "press" }],
      })) as { ok?: boolean } | undefined;
    });
    expect(pressed?.ok).toBe(true);
    expect(document.documentElement.dataset.changeSource).toBe("agent");
    expect(document.documentElement.dataset.agentPace).toBe("on");
    expect(document.querySelector("[data-agent-touch='true']")).not.toBeNull();
  });

  it("marks select and settle from the registered act tool", async () => {
    const { tools } = installHost();
    HTMLElement.prototype.animate = function animate() {
      return {
        finished: new Promise<Animation>(() => undefined),
        cancel() {
          return undefined;
        },
      } as Animation;
    };
    render();
    act(() => {
      choose("Website");
    });
    await act(async () => {
      [...document.querySelectorAll("button")].find((item) => item.textContent === "Start")?.click();
    });
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    clearBursts();
    let selected: { ok?: boolean } | undefined;
    await act(async () => {
      selected = (await tools.get("act")?.execute({
        steps: [{ ref: "Wireframe", action: "select", args: ["website-2"] }],
      })) as { ok?: boolean } | undefined;
    });
    expect(selected?.ok).toBe(true);
    expect(document.querySelector("[data-element='website-2']")?.getAttribute("data-agent-touch")).toBe("true");
    expect(document.documentElement.dataset.agentPace).toBe("on");
    expect(document.querySelector("[data-gem-chip='aquamarine']")).not.toBeNull();
    await act(async () => {
      await tools.get("act")?.execute({
        steps: [{ ref: "Wireframe", action: "open", args: ["website-2"] }],
      });
    });
    clearBursts();
    document.querySelector("[data-gem-chip='aquamarine']")?.remove();
    const wire = document.querySelector("[data-element='website-2']");
    if (wire instanceof HTMLElement) delete wire.dataset.agentTouch;
    let settled: { ok?: boolean } | undefined;
    await act(async () => {
      settled = (await tools.get("act")?.execute({
        steps: [{ ref: "Route", action: "settle" }],
      })) as { ok?: boolean } | undefined;
    });
    expect(settled?.ok).toBe(true);
    expect(document.querySelector("[data-gap='route']")?.getAttribute("data-settled")).toBe("true");
    expect(document.querySelector("[data-gap='route']")?.getAttribute("data-agent-touch")).toBe("true");
    expect(document.documentElement.dataset.agentPace).toBe("on");
    expect(document.querySelector("[data-gem-chip='aquamarine']")).not.toBeNull();
  });

  it("marks a question chip select and a hosting settle from the registered act tool", async () => {
    const { tools } = installHost();
    HTMLElement.prototype.animate = function animate() {
      return {
        finished: new Promise<Animation>(() => undefined),
        cancel() {
          return undefined;
        },
      } as Animation;
    };
    render();
    let selected: { ok?: boolean } | undefined;
    const actFlag = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    actFlag.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      selected = (await tools.get("act")?.execute({
        steps: [{ ref: "What are you making?", action: "setValue", args: ["website"] }],
      })) as { ok?: boolean } | undefined;
    } finally {
      actFlag.IS_REACT_ACT_ENVIRONMENT = true;
    }
    await act(async () => undefined);
    expect(selected?.ok).toBe(true);
    expect(document.querySelector("[data-choice='website']")?.getAttribute("data-agent-touch")).toBe("true");
    expect(document.querySelector("[data-choice='website']")?.getAttribute("data-selected")).toBe("true");
    let settled: { ok?: boolean } | undefined;
    await act(async () => {
      settled = (await tools.get("act")?.execute({
        steps: [{ ref: "Hosting", action: "settle" }],
      })) as { ok?: boolean } | undefined;
    });
    expect(settled?.ok).toBe(true);
    const card = document.querySelector("[data-gap='hosting']");
    expect(card?.getAttribute("data-settled")).toBe("true");
    expect(card?.getAttribute("data-agent-touch")).toBe("true");
    expect(card?.textContent).toContain("Settled");
  });

  it("attributes a change inside 760 ms to the agent and one after it to the human", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const { tools } = installHost();
      render();
      choose("Website");
      let pressed: { ok?: boolean } | undefined;
      await act(async () => {
        pressed = (await tools.get("act")?.execute({
          steps: [{ ref: "Start", action: "press" }],
        })) as { ok?: boolean } | undefined;
      });
      expect(pressed?.ok).toBe(true);
      expect(document.querySelector("[data-event='START']")?.getAttribute("data-actor")).toBe("agent");
      await act(async () => {
        [...document.querySelectorAll("button")].find((item) => item.textContent === "Pause")?.click();
      });
      expect(document.querySelector("[data-event='PAUSE']")?.getAttribute("data-actor")).toBe("agent");
      await act(async () => {
        await vi.advanceTimersByTimeAsync(760);
      });
      expect(document.documentElement.dataset.changeSource).toBeUndefined();
      await act(async () => {
        [...document.querySelectorAll("button")].find((item) => item.textContent === "Stop")?.click();
      });
      expect(document.querySelector("[data-event='STOP']")?.getAttribute("data-actor")).toBe("human");
    } finally {
      vi.useRealTimers();
    }
  });
});
