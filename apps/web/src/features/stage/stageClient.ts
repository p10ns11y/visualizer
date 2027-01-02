import { prefetchQueue, type PrefetchItem, type StageId } from "@p10ns11y/sdk";

const cache = new Map<string, Promise<unknown>>();

function idle(run: () => void): void {
  if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 1500 });
  else setTimeout(run, 200);
}

function loadSlot(item: PrefetchItem): Promise<unknown> {
  const key = `${item.stage}|${item.component}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const started = performance.now();
  const pending = import("../board/QuestionsSidebar").then((mod) => {
    performance.measure(`stage:${item.stage}:${item.component}:${item.priority}`, {
      start: started,
      end: performance.now(),
    });
    return mod;
  });
  cache.set(key, pending);
  return pending;
}

export function warmStage(stage: StageId, width: number): Promise<unknown>[] {
  const queue = prefetchQueue(stage, width);
  const now = queue.filter((item) => item.priority === "high").map((item) => loadSlot(item));
  const later = queue.filter((item) => item.priority === "low");
  if (later.length > 0) idle(() => later.forEach((item) => void loadSlot(item)));
  return now;
}

export function resetStageCache(): void {
  cache.clear();
}
