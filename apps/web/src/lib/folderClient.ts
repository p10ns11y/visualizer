import { admitFolderInspection, isLoopbackPreviewUrl, type FolderInspection, type PreviewScript } from "@p10ns11y/sdk";

// Open folder (VIS-17): the only web caller of the runner folder routes.

export type FolderOpenReply =
  | { kind: "opened"; inspection: FolderInspection }
  | { kind: "cancelled" }
  | { kind: "manual"; error: string }
  | { kind: "failed"; error: string };

export type PreviewReply = { kind: "running"; url: string } | { kind: "stopped" } | { kind: "failed"; error: string };

const OFFLINE = "No local runner is attached. Start Visualizer with pnpm dev or pnpm start.";

async function call(path: string, body: unknown = {}): Promise<{ status: number; json: Record<string, unknown> }> {
  const reply = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await reply.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: reply.status, json };
}

const errorOf = (json: Record<string, unknown>, fallback: string) =>
  typeof json.error === "string" && json.error ? json.error : fallback;

function toOpenReply(status: number, json: Record<string, unknown>): FolderOpenReply {
  if (status === 501 || json.fallback === "manual")
    return { kind: "manual", error: errorOf(json, "Type the folder path.") };
  if (json.cancelled === true) return { kind: "cancelled" };
  if (status !== 200) return { kind: "failed", error: errorOf(json, "That folder could not be opened.") };
  const inspection = admitFolderInspection(json.inspection);
  return inspection
    ? { kind: "opened", inspection }
    : { kind: "failed", error: "The runner sent an unreadable folder." };
}

async function openCall(path: string, body?: unknown): Promise<FolderOpenReply> {
  try {
    const { status, json } = await call(path, body);
    return toOpenReply(status, json);
  } catch {
    return { kind: "failed", error: OFFLINE };
  }
}

/** Ask the runner for the host's native folder dialog. */
export const pickFolder = () => openCall("/runner/folder/pick");
/** Fallback when no dialog exists: open a typed absolute folder path. */
export const openFolderPath = (path: string) => openCall("/runner/folder/open", { path });
export const rescanFolder = () => openCall("/runner/folder/rescan");

export async function closeFolder(): Promise<void> {
  try {
    await call("/runner/folder/close");
  } catch {
    // no runner: nothing to close
  }
}

/** The folder the runner holds right now, or undefined. */
export async function currentFolder(): Promise<FolderInspection | undefined> {
  try {
    const reply = await fetch("/runner/folder");
    if (!reply.ok) return undefined;
    const json = (await reply.json().catch(() => ({}))) as { inspection?: unknown };
    return admitFolderInspection(json.inspection);
  } catch {
    return undefined;
  }
}

/** Start the folder's dev server. Only ever called from an explicit person click (INV-029). */
export async function startFolderPreview(script: PreviewScript): Promise<PreviewReply> {
  try {
    const { status, json } = await call("/runner/folder/preview/start", { script });
    const preview = (json.preview ?? {}) as { status?: unknown; url?: unknown };
    if (status === 200 && preview.status === "running" && isLoopbackPreviewUrl(preview.url))
      return { kind: "running", url: preview.url };
    return { kind: "failed", error: errorOf(json, "Preview did not start.") };
  } catch {
    return { kind: "failed", error: OFFLINE };
  }
}

export async function stopFolderPreview(): Promise<PreviewReply> {
  try {
    await call("/runner/folder/preview/stop");
  } catch {
    // no runner: nothing is running
  }
  return { kind: "stopped" };
}
