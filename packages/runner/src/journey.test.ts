import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { emptySnapshot } from "@p10ns11y/sdk";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { JourneyManager, type JourneyAcpClient } from "./journey";

function fakeAcpFactory(turns: string[]): (cwd: string) => JourneyAcpClient {
  let idx = 0;
  return () => ({
    harness: "test-acp",
    label: "Test SI",
    sessionId: "ses-test-1",
    async start() {},
    async prompt(_text, callbacks) {
      const reply = turns[idx++] ?? "";
      callbacks?.onChunk?.(reply, reply.length);
      return reply;
    },
    async stop() {},
  });
}

const TURN_1_PLAN = `\`\`\`json
{
  "title": "Plant Care Log",
  "slug": "plant-care-log",
  "goalSummary": "Track houseplants, watering schedules, and sunlight notes in one local app.",
  "plan": [
    {"id": "step-1", "title": "List plants", "detail": "Store each plant with watering cadence and room."},
    {"id": "step-2", "title": "Watering log", "detail": "Mark plants watered with one click."},
    {"id": "step-3", "title": "Due alerts", "detail": "Highlight plants needing water today."},
    {"id": "step-4", "title": "Notes", "detail": "Add soil or repotting notes per plant."}
  ],
  "choices": [
    {
      "id": "reminder-style",
      "prompt": "How should overdue plants appear?",
      "dimension": "certainty",
      "options": [
        {"value": "top-banner", "label": "Due today strip", "effect": "Groups overdue plants at the top."},
        {"value": "inline-badge", "label": "Inline badge", "effect": "Marks each card in place."}
      ]
    }
  ]
}
\`\`\``;

const TURN_2_SHAPE = `\`\`\`json
{
  "architecture": {
    "version": 1,
    "id": "plant-care-log-architecture",
    "title": "Plant Care Log Architecture",
    "type": "architecture",
    "preset": "blueprint",
    "groups": [
      {"id": "ui", "label": "Interface", "role": "frontend"},
      {"id": "srv", "label": "Local Server", "role": "backend"}
    ],
    "nodes": [
      {"id": "plants_ui", "label": "Plant Shelf", "sublabel": "Browser UI", "role": "frontend", "group": "ui", "summary": "Displays watering schedule", "rank": 0},
      {"id": "care_api", "label": "Care API", "sublabel": "Node HTTP", "role": "backend", "group": "srv", "summary": "Handles watering actions", "rank": 1},
      {"id": "care_db", "label": "Plant Ledger", "sublabel": "data.json", "role": "database", "group": "srv", "summary": "Stores local plant records", "rank": 2}
    ],
    "edges": [
      {"id": "e1", "from": "plants_ui", "to": "care_api", "label": "water / add", "kind": "emphasis"},
      {"id": "e2", "from": "care_api", "to": "care_db", "label": "persist", "kind": "normal"}
    ]
  },
  "flowNodes": [
    {"id": "view", "label": "View shelf", "sublabel": "See due plants", "detail": "Load plant list", "dimensionLayer": "ui"},
    {"id": "water", "label": "Log watering", "sublabel": "POST /api/water", "detail": "Reset due timer", "dimensionLayer": "runtime"}
  ],
  "flowEdges": [{"from": "view", "to": "water", "label": "click", "kind": "emphasis"}],
  "candidates": [
    {
      "id": "calm-cards",
      "name": "Greenhouse Cards",
      "tagline": "Room-by-room plant cards with watering buttons",
      "rationale": "Easy visual scan for home collections",
      "accentGem": "topaz",
      "layoutStyle": "cards",
      "previewHtml": "<!doctype html><html><body><h1>Greenhouse Cards</h1></body></html>"
    },
    {
      "id": "schedule-list",
      "name": "Daily Schedule",
      "tagline": "Compact checklist ordered by next watering date",
      "rationale": "Best when watering many plants quickly",
      "accentGem": "sapphire",
      "layoutStyle": "list",
      "previewHtml": "<!doctype html><html><body><h1>Daily Schedule</h1></body></html>"
    }
  ]
}
\`\`\``;

