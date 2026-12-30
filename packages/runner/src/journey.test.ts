import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { JourneyManager } from "./journey";

describe("JourneyManager — real sandboxed app builder", () => {
  const dirs: string[] = [];
  const managers: JourneyManager[] = [];

  afterEach(async () => {
    for (const manager of managers.splice(0)) {
      await manager.dispose();
    }
    for (const dir of dirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("scaffolds, runs, mutates, rewinds, and serves real orders from one prompt", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vis-journey-"));
    dirs.push(dir);
    const updates: number[] = [];
    const manager = new JourneyManager({
      dataDir: dir,
      onUpdate: (journey, surface) => {
        if (surface) updates.push(journey.revision);
      },
    });
    managers.push(manager);

    const prompt =
      "Build a neighborhood bakery pre-order web app with morning pickup slots, pastry inventory, and a kitchen ticket queue";
    const started = await manager.start(prompt);
    expect(started.stage).toBe("running");
    expect(started.app.status).toBe("running");
    expect(started.app.health).toBe("healthy");
    expect(started.app.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    expect(started.siMode).toBe("simulated-local");
    expect(started.artifacts.length).toBeGreaterThanOrEqual(8);
    expect(updates.length).toBeGreaterThan(0);

    // 1. Place a REAL order against the live running application API
    const stateRes = await fetch(`${started.app.url}/api/state`);
    expect(stateRes.ok).toBe(true);
    const initialApi = (await stateRes.json()) as { items: Array<{ id: string; stock: number }>; orders: unknown[] };
    const firstItem = initialApi.items[0];
    expect(firstItem).toBeDefined();
    if (!firstItem) return;
    const initialStock = firstItem.stock;

    const orderRes = await fetch(`${started.app.url}/api/orders`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemId: firstItem.id, slot: "08:00 – 08:30", customer: "Maya", quantity: 2 }),
    });
    expect(orderRes.status).toBe(201);
    const created = (await orderRes.json()) as {
      order: { id: string; code: string; status: string };
      items: Array<{ id: string; stock: number }>;
    };
    expect(created.order.status).toBe("queued");
    expect(created.items[0]?.stock).toBe(initialStock - 2);

    // 2. Advance the ticket in the Kitchen Ticket Queue
    const patchRes = await fetch(`${started.app.url}/api/orders/${created.order.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    expect(patchRes.ok).toBe(true);
    const patched = (await patchRes.json()) as { order: { status: string } };
    expect(patched.order.status).toBe("baking");

    // 3. Resolve a contextual unknown -> live app immediately enforces email sign-in
    const resolved = manager.resolveUnknown("auth-policy", "email-account", "human");
    expect(resolved.revision).toBe(2);
    const badGuestRes = await fetch(`${started.app.url}/api/orders`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemId: firstItem.id, slot: "08:00 – 08:30", customer: "Guest" }),
    });
    expect(badGuestRes.status).toBe(400);

    // 4. Switch candidate design & apply a prompt edit -> new gluten-free item appears in live API
    manager.selectCandidate("compact-ops-grid");
    const mutated = manager.mutate({ promptEdit: "Add gluten-free pastry filter and buckwheat financier" });
    const afterMutate = (await (await fetch(`${started.app.url}/api/state`)).json()) as {
      config: { candidateId: string; revision: number };
      items: Array<{ id: string; tags: string[] }>;
      orders: Array<{ id: string }>;
    };
    expect(afterMutate.config.candidateId).toBe("compact-ops-grid");
    expect(afterMutate.items.some((i) => i.tags.includes("gluten-free"))).toBe(true);
    // Live orders survive edits!
    expect(afterMutate.orders.some((o) => o.id === created.order.id)).toBe(true);

    // 5. Rewind to Past Revision 1 -> restores editorial-counter and guest-code
    const rev1 = mutated.decisions.find((d) => d.revision === 1);
    expect(rev1).toBeDefined();
    if (!rev1) return;
    const rewound = manager.rewindToDecision(rev1.id);
    expect(rewound.activeCandidateId).toBe("editorial-counter");
    const afterRewind = (await (await fetch(`${started.app.url}/api/state`)).json()) as {
      config: { candidateId: string; authMode: string };
    };
    expect(afterRewind.config.candidateId).toBe("editorial-counter");
    expect(afterRewind.config.authMode).toBe("guest-code");

    // 6. Irreversible approval request waits for explicit human decision
    const withPending = manager.requestIrreversibleAction({
      title: "Export release bundle outside sandbox",
      detail: "Copies generated app outside Visualizer install folder.",
      command: "export-release --target outside",
      scope: "outside",
    });
    const pending = withPending.approvals[0];
    expect(pending?.status).toBe("pending");
    if (!pending) return;
    const approved = manager.decideApproval(pending.id, true);
    expect(approved.approvals[0]?.status).toBe("approved");

    // 7. Artifacts are readable through the sandbox boundary
    const mmd = manager.readArtifact("architecture.mmd");
    expect(mmd?.content).toContain("flowchart");
    const previewHtml = manager.renderCandidatePreview("compact-ops-grid");
    expect(previewHtml).toContain("Compact Ops Grid");
  });
});
