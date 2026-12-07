export type ForceErrorKind = "throw" | "import" | "handoff";

type ForceHost = Window & { __visualizerForceError?: string };

let locked: ForceErrorKind | null = null;

function host(): ForceHost | null {
  if (typeof window === "undefined") return null;
  return window as ForceHost;
}

function readQuery(): ForceErrorKind | null {
  try {
    const value = new URLSearchParams(window.location.search).get("force-error");
    if (value === "throw" || value === "import" || value === "handoff") return value;
  } catch {
    return null;
  }
  return null;
}

function readHook(): ForceErrorKind | null {
  const value = host()?.__visualizerForceError;
  if (value === "throw" || value === "import" || value === "handoff") return value;
  return null;
}

export function peekForceError(): ForceErrorKind | null {
  if (locked !== null) return locked;
  const value = readHook() ?? readQuery();
  if (value !== null) locked = value;
  return locked;
}

export function clearForceError() {
  locked = null;
  const target = host();
  if (target) delete target.__visualizerForceError;
  try {
    if (readQuery() === null) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("force-error");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  } catch {
    return;
  }
}

export function takeForceError(kind: ForceErrorKind): boolean {
  if (peekForceError() !== kind) return false;
  clearForceError();
  return true;
}

export function ForcedThrow(): null {
  if (peekForceError() === "throw") throw new Error("forced");
  return null;
}
