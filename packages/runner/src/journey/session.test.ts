import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { JourneySnapshot } from "@p10ns11y/sdk";
import { JourneySession, type JourneyFrame } from "./session";

const PROMPT =
  "A bakery order web app: customers pick cakes, choose a pickup time, and the bakery sees today's orders";

function until(session: JourneySession, ok: (s: JourneySnapshot) => boolean, ms = 20_000): Promise<JourneySnapshot> {
  return new Promise((resolve, reject) => {
    if (ok(session.snap)) return resolve(session.snap);
    const timer = setTimeout(() => {
      off();
      reject(new Error(`timed out in ${session.snap.phase}: ${session.snap.error ?? ""}`));
    }, ms);
    const off = session.subscribe(() => {
      if (ok(session.snap)) {
        clearTimeout(timer);
        off();
        resolve(session.snap);
      }
    });
  });
}

describe("JourneySession", () => {
  let session: JourneySession | undefined;
  afterEach(async () => {
    await session?.stop();
    session = undefined;
  });

  it(
    "goes from one prompt to a running app, edits change the real app, and only the irreversible step waits",
    async () => {
      const data = mkdtempSync(join(tmpdir(), "journey-"));
      session = new JourneySession({ root: join(data, "journeys"), runs: { dataDir: data }, paceMs: 0 });
      const frames: JourneyFrame[] = [];
      session.subscribe((f) => frames.push(f));
      void session.start(PROMPT);

      // No person event between the prompt and a live app with an approval waiting.
      const live = await until(session, (s) => Boolean(s.approval));
      expect(live.phase).toBe("awaitingShip");
      expect(live.steps.run).toBe("done");
      expect(live.check).toMatchObject({ ok: true, passed: 7, failed: 0 });
      expect(live.decisions.filter((d) => d.lane === "human" && d.verdict !== "ask")).toHaveLength(0);
      expect(live.decisions.filter((d) => d.verdict === "ask")).toHaveLength(1);
      expect(live.approval?.title).toMatch(/Remove the 2 discarded design candidates/);
      expect(live.sandbox.blocked).toBe(0);
      expect(frames.some((f) => f.type === "STEP_STARTED")).toBe(true);
      expect(frames.some((f) => f.type === "CUSTOM" && f.name === "a2ui_surface")).toBe(true);

      // The app really runs: place an order through its API.
      const url = live.app!.url;
      const catalog = (await (await fetch(`${url}api/catalog`)).json()) as { slots: { time: string }[] };
      expect(catalog.slots.length).toBe(18);
      const placed = await fetch(`${url}api/orders`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Ada", slot: catalog.slots[0]!.time, lines: [{ id: "i1", qty: 1 }] }),
      });
      expect(placed.status).toBe(201);

      // A person's answer rewrites the touched files, reruns the tests and relaunches on the same address.
      const answered = await session.answer("accounts", "email");
      expect(answered).toEqual({ ok: true });
      const after = session.snap;
      expect(after.revisions).toHaveLength(2);
      expect(after.revisions[1]!.changed).toEqual(expect.arrayContaining(["server.mjs", "public/flow.js"]));
      expect(after.app!.url).toBe(url);
      expect(after.app!.restarts).toBe(1);
      const refused = await fetch(`${url}api/orders`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: "Ada", slot: catalog.slots[1]!.time, lines: [{ id: "i1", qty: 1 }] }),
      });
      expect(refused.status).toBe(400);
      const today = (await (await fetch(`${url}api/orders`)).json()) as { orders: unknown[] };
      expect(today.orders).toHaveLength(1);

      // Switching design is a real CSS rewrite.
      expect((await session.design("night")).ok).toBe(true);
      expect(readFileSync(join(session.appRoot, "public/styles.css"), "utf8")).toMatch(/Night bake/);
      expect(session.snap.approval?.title).toMatch(/Remove the 2/);

      // The irreversible step: removing candidates and committing waits for the person, then happens.
      expect(existsSync(join(session.appRoot, "candidates/counter/styles.css"))).toBe(true);
      const done = await session.approve(session.snap.approval!.requestId, true);
      expect(done).toEqual({ ok: true });
      expect(session.snap.phase).toBe("shipped");
      expect(session.snap.shipped?.commit).toMatch(/^[0-9a-f]{7,}$/);
      expect(existsSync(join(session.appRoot, "candidates/counter"))).toBe(false);
      expect(existsSync(join(session.appRoot, "candidates/night/styles.css"))).toBe(true);
      expect(session.snap.decisions.filter((d) => d.lane === "human" && d.verdict === "allow")).toHaveLength(3);
      expect(existsSync(join(data, "runs", `journey-${session.id}`, "receipt.json"))).toBe(true);
      expect(readFileSync(join(session.appRoot, "docs/decisions.md"), "utf8")).toMatch(/\| rule \|/);
    },
    60_000,
  );

  it("refuses an answer that is not an option and never writes outside its folder", async () => {
    const data = mkdtempSync(join(tmpdir(), "journey-"));
    session = new JourneySession({ root: join(data, "journeys"), paceMs: 0, runs: { dataDir: data } });
    void session.start(PROMPT);
    await until(session, (s) => Boolean(s.approval));
    expect(await session.answer("accounts", "facebook")).toMatchObject({ ok: false });
    expect(session.read("../../../etc/passwd")).toBeUndefined();
    expect(session.snap.sandbox.blocked).toBeGreaterThan(0);
  }, 30_000);
});
