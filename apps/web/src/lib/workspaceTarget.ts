export type WorkspaceTarget = { cwd: string; root: string };

export type TargetReply = { ok: true; target: WorkspaceTarget } | { ok: false; status: number; error: string };

export function folderBasename(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, "");
  const parts = trimmed.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? trimmed;
}

function asTarget(body: unknown): WorkspaceTarget | undefined {
  if (!body || typeof body !== "object") return undefined;
  const row = body as { cwd?: unknown; root?: unknown };
  if (typeof row.cwd !== "string" || typeof row.root !== "string") return undefined;
  if (!row.cwd || !row.root) return undefined;
  return { cwd: row.cwd, root: row.root };
}

async function readError(reply: Response): Promise<string> {
  const body = (await reply.json().catch(() => ({}))) as { error?: unknown };
  return typeof body.error === "string" && body.error ? body.error : "That did not go through.";
}

async function request(path: string, init?: RequestInit): Promise<TargetReply> {
  try {
    const reply = await fetch(path, init);
    if (!reply.ok) return { ok: false, status: reply.status, error: await readError(reply) };
    const target = asTarget(await reply.json().catch(() => undefined));
    if (!target) return { ok: false, status: reply.status, error: "The runner sent an unreadable folder." };
    return { ok: true, target };
  } catch {
    return { ok: false, status: 0, error: "No runner attached." };
  }
}

export function readWorkspaceTarget(): Promise<TargetReply> {
  return request("/runner/workspace/target");
}

export function selectWorkspaceTarget(path: string): Promise<TargetReply> {
  return request("/runner/workspace/target", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ path }),
  });
}

export function createWorkspaceTarget(name: string, parent?: string): Promise<TargetReply> {
  return request("/runner/workspace/target/create", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(parent ? { name, parent } : { name }),
  });
}
