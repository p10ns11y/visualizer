// Fetch, cache and prefetch server-rendered stage slots. The current stage loads at high priority; the stages
// the flow can move to next load at low priority when the browser is idle, so a stage change usually paints
// from cache. Each load leaves a performance measure named `stage:<stage>:<component>:<priority>`.
import { prefetchQueue, type PrefetchItem, type StageId } from "@p10ns11y/sdk";

export type StageHtml = { html: string; source: "agent" | "default"; version: number; renderMs: number };

const cache = new Map<string, Promise<StageHtml | null>>();
const listeners = new Set<() => void>();
let version = -1;
let events: EventSource | null = null;
let users = 0;

const keyOf = (stage: StageId, component: string) => `${stage}|${component}`;

export function loadStage(stage: StageId, component: string, priority: "high" | "low"): Promise<StageHtml | null> {
  const key = keyOf(stage, component);
  const hit = cache.get(key);
  if (hit) return hit;
  const mark = `stage:${stage}:${component}:${priority}`;
  const started = performance.now();
  const params = new URLSearchParams({ stage, component });
  const pending = fetch(`/runner/stage/render?${params}`, { priority, headers: { accept: "application/json" } })
    .then(async (response) => {
      if (!response.ok) return null;
      const body = (await response.json()) as StageHtml;
      performance.measure(mark, { start: started, end: performance.now() });
      return body;
    })
    .catch(() => null);
  cache.set(key, pending);
  // A failed load must not stick: the next stage visit tries again.
  void pending.then((value) => {
    if (value === null) cache.delete(key);
  });
  return pending;
}

function idle(run: () => void): void {
  if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 1500 });
  else setTimeout(run, 200);
}

/** Load the current stage now and queue the reachable stages for idle time. Returns the high-priority loads. */
export function warmStage(stage: StageId, width: number): Promise<StageHtml | null>[] {
  const queue: PrefetchItem[] = prefetchQueue(stage, width);
  const now = queue
    .filter((item) => item.priority === "high")
    .map((item) => loadStage(item.stage, item.component, "high"));
  const later = queue.filter((item) => item.priority === "low");
  if (later.length > 0) idle(() => later.forEach((item) => void loadStage(item.stage, item.component, "low")));
  return now;
}

/** Watch the runner's spec version; an agent writing a spec clears the cache so every slot re-renders. */
export function watchStageVersion(onChange: () => void): () => void {
  listeners.add(onChange);
  users += 1;
  if (!events && typeof EventSource === "function") {
    events = new EventSource("/runner/stage/events");
    events.onmessage = (message) => {
      const next = (JSON.parse(String(message.data)) as { version?: number }).version ?? 0;
      if (version >= 0 && next !== version) {
        cache.clear();
        for (const listener of listeners) listener();
      }
      version = next;
    };
  }
  return () => {
    listeners.delete(onChange);
    users -= 1;
    if (users === 0) {
      events?.close();
      events = null;
      version = -1;
    }
  };
}

export function resetStageCache(): void {
  cache.clear();
}