function turnBuildServer(versionLabel: string): string {
  return `\`\`\`js file=server.mjs
import { createServer } from "node:http";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DATA = join(process.cwd(), "data.json");
const HTML = join(process.cwd(), "public", "index.html");
const load = () => existsSync(DATA) ? JSON.parse(readFileSync(DATA, "utf8")) : { version: "${versionLabel}", plants: [{ id: "p1", name: "Monstera", watered: 0 }] };
const save = (d) => writeFileSync(DATA, JSON.stringify(d, null, 2));

const server = createServer((req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (url.pathname === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ ok: true, version: "${versionLabel}" }));
  }
  if (url.pathname === "/api/plants" && req.method === "GET") {
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(load()));
  }
  if (url.pathname === "/api/water" && req.method === "POST") {
    const data = load();
    data.plants[0].watered += 1;
    save(data);
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify(data));
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(readFileSync(HTML, "utf8"));
});

server.listen(0, "127.0.0.1", () => {
  const port = server.address().port;
  process.stdout.write("READY http://127.0.0.1:" + port + "\\n");
});
process.on("SIGTERM", () => server.close(() => process.exit(0)));
\`\`\`

\`\`\`html file=public/index.html
<!doctype html>
<html lang="en"><body><h1>Plant Care Log ${versionLabel}</h1></body></html>
\`\`\``;
}

