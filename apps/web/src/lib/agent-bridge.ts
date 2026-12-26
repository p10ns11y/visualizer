import type { ObservedChange } from "@/ui";

export type HumanUiChange = {
  ref: string;
  component: string;
  label?: string;
  key: string;
  previous: unknown;
  value: unknown;
  reason: string;
  source: string;
};

export type HumanEditBridgeOptions = {
  endpoint?: string;
  debounceMs?: number;
  maxQueue?: number;
  fetchImpl?: typeof fetch;
  initialSessionActive?: boolean;
};

export type HumanEditBridge = {
  stop: () => void;
  flush: () => Promise<boolean>;
  pending: () => readonly HumanUiChange[];
  setSessionActive: (active: boolean) => void;
  isSessionActive: () => boolean;
};

type AgentSubscriber = {
  subscribe: (listener: (change: ObservedChange) => void) => () => void;
};

const DEFAULT_ENDPOINT = "/runner/ui-changes";
const DEFAULT_DEBOUNCE_MS = 150;
const DEFAULT_MAX_QUEUE = 50;
const MIN_RETRY_MS = 20;
const MAX_RETRY_MS = 2_000;
const MAX_FLUSH_ATTEMPTS = 4;

let activeBridge: HumanEditBridge | null = null;
let pendingSessionActive = false;

export function setRunnerSessionActive(active: boolean): void {
  pendingSessionActive = active;
  activeBridge?.setSessionActive(active);
}

export function flushHumanEdits(): Promise<boolean> {
  return activeBridge ? activeBridge.flush() : Promise.resolve(false);
}

function normalizeChange(change: ObservedChange): HumanUiChange {
  const entry: HumanUiChange = {
    ref: change.ref,
    component: change.component,
    key: change.key,
    previous: change.previous,
    value: change.value,
    reason: change.reason,
    source: change.source,
  };
  if (change.label) entry.label = change.label;
  return entry;
}

function trimQueue(queue: HumanUiChange[], maxQueue: number): HumanUiChange[] {
  if (queue.length <= maxQueue) return queue;
  return queue.slice(queue.length - maxQueue);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function attachHumanEditBridge(agent: AgentSubscriber, options: HumanEditBridgeOptions = {}): HumanEditBridge {
  const endpoint = options.endpoint ?? DEFAULT_ENDPOINT;
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const maxQueue = options.maxQueue ?? DEFAULT_MAX_QUEUE;
  const fetchFn = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);

  let sessionActive = options.initialSessionActive ?? pendingSessionActive;
  let queue: HumanUiChange[] = [];
  let inFlight: HumanUiChange[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let retryAttempt = 0;
  let flushChain: Promise<unknown> = Promise.resolve();

  const clearTimer = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  const retryDelayMs = () => {
    const base = Math.max(debounceMs, MIN_RETRY_MS);
    return Math.min(MAX_RETRY_MS, base * 2 ** Math.max(0, retryAttempt - 1));
  };

  const scheduleFlush = (delayMs: number) => {
    if (stopped || !sessionActive) return;
    clearTimer();
    if (delayMs <= 0) {
      void flush();
      return;
    }
    timer = setTimeout(() => {
      timer = undefined;
      void flush();
    }, delayMs);
  };

  const sendBatch = async (batch: HumanUiChange[]): Promise<boolean> => {
    if (!fetchFn) return false;
    try {
      const res = await fetchFn(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ changes: batch }),
      });
      return res.ok;
    } catch {
      return false;
    }
  };

  const runFlush = async (): Promise<boolean> => {
    clearTimer();
    if (stopped || !sessionActive || !fetchFn) return false;
    if (queue.length === 0) return false;

    let delivered = false;
    let failures = 0;
    while (!stopped && sessionActive && queue.length > 0) {
      const batch = queue;
      queue = [];
      inFlight = batch;
      const ok = await sendBatch(batch);
      inFlight = [];
      if (stopped) return delivered;
      if (!ok) {
        // Keep the failed batch ahead of edits that arrived during the send.
        queue = trimQueue([...batch, ...queue], maxQueue);
        failures += 1;
        retryAttempt += 1;
        if (!sessionActive || failures >= MAX_FLUSH_ATTEMPTS) {
          if (sessionActive) scheduleFlush(retryDelayMs());
          return false;
        }
        await wait(retryDelayMs());
        continue;
      }
      failures = 0;
      retryAttempt = 0;
      delivered = true;
    }
    return delivered;
  };

  const flush = (): Promise<boolean> => {
    const next = flushChain.then(runFlush, runFlush);
    flushChain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  };

  const unsubscribe = agent.subscribe((change) => {
    if (stopped || change.source === "agent") return;
    queue = trimQueue([...queue, normalizeChange(change)], maxQueue);
    if (!sessionActive) return;
    // An in-flight flush drains edits that land while the POST is open.
    if (inFlight.length > 0) return;
    scheduleFlush(debounceMs);
  });

  const bridge: HumanEditBridge = {
    stop() {
      stopped = true;
      clearTimer();
      unsubscribe();
      queue = [];
      inFlight = [];
      if (activeBridge === bridge) activeBridge = null;
    },
    flush,
    pending: () => [...inFlight, ...queue],
    setSessionActive(active: boolean) {
      if (stopped) return;
      sessionActive = active;
      if (!active) {
        clearTimer();
        return;
      }
      if (queue.length > 0) scheduleFlush(debounceMs);
    },
    isSessionActive: () => sessionActive,
  };

  activeBridge = bridge;
  return bridge;
}
