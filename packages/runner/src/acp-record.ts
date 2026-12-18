import { appendFileSync } from "node:fs";
import { hostname, homedir, userInfo } from "node:os";
import { HOST_ALIASES, type HostAlias } from "@p10ns11y/sdk";

const SECRET_NAME = /secret|token|key|password|credential|auth|cookie|private/i;
const SKIP_NAME = new Set([
  "PATH",
  "HOME",
  "SHELL",
  "TERM",
  "LANG",
  "LC_ALL",
  "USER",
  "LOGNAME",
  "NODE_ENV",
  "TMPDIR",
  "TMP",
  "TEMP",
  "PWD",
  "OLDPWD",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function percentForms(value: string): string[] {
  const encoded = encodeURIComponent(value);
  const lower = encoded.replace(/%[0-9A-Fa-f]{2}/g, (part) => part.toLowerCase());
  return encoded === value ? [] : encoded === lower ? [encoded] : [encoded, lower];
}

function identityForms(value: string): string[] {
  if (value.length === 0) return [];
  return [value, ...percentForms(value)];
}

function secretValues(env: NodeJS.ProcessEnv, home: string, username: string): string[] {
  const kept = new Set(identityForms(home).concat(username.length >= 3 ? identityForms(username) : []));
  const values: string[] = [];
  for (const [name, raw] of Object.entries(env)) {
    if (typeof raw !== "string" || raw.length < 4) continue;
    if (SKIP_NAME.has(name) || kept.has(raw)) continue;
    if (SECRET_NAME.test(name) || raw.length >= 24) values.push(raw);
  }
  return [...new Set(values)].sort((a, b) => b.length - a.length);
}

function replaceAll(value: string, needle: string, replacement: string): string {
  if (needle.length === 0) return value;
  return value.split(needle).join(replacement);
}

const RESERVED_HOSTS = new Set(["localhost", "broadcasthost", "ip6-localhost", "ip6-loopback"]);

function isAlias(value: string): value is HostAlias {
  return (HOST_ALIASES as readonly string[]).includes(value);
}

function looksLikeHost(name: string): boolean {
  if (name.length < 4 || name.length > 253) return false;
  const lower = name.toLowerCase();
  if (RESERVED_HOSTS.has(lower) || isAlias(name)) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(name)) return false;
  if (name.includes("/") || name.includes("\\")) return false;
  return true;
}

function hostPairs(env: NodeJS.ProcessEnv, hosts: Readonly<Record<string, HostAlias>>): [string, string][] {
  const found = new Map<string, string>();
  const add = (name: string, alias: string) => {
    const trimmed = name.trim();
    if (!looksLikeHost(trimmed) || !isAlias(alias)) return;
    found.set(trimmed, alias);
  };
  for (const [name, alias] of Object.entries(hosts)) add(name, alias);
  const listed = env.VISUALIZER_HOST_ALIASES;
  if (typeof listed === "string") {
    for (const part of listed.split(",")) {
      const eq = part.indexOf("=");
      if (eq <= 0) continue;
      add(part.slice(0, eq), part.slice(eq + 1).trim());
    }
  }
  try {
    const current = hostname();
    const configured = env.VISUALIZER_MACHINE;
    add(current, isAlias(configured ?? "") ? (configured ?? "box") : "box");
  } catch {
    // A missing host name still lets the rest of the line be recorded.
  }
  return [...found.entries()].sort((a, b) => b[0].length - a[0].length);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function replaceHost(value: string, name: string, alias: string): string {
  if (name.length === 0) return value;
  return value.replace(new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(name)}(?![A-Za-z0-9])`, "g"), alias);
}

function redactString(
  value: string,
  secrets: readonly string[],
  hosts: readonly [string, string][],
  home: string,
  username: string,
): string {
  let out = value;
  for (const secret of secrets) out = replaceAll(out, secret, "[redacted]");
  for (const form of identityForms(home)) out = replaceAll(out, form, "~");
  for (const [name, alias] of hosts) {
    for (const form of identityForms(name)) out = replaceHost(out, form, alias);
  }
  if (username.length >= 3) {
    for (const form of identityForms(username)) out = replaceAll(out, form, "<user>");
  }
  return out;
}

export function redactForRecord(
  value: unknown,
  env: NodeJS.ProcessEnv = process.env,
  home = homedir(),
  username = userInfo().username,
  hosts: Readonly<Record<string, HostAlias>> = {},
): unknown {
  const secrets = secretValues(env, home, username);
  const pairs = hostPairs(env, hosts);
  const walk = (item: unknown): unknown => {
    if (typeof item === "string") return redactString(item, secrets, pairs, home, username);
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

export type RecordIdentity = { home?: string; username?: string };

export function recordSessionUpdate(
  message: unknown,
  env: NodeJS.ProcessEnv = process.env,
  identity: RecordIdentity = {},
): void {
  const file = env.VISUALIZER_ACP_RECORD;
  if (!file || !isRecord(message) || message.method !== "session/update") return;
  try {
    const home = identity.home ?? homedir();
    const username = identity.username ?? userInfo().username;
    appendFileSync(file, `${JSON.stringify(redactForRecord(message, env, home, username))}\n`);
  } catch {
    // A recording path must not stop the session.
  }
}
