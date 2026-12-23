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

export function attachHumanEditBridge(agent: AgentSubscriber, options: HumanEditBridgeOptions = {}): HumanEditBridge {
  const endpoint = options.endpoint ?? DEFAULT_ENDPOINT;
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const maxQueue = options.maxQueue ?? DEFAULT_MAX_QUEUE;
  const fetchFn = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);

  let sessionActive = options.initialSessionActive ?? pendingSessionActive;
  let queue: HumanUiChange[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  let flushing = false;

  const clearTimer = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  const flush = async (): Promise<boolean> => {
    clearTimer();
    if (!sessionActive || queue.length === 0 || flushing || !fetchFn) return false;
    const batch = queue;
    queue = [];
    flushing = true;
    try {
      const res = await fetchFn(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ changes: batch }),
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      flushing = false;
      if (sessionActive && queue.length > 0 && timer === undefined) {
        timer = setTimeout(() => {
          timer = undefined;
          void flush();
        }, debounceMs);
      }
    }
  };

  const scheduleFlush = () => {
    if (!sessionActive) return;
    if (debounceMs <= 0) {
      void flush();
      return;
    }
    clearTimer();
    timer = setTimeout(() => {
      timer = undefined;
      void flush();
    }, debounceMs);
  };

  const unsubscribe = agent.subscribe((change) => {
    if (change.source === "agent") return;
    const entry = normalizeChange(change);
    queue.push(entry);
    if (queue.length > maxQueue) {
      queue.splice(0, queue.length - maxQueue);
    }
    scheduleFlush();
  });

  const bridge: HumanEditBridge = {
    stop() {
      clearTimer();
      unsubscribe();
      queue = [];
      if (activeBridge === bridge) activeBridge = null;
    },
    flush,
    pending: () => [...queue],
    setSessionActive(active: boolean) {
      const wasActive = sessionActive;
      sessionActive = active;
      if (!active) {
        clearTimer();
        if (wasActive) queue = [];
        return;
      }
      if (queue.length > 0) scheduleFlush();
    },
    isSessionActive: () => sessionActive,
  };

  activeBridge = bridge;
  return bridge;
}
