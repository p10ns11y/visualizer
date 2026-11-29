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

export function trackAgentAct<T>(run: () => Promise<T>): Promise<T> {
  const hit: { node: Element | null } = { node: null };
  const listen = (event: Event) => {
    if (event.target instanceof Element) hit.node = event.target;
  };
  document.addEventListener("click", listen, true);
  document.documentElement.dataset.changeSource = "agent";
  document.documentElement.dataset.agentPace = "on";
  return Promise.resolve()
    .then(run)
    .then((result) => {
      if (accepted(result) && hit.node !== null) markTouch(hit.node, readLayer(), later);
      return result;
    })
    .finally(() => {
      document.removeEventListener("click", listen, true);
      later(() => {
        delete document.documentElement.dataset.changeSource;
        delete document.documentElement.dataset.agentPace;
      });
    });
}

export function watchAgentActs(layer: () => HTMLElement | null): () => void {
  readLayer = layer;
  const original = agent.act.bind(agent);
  agent.act = (input) => trackAgentAct(() => original(input));
  return () => {
    agent.act = original;
    if (readLayer === layer) readLayer = () => null;
    for (const id of timers) window.clearTimeout(id);
    timers.clear();
  };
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
