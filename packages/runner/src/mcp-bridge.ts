import { randomBytes, timingSafeEqual } from "node:crypto";
import { ADMIT_BYTE_CAP } from "@p10ns11y/sdk";

export const MCP_PROPOSAL_BYTE_CAP = ADMIT_BYTE_CAP;

export function createRunnerToken(): string {
  return randomBytes(32).toString("hex");
}

export function tokensEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) {
    timingSafeEqual(a, a);
    return false;
  }
  return timingSafeEqual(a, b);
}

export function readBearer(header: string | undefined): string | undefined {
  if (!header) return undefined;
  const matched = /^Bearer ([A-Za-z0-9._~+/=-]+)$/.exec(header);
  return matched?.[1];
}

export function parseLoopbackRunnerUrl(raw: string): URL | undefined {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:") return undefined;
    if (url.hostname !== "127.0.0.1") return undefined;
    if (url.username || url.password) return undefined;
    if (url.pathname !== "/" && url.pathname !== "") return undefined;
    return url;
  } catch {
    return undefined;
  }
}
