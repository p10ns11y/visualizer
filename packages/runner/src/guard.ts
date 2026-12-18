export type RequestFacts = {
  method: string;
  host?: string;
  origin?: string;
  fetchSite?: string;
  contentType?: string;
};

export type Verdict = { ok: true } | { ok: false; status: 403 | 415 | 421; reason: string };

const LOOPBACK = ["127.0.0.1", "localhost"] as const;

export function loopbackOrigins(port: number): string[] {
  return LOOPBACK.map((host) => `http://${host}:${port}`);
}

export function checkRequest(facts: RequestFacts, port: number): Verdict {
  const hosts = LOOPBACK.map((host) => `${host}:${port}`);
  if (!facts.host || !hosts.includes(facts.host))
    return { ok: false, status: 421, reason: "host is not this loopback server" };
  if (facts.method === "GET" || facts.method === "HEAD") return { ok: true };
  if (facts.origin !== undefined && !loopbackOrigins(port).includes(facts.origin)) {
    return { ok: false, status: 403, reason: "cross-origin write" };
  }
  if (facts.fetchSite !== undefined && facts.fetchSite !== "same-origin" && facts.fetchSite !== "none") {
    return { ok: false, status: 403, reason: "cross-site write" };
  }
  if (!facts.contentType?.startsWith("application/json"))
    return { ok: false, status: 415, reason: "writes must be JSON" };
  return { ok: true };
}