describe("JourneyManager — real ACP multi-stage journey", () => {
  const dirs: string[] = [];
  const managers: JourneyManager[] = [];

  afterEach(async () => {
    for (const m of managers.splice(0)) await m.dispose();
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it("unfolds through understanding, shaping, building, and running via ACP turns, supports real edits and rewind", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vis-journey-acp-"));
    dirs.push(dir);
    const seenStages: string[] = [];
    const manager = new JourneyManager({
      dataDir: dir,
      stageBeatMs: 0,
      acpFactory: fakeAcpFactory([TURN_1_PLAN, TURN_2_SHAPE, turnBuildServer("v1"), turnBuildServer("v2")]),
      onUpdate: (journey) => {
        if (seenStages[seenStages.length - 1] !== journey.stage) seenStages.push(journey.stage);
      },
    });
    managers.push(manager);

    await manager.start("Build a houseplant watering tracker", { waitForComplete: true });
    const state = manager.current();
    expect(state).not.toBeNull();
    if (!state) return;

    expect(seenStages).toEqual(["understanding", "shaping", "building", "running"]);
    expect(state.stage).toBe("running");
    expect(state.title).toBe("Plant Care Log");
    expect(state.si.connected).toBe(true);
    expect(state.si.turnsCompleted).toBe(3);
    expect(state.app.status).toBe("running");
    expect(state.app.health).toBe("healthy");
    expect(state.candidates).toHaveLength(2);
    expect(state.architecture?.nodes.length).toBe(3);
    expect(state.architecture?.preset).toBe("blueprint");
    const archSvg = manager.readArtifact("architecture.svg");
    expect(archSvg?.contentType).toBe("image/svg+xml; charset=utf-8");
    expect(archSvg?.content).toContain("<svg ");
    expect(archSvg?.content).toContain('data-archify-preset="blueprint"');

    // Live API from SI-generated server works
    const h1 = (await (await fetch(`${state.app.url}/health`)).json()) as { ok: boolean; version: string };
    expect(h1).toEqual({ ok: true, version: "v1" });

    // Edit via real ACP turn updates live server to v2
    await manager.act({ action: "change", text: "Add fertilizer tracking" });
    const afterEdit = manager.current();
    expect(afterEdit?.revision).toBe(2);
    expect(afterEdit?.si.turnsCompleted).toBe(4);
    expect(afterEdit?.app.url).toBeTruthy();
    if (!afterEdit) return;
    const h2 = (await (await fetch(`${afterEdit.app.url}/health`)).json()) as { ok: boolean; version: string };
    expect(h2).toEqual({ ok: true, version: "v2" });

    // Rewind restores v1 files on disk and reloads server
    const v1Checkpoint = afterEdit.decisions.find((d) => d.revision === 1 && d.files);
    expect(v1Checkpoint).toBeDefined();
    if (v1Checkpoint) {
      await manager.rewindToDecision(v1Checkpoint.id);
      const afterRewind = manager.current();
      expect(afterRewind?.app.url).toBeTruthy();
      if (!afterRewind) return;
      const hRewind = (await (await fetch(`${afterRewind.app.url}/health`)).json()) as {
        ok: boolean;
        version: string;
      };
      expect(hRewind).toEqual({ ok: true, version: "v1" });
    }

    // Finish stages irreversible approval and waits for decision
    const staged = manager.requestFinish();
    const pending = staged.approvals[0];
    expect(pending?.status).toBe("pending");
    if (!pending) return;
    const approved = manager.decideApproval(pending.id, true);
    expect(approved.finished).toBe(true);
  });

  it("stops honestly and reports why when SI cannot connect (never simulates)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vis-journey-fail-"));
    dirs.push(dir);
    const manager = new JourneyManager({
      dataDir: dir,
      stageBeatMs: 0,
      acpFactory: () => ({
        harness: "broken",
        label: "Broken SI",
        sessionId: undefined,
        async start() {
          throw new Error("Sign-in required: no credentials found");
        },
        async prompt() {
          return "";
        },
        async stop() {},
      }),
    });
    managers.push(manager);

    await manager.start("Build anything", { waitForComplete: true });
    const state = manager.current();
    expect(state?.stage).toBe("failed");
    expect(state?.error).toContain("Sign-in required");
    expect(state?.app.status).toBe("stopped");
  });

  it("keeps multiple journeys alive across switching and reloads, runs existing folders through the same staged flow, and opens saved older sessions", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "vis-journey-multi-"));
    const tempFolder = mkdtempSync(join(tmpdir(), "vis-existing-folder-"));
    dirs.push(dataDir, tempFolder);

    // Create a disposable existing Node web app in tempFolder
    mkdirSync(join(tempFolder, "public"), { recursive: true });
    writeFileSync(
      join(tempFolder, "package.json"),
      JSON.stringify({ name: "temp-cafe", version: "1.0.0", type: "module", scripts: { dev: "node server.mjs" } }),
      "utf8",
    );
    writeFileSync(
      join(tempFolder, "server.mjs"),
      `import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const server = createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(readFileSync(join(process.cwd(), "public", "index.html"), "utf8"));
});
server.listen(0, "127.0.0.1", () => {
  process.stdout.write("Listening on http://127.0.0.1:" + server.address().port + "\\n");
});
process.on("SIGTERM", () => server.close(() => process.exit(0)));
`,
      "utf8",
    );
    writeFileSync(
      join(tempFolder, "public", "index.html"),
      "<!doctype html><html><body><h1>Original Folder App</h1></body></html>\n",
      "utf8",
    );

    const FOLDER_TURN_1 = `\`\`\`json
{
  "title": "Temp Cafe",
  "slug": "temp-cafe",
  "goalSummary": "Serves a local HTML page from a lightweight Node server.",
  "plan": [
    {"id": "step-1", "title": "Inspect files", "detail": "Read server.mjs and public/index.html."},
    {"id": "step-2", "title": "Draw architecture", "detail": "Map server and HTML view with archify-lite."},
    {"id": "step-3", "title": "Start preview", "detail": "Run npm run dev and verify loopback response."},
    {"id": "step-4", "title": "Edit in place", "detail": "Apply requested changes directly in the folder."}
  ]
}
\`\`\``;
    const FOLDER_TURN_2 = `\`\`\`json
{
  "architecture": {
    "version": 1,
    "id": "temp-cafe-arch",
    "title": "Temp Cafe Architecture",
    "type": "architecture",
    "preset": "editorial",
    "nodes": [
      {"id": "ui", "label": "Cafe UI", "sublabel": "public/index.html", "role": "frontend", "cite": {"path": "public/index.html"}},
      {"id": "srv", "label": "Node Server", "sublabel": "server.mjs", "role": "backend", "cite": {"path": "server.mjs"}}
    ],
    "edges": [
      {"id": "e1", "from": "ui", "to": "srv", "label": "HTTP", "kind": "emphasis"}
    ]
  },
  "flowNodes": [
    {"id": "open", "label": "Load page", "sublabel": "GET /", "detail": "Serves HTML", "dimensionLayer": "ui"}
  ],
  "flowEdges": []
}
\`\`\``;
    const FOLDER_TURN_3_EDIT = `\`\`\`html file=public/index.html
<!doctype html><html><body><h1>Updated Folder App v2</h1></body></html>
\`\`\``;

    const acpQueues = [
      [TURN_1_PLAN, TURN_2_SHAPE, turnBuildServer("v1")],
      [FOLDER_TURN_1, FOLDER_TURN_2, FOLDER_TURN_3_EDIT],
      [turnBuildServer("saved-v1")],
    ];
    let factoryCall = 0;
    const manager = new JourneyManager({
      dataDir,
      stageBeatMs: 0,
      acpFactory: () => {
        const turns = acpQueues[factoryCall++] ?? [];
        let turnIdx = 0;
        return {
          harness: "test-acp",
          label: "Test SI",
          sessionId: `ses-${factoryCall}`,
          async start() {},
          async prompt(_text, callbacks) {
            const reply = turns[turnIdx++] ?? "";
            callbacks?.onChunk?.(reply, reply.length);
            return reply;
          },
          async stop() {},
        };
      },
    });
    managers.push(manager);

    // 1. Start prompt journey under project A
    await manager.start("Build a houseplant watering tracker", { projectId: "proj-a", waitForComplete: true });
    const projA = manager.current("proj-a");
    expect(projA?.stage).toBe("running");
    expect(projA?.app.status).toBe("running");
    const urlA = projA?.app.url ?? "";
    expect(urlA).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);

    // 2. Start existing-folder journey under project B without killing project A
    await manager.startFolder(tempFolder, { projectId: "proj-b", waitForComplete: true });
    const projB = manager.current("proj-b");
    expect(projB?.stage).toBe("running");
    expect(projB?.source?.kind).toBe("folder");
    expect(projB?.architecture?.version).toBe(1);
    expect(projB?.app.status).toBe("running");
    expect(existsSync(join(tempFolder, "artifacts"))).toBe(false); // Never pollutes opened folder with journey artifacts

    // Both A and B live servers respond while switching projects
    const htmlB1 = await (await fetch(`${projB?.app.url}/`)).text();
    expect(htmlB1).toContain("Original Folder App");
    const healthA = (await (await fetch(`${urlA}/health`)).json()) as { ok: boolean };
    expect(healthA.ok).toBe(true);

    // Focus back to project A -> still live & watchable!
    const focusedA = await manager.focus("proj-a");
    expect(focusedA?.projectId).toBe("proj-a");
    expect(focusedA?.stage).toBe("running");
    expect(focusedA?.app.url).toBe(urlA);

    // Apply a change to existing folder project B
    await manager.act({ action: "change", projectId: "proj-b", text: "Change heading to Updated Folder App v2" });
    const projB2 = manager.current("proj-b");
    expect(projB2?.revision).toBe(2);
    expect(readFileSync(join(tempFolder, "public", "index.html"), "utf8")).toContain("Updated Folder App v2");
    const htmlB2 = await (await fetch(`${projB2?.app.url}/`)).text();
    expect(htmlB2).toContain("Updated Folder App v2");

    // Rewind folder project B back to original file contents
    const origCheckpoint = projB2?.decisions.find((d) => d.revision === 1 && d.files);
    expect(origCheckpoint).toBeDefined();
    if (origCheckpoint) {
      await manager.rewindToDecision(origCheckpoint.id, "proj-b");
      expect(readFileSync(join(tempFolder, "public", "index.html"), "utf8")).toContain("Original Folder App");
    }

    // 3. Open a saved older session snapshot -> enters the same staged journey flow and builds with real ACP on advance
    const olderSnap = {
      ...emptySnapshot(),
      type: "webApp" as const,
      text: "A neighborhood book swap shelf",
      diagramSpecs: {
        system: {
          version: 1 as const,
          id: "book-swap-arch",
          title: "Book Swap Architecture",
          type: "architecture" as const,
          nodes: [
            { id: "ui", label: "Shelf UI", role: "frontend" as const },
            { id: "api", label: "Swap API", role: "backend" as const },
          ],
          edges: [{ id: "e1", from: "ui", to: "api", label: "HTTP", kind: "normal" as const }],
        },
      },
    };
    const openedOld = await manager.openSession("proj-old", olderSnap);
    expect(openedOld.stage).toBe("shaping");
    expect(openedOld.source?.kind).toBe("saved-session");
    expect(openedOld.architecture?.id).toBe("book-swap-arch");
    manager.advance("proj-old");
    await manager.waitForSettled("proj-old");
    const builtOld = manager.current("proj-old");
    expect(builtOld?.stage).toBe("running");
    expect(builtOld?.app.status).toBe("running");

    // 4. Reload persistence: dispose manager and create a fresh manager on same dataDir -> restores projects & revives server on focus
    await manager.dispose();
    const reloaded = new JourneyManager({ dataDir, stageBeatMs: 0 });
    managers.push(reloaded);
    expect(reloaded.list().map((j) => j.projectId)).toEqual(expect.arrayContaining(["proj-a", "proj-b", "proj-old"]));
    const revivedA = await reloaded.focus("proj-a");
    expect(revivedA?.stage).toBe("running");
    expect(revivedA?.app.status).toBe("running");
    expect(revivedA?.app.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  });
});
