import { appendFileSync } from "node:fs";
import { homedir } from "node:os";

const SECRET_NAME = /secret|token|key|password|credential|auth|cookie|private/i;
const SKIP_NAME = new Set(["PATH", "HOME", "SHELL", "TERM", "LANG", "LC_ALL", "USER", "LOGNAME", "NODE_ENV", "TMPDIR", "TMP", "TEMP", "PWD", "OLDPWD"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function secretValues(env: NodeJS.ProcessEnv): string[] {
  const values: string[] = [];
  for (const [name, raw] of Object.entries(env)) {
    if (typeof raw !== "string" || raw.length < 4) continue;
    if (SKIP_NAME.has(name)) continue;
    if (SECRET_NAME.test(name) || raw.length >= 24) values.push(raw);
  }
  return [...new Set(values)].sort((a, b) => b.length - a.length);
}

function redactString(value: string, secrets: readonly string[], home: string): string {
  let out = value;
  for (const secret of secrets) out = out.split(secret).join("[redacted]");
  if (home.length > 1) out = out.split(home).join("~");
  return out;
}

export function redactForRecord(value: unknown, env: NodeJS.ProcessEnv = process.env, home = homedir()): unknown {
  const secrets = secretValues(env);
  const walk = (item: unknown): unknown => {
    if (typeof item === "string") return redactString(item, secrets, home);
    if (Array.isArray(item)) return item.map((entry) => walk(entry));
    if (!isRecord(item)) return item;
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(item)) {
      out[key] = SECRET_NAME.test(key) && typeof entry === "string" ? "[redacted]" : walk(entry);
    }
    return out;
  };
  return walk(value);
}

export function recordSessionUpdate(message: unknown, env: NodeJS.ProcessEnv = process.env): void {
  const file = env.VISUALIZER_ACP_RECORD;
  if (!file || !isRecord(message) || message.method !== "session/update") return;
  try {
    appendFileSync(file, `${JSON.stringify(redactForRecord(message, env))}\n`);
  } catch {
    // A recording path must not stop the session.
  }
}
