import {
  admitElyxPng,
  flattenElyxHitboxes,
  parseElyxDiagnostics,
  parseElyxFind,
  parseElyxRender,
  parseElyxStatus,
  parseElyxTokens,
  parseElyxTree,
  type ElyxDiagnosticsResponse,
  type ElyxHitboxLayer,
  type ElyxStatus,
} from "@p10ns11y/sdk";

export const ELYX_STATUS_TIMEOUT_MS = 5_000;
export const ELYX_RENDER_TIMEOUT_MS = 20_000;
export const ELYX_DIAGNOSTICS_TIMEOUT_MS = 30_000;

export type ElyxRenderSuccess = {
  ok: true;
  dataURL: string;
  bytes: Uint8Array;
  byteLength: number;
};

export type ElyxClientError = {
  ok: false;
  error: string;
};

export type ElyxTreeSuccess = {
  ok: true;
  tree: unknown;
  hitboxes: ElyxHitboxLayer[];
};

export type ElyxTokensSuccess = {
  ok: true;
  tokens: unknown;
};

export type ElyxFindSuccess = {
  ok: true;
  matches: unknown;
};

type FetchResult = { ok: true; response: Response } | { ok: false; error: string; aborted: boolean };

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<FetchResult> {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      return { ok: false, error: "Request cancelled", aborted: true };
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    return { ok: true, response };
  } catch (error) {
    if (timedOut) {
      return { ok: false, error: `Elyx request timed out after ${Math.round(timeoutMs / 1000)}s`, aborted: false };
    }
    if (controller.signal.aborted) {
      return { ok: false, error: "Request cancelled", aborted: true };
    }
    return {
      ok: false,
      error: error instanceof Error && error.message ? error.message : "Elyx runner unreachable",
      aborted: false,
    };
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

async function readJsonSafe(response: Response): Promise<{ ok: true; value: unknown } | { ok: false }> {
  try {
    const value: unknown = await response.json();
    return { ok: true, value };
  } catch {
    return { ok: false };
  }
}

function extractServerError(body: unknown, fallback: string): string {
  if (body && typeof body === "object" && "error" in body) {
    const msg = (body as { error?: unknown }).error;
    if (typeof msg === "string" && msg.trim().length > 0) return msg.trim();
  }
  return fallback;
}

function decodeBase64ToBytes(base64: string): Uint8Array | null {
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

export async function fetchElyxStatus(options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<ElyxStatus> {
  const res = await fetchWithTimeout(
    "/integrations/elyx",
    { method: "GET" },
    options?.timeoutMs ?? ELYX_STATUS_TIMEOUT_MS,
    options?.signal,
  );
  if (!res.ok || !res.response.ok) {
    return { status: "off" };
  }
  const json = await readJsonSafe(res.response);
  if (!json.ok) {
    return { status: "off" };
  }
  const parsed = parseElyxStatus(json.value);
  return parsed.ok ? parsed.value : { status: "off" };
}

export async function renderElyxFile(
  params: { file: string; ref?: string; theme?: "light" | "dark"; contexts?: string[] },
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<ElyxRenderSuccess | ElyxClientError> {
  const res = await fetchWithTimeout(
    "/integrations/elyx/render",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(params),
    },
    options?.timeoutMs ?? ELYX_RENDER_TIMEOUT_MS,
    options?.signal,
  );
  if (!res.ok) {
    return { ok: false, error: res.error };
  }
  const json = await readJsonSafe(res.response);
  if (!res.response.ok) {
    return {
      ok: false,
      error: extractServerError(json.ok ? json.value : undefined, `Elyx render failed (HTTP ${res.response.status})`),
    };
  }
  if (!json.ok) {
    return { ok: false, error: "Elyx render returned invalid JSON" };
  }
  const parsed = parseElyxRender(json.value);
  if (!parsed.ok) {
    return { ok: false, error: "Elyx render response failed contract validation" };
  }

  const bytes = decodeBase64ToBytes(parsed.value.base64);
  if (!bytes) {
    return { ok: false, error: "Elyx render returned invalid base64 image data" };
  }

  const admitted = await admitElyxPng(bytes);
  if (!admitted.ok) {
    const reason = admitted.error.map((f) => f.message).join(" ") || "Elyx PNG admission rejected";
    return { ok: false, error: reason };
  }

  return {
    ok: true,
    dataURL: `data:image/png;base64,${parsed.value.base64}`,
    bytes: admitted.value,
    byteLength: admitted.value.byteLength,
  };
}

export async function fetchElyxTree(
  params: { file: string; ref?: string; depth?: "shallow" | "full"; theme?: "light" | "dark"; contexts?: string[] },
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<ElyxTreeSuccess | ElyxClientError> {
  const res = await fetchWithTimeout(
    "/integrations/elyx/tree",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(params),
    },
    options?.timeoutMs ?? ELYX_RENDER_TIMEOUT_MS,
    options?.signal,
  );
  if (!res.ok) {
    return { ok: false, error: res.error };
  }
  const json = await readJsonSafe(res.response);
  if (!res.response.ok) {
    return {
      ok: false,
      error: extractServerError(json.ok ? json.value : undefined, `Elyx tree failed (HTTP ${res.response.status})`),
    };
  }
  if (!json.ok) {
    return { ok: false, error: "Elyx tree returned invalid JSON" };
  }
  const parsed = parseElyxTree(json.value);
  if (!parsed.ok) {
    return { ok: false, error: "Elyx tree response failed contract validation" };
  }
  return {
    ok: true,
    tree: parsed.value.tree,
    hitboxes: flattenElyxHitboxes(parsed.value.tree),
  };
}

export async function fetchElyxTokens(
  params: { file: string; ref?: string; theme?: "light" | "dark"; contexts?: string[] },
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<ElyxTokensSuccess | ElyxClientError> {
  const res = await fetchWithTimeout(
    "/integrations/elyx/tokens",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(params),
    },
    options?.timeoutMs ?? ELYX_RENDER_TIMEOUT_MS,
    options?.signal,
  );
  if (!res.ok) {
    return { ok: false, error: res.error };
  }
  const json = await readJsonSafe(res.response);
  if (!res.response.ok) {
    return {
      ok: false,
      error: extractServerError(json.ok ? json.value : undefined, `Elyx tokens failed (HTTP ${res.response.status})`),
    };
  }
  if (!json.ok) {
    return { ok: false, error: "Elyx tokens returned invalid JSON" };
  }
  const parsed = parseElyxTokens(json.value);
  if (!parsed.ok) {
    return { ok: false, error: "Elyx tokens response failed contract validation" };
  }
  return { ok: true, tokens: parsed.value.tokens };
}

export async function findElyxLayers(
  params: {
    file: string;
    ref?: string;
    at?: string;
    in?: string;
    contain?: boolean;
    clickThrough?: boolean;
    theme?: "light" | "dark";
    contexts?: string[];
  },
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<ElyxFindSuccess | ElyxClientError> {
  const res = await fetchWithTimeout(
    "/integrations/elyx/find",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(params),
    },
    options?.timeoutMs ?? ELYX_RENDER_TIMEOUT_MS,
    options?.signal,
  );
  if (!res.ok) {
    return { ok: false, error: res.error };
  }
  const json = await readJsonSafe(res.response);
  if (!res.response.ok) {
    return {
      ok: false,
      error: extractServerError(json.ok ? json.value : undefined, `Elyx find failed (HTTP ${res.response.status})`),
    };
  }
  if (!json.ok) {
    return { ok: false, error: "Elyx find returned invalid JSON" };
  }
  const parsed = parseElyxFind(json.value);
  if (!parsed.ok) {
    return { ok: false, error: "Elyx find response failed contract validation" };
  }
  return { ok: true, matches: parsed.value.matches };
}

export async function fetchElyxDiagnostics(
  params: { file?: string } = {},
  options?: { signal?: AbortSignal; timeoutMs?: number },
): Promise<ElyxDiagnosticsResponse> {
  const res = await fetchWithTimeout(
    "/integrations/elyx/diagnostics",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(params),
    },
    options?.timeoutMs ?? ELYX_DIAGNOSTICS_TIMEOUT_MS,
    options?.signal,
  );
  if (!res.ok) {
    return { status: "scan-failed", issues: [], error: res.error };
  }
  const json = await readJsonSafe(res.response);
  if (!res.response.ok) {
    return {
      status: "scan-failed",
      issues: [],
      error: extractServerError(
        json.ok ? json.value : undefined,
        `Elyx diagnostics failed (HTTP ${res.response.status})`,
      ),
    };
  }
  if (!json.ok) {
    return { status: "scan-failed", issues: [], error: "Elyx diagnostics returned invalid JSON" };
  }
  const parsed = parseElyxDiagnostics(json.value);
  if (!parsed.ok) {
    return { status: "scan-failed", issues: [], error: "Elyx diagnostics response failed contract validation" };
  }
  return parsed.value;
}
