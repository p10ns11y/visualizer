import type { FlowActor } from "@visualizer/core";
import { agent } from "../agent.js";
import { burst, type BurstMoment } from "./burst.js";

const holdMs = 760;
const timers = new Set<number>();
let readLayer: () => HTMLElement | null = () => null;

export function readActor(): FlowActor {
  return document.documentElement.dataset.changeSource === "agent" ? "agent" : "human";
}

function later(fn: () => void): void {
  const id = window.setTimeout(() => {
    timers.delete(id);
    if (typeof document === "undefined") return;
    fn();
  }, holdMs);
  timers.add(id);
}

function accepted(result: unknown): boolean {
  return typeof result === "object" && result !== null && "ok" in result && result.ok === true;
}

export function trackAgentAct<T>(run: () => Promise<T>, input?: unknown, toolName = "act"): Promise<T> {
  const primed = primeTouches(input, toolName);
  document.documentElement.dataset.changeSource = "agent";
  document.documentElement.dataset.agentPace = "on";
  for (const item of primed) markTouch(item.node, readLayer(), later);
  return Promise.resolve()
    .then(run)
    .then((result) => {
      if (!accepted(result)) {
        for (const item of primed) delete item.node.dataset.agentTouch;
        return result;
      }
      for (const item of primeTouches(input, toolName)) markTouch(item.node, readLayer(), later);
      for (const item of primed) holdTouch(item.node, item.parent);
      return result;
    })
    .finally(() => {
      later(() => {
        delete document.documentElement.dataset.changeSource;
        delete document.documentElement.dataset.agentPace;
      });
    });
}

export function watchAgentActs(layer: () => HTMLElement | null): () => void {
  readLayer = layer;
  const original = agent.act.bind(agent);
  agent.act = (input) => trackAgentAct(() => original(input), input, "act");
  return () => {
    agent.act = original;
    if (readLayer === layer) readLayer = () => null;
    for (const id of timers) window.clearTimeout(id);
    timers.clear();
    delete document.documentElement.dataset.changeSource;
    delete document.documentElement.dataset.agentPace;
  };
}

type TouchStep = { action: string; ref: string; args: string[] };

function primeTouches(input: unknown, toolName: string): { node: HTMLElement; parent: Element | null }[] {
  const primed: { node: HTMLElement; parent: Element | null }[] = [];
  for (const step of touchSteps(input, toolName)) {
    const node = touchTarget(step);
    if (node === null || primed.some((item) => item.node === node)) continue;
    primed.push({ node, parent: node.parentElement });
    const list = node.closest(".gaps");
    if (list instanceof HTMLElement && list !== node && !primed.some((item) => item.node === list)) {
      primed.push({ node: list, parent: list.parentElement });
    }
  }
  return primed;
}

function touchSteps(input: unknown, toolName: string): TouchStep[] {
  if (typeof input !== "object" || input === null) return [];
  const record = input as { steps?: unknown };
  const list = Array.isArray(record.steps) ? record.steps : [input];
  const steps: TouchStep[] = [];
  for (const item of list) {
    if (typeof item !== "object" || item === null) continue;
    const row = item as { action?: unknown; ref?: unknown; args?: unknown };
    const named =
      typeof row.action === "string"
        ? row.action === "setValue"
          ? "select"
          : row.action
        : toolName === "select" || toolName === "settle" || toolName === "press"
          ? toolName
          : "";
    if (named !== "select" && named !== "settle" && named !== "press") continue;
    const ref = typeof row.ref === "string" ? row.ref : "";
    const args = Array.isArray(row.args) ? row.args.filter((arg): arg is string => typeof arg === "string") : [];
    steps.push({ action: named, ref, args });
  }
  return steps;
}

function touchTarget(step: TouchStep): HTMLElement | null {
  const key = step.args[0] ?? "";
  if (step.action === "press") return byButton(step.ref) ?? byButton(key);
  if (step.action === "select") {
    return (
      byAttr("data-element", key) ??
      byAttr("data-choice", key) ??
      byLabel("[data-element], [data-choice], [role='radio']", step.ref) ??
      byLabel("[data-element], [data-choice], [role='radio']", key)
    );
  }
  return byAttr("data-gap", key) ?? byLabel("[data-gap]", step.ref) ?? byLabel("[data-gap]", key);
}

function byButton(label: string): HTMLElement | null {
  const folded = label.trim().toLowerCase();
  if (folded === "") return null;
  for (const node of document.querySelectorAll("button")) {
    if (node instanceof HTMLElement && node.textContent?.trim().toLowerCase() === folded) return node;
  }
  return null;
}

function byAttr(name: string, value: string): HTMLElement | null {
  if (value === "") return null;
  const safe = typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(value) : value;
  const node = document.querySelector(`[${name}="${safe}"]`);
  return node instanceof HTMLElement ? node : null;
}

function byLabel(selector: string, label: string): HTMLElement | null {
  const folded = label.trim().toLowerCase();
  if (folded === "") return null;
  for (const node of document.querySelectorAll(selector)) {
    if (!(node instanceof HTMLElement)) continue;
    const aria = node.getAttribute("aria-label")?.trim().toLowerCase() ?? "";
    const title = node.querySelector(".gap-title")?.textContent?.trim().toLowerCase() ?? "";
    const gap = node.getAttribute("data-gap")?.trim().toLowerCase() ?? "";
    const choice = node.getAttribute("data-choice")?.trim().toLowerCase() ?? "";
    const element = node.getAttribute("data-element")?.trim().toLowerCase() ?? "";
    if (aria === folded || title === folded || gap === folded || choice === folded || element === folded) return node;
  }
  return null;
}

function holdTouch(node: HTMLElement, parent: Element | null): void {
  if (node.isConnected) return;
  let host = parent;
  while (host !== null && !host.isConnected) host = host.parentElement;
  if (host instanceof HTMLElement) host.dataset.agentTouch = "true";
}

function markTouch(target: Element, layer: HTMLElement | null, schedule: (fn: () => void) => void): void {
  const host = target.closest("button, [data-slot], [role='radio']");
  const node = host instanceof HTMLElement ? host : target instanceof HTMLElement ? target : null;
  if (node === null) return;
  node.dataset.agentTouch = "true";
  schedule(() => {
    delete node.dataset.agentTouch;
  });
  if (layer === null) return;
  const moment: BurstMoment = "agentTouch";
  burst(layer, node.getBoundingClientRect(), moment);
}
