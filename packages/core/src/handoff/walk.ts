const VOLATILE_KEY = /^(time|date|generated|uuid|random|stamp|version_at|eventLog|stateVersion|exportedAt|stepStack|undoStack|sessionKey|by|seq)$|(time|date|generated|uuid|random|stamp|version_at)/i;
const NOISE_VALUE = /(\d{4}-\d{2}-\d{2})|([0-9a-f]{8}-[0-9a-f]{4}-)/i;
const LOG_ID = /^log-\d+$/;
const FORBIDDEN_KEYS = new Set([
  "eventLog",
  "stateVersion",
  "exportedAt",
  "stepStack",
  "undoStack",
  "sessionKey",
  "by",
  "seq",
]);

export type VolatileHit = {
  path: string;
  reason: string;
};

function isObj(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function walkHandoffVolatiles(value: unknown, path = "$"): VolatileHit[] {
  const hits: VolatileHit[] = [];
  const visit = (node: unknown, here: string) => {
    if (Array.isArray(node)) {
      node.forEach((item, index) => visit(item, `${here}[${index}]`));
      return;
    }
    if (isObj(node)) {
      for (const [key, child] of Object.entries(node)) {
        if (FORBIDDEN_KEYS.has(key) || VOLATILE_KEY.test(key) || LOG_ID.test(key)) {
          hits.push({ path: `${here}.${key}`, reason: "volatile key" });
        }
        visit(child, `${here}.${key}`);
      }
      return;
    }
    if (typeof node === "string") {
      if (NOISE_VALUE.test(node) || LOG_ID.test(node)) {
        hits.push({ path: here, reason: "date, uuid, or log id inside content" });
      }
    }
  };
  visit(value, path);
  return hits;
}

export function walkHandoffJson(json: string): VolatileHit[] {
  return walkHandoffVolatiles(JSON.parse(json) as unknown);
}
