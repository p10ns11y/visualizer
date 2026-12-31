import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { emptySnapshot } from "@p10ns11y/sdk";
import { afterEach, describe, expect, it } from "vite-plus/test";
import {
  buildFolderEditPrompt,
  JOURNEY_ACP_CANDIDATES,
  JourneyManager,
  readCodebaseContext,
  resolveJourneyAcpAgent,
  StdioJourneyAcpClient,
  type JourneyAcpClient,
} from "./journey";
import { createSandboxBoundary } from "./sandboxBoundary";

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
    expect(state?.failureArtifact).toBe("failure.json");

    // Failure reason is persisted to disk both in failure.json and failures.jsonl
    const failureArt = manager.readArtifact("failure.json");
    expect(failureArt).not.toBeNull();
    expect(String(failureArt?.content)).toContain("Sign-in required");
    expect(existsSync(join(dir, "journeys", "failures.jsonl"))).toBe(true);
    expect(readFileSync(join(dir, "journeys", "failures.jsonl"), "utf8")).toContain("Sign-in required");
  });

  it("runs a dedicated Design stage with real design files, carries chosen design into a multi-file build, and verifies + revises before Running", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vis-journey-design-verify-"));
    dirs.push(dir);
    const seenStages: string[] = [];
    const seenPrompts: string[] = [];
    let verifyCalls = 0;

    const manager = new JourneyManager({
      dataDir: dir,
      stageBeatMs: 0,
      maxVerifyPasses: 2,
      verifyApp: async ({ outDir, revision, passIndex }) => {
        verifyCalls += 1;
        mkdirSync(outDir, { recursive: true });
        const dPath = join(
          outDir,
          `verify-desktop-v${revision}${passIndex && passIndex > 1 ? `-p${passIndex}` : ""}.png`,
        );
        const mPath = join(
          outDir,
          `verify-mobile-v${revision}${passIndex && passIndex > 1 ? `-p${passIndex}` : ""}.png`,
        );
        // Minimal valid PNG header bytes
        const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
        writeFileSync(dPath, fakePng);
        writeFileSync(mPath, fakePng);
        if (verifyCalls === 1) {
          return {
            passed: false,
            desktopScreenshotPath: dPath,
            mobileScreenshotPath: mPath,
            desktopPngBase64: fakePng.toString("base64"),
            mobilePngBase64: fakePng.toString("base64"),
            consoleErrors: [],
            pageErrors: [],
            failedRequests: [],
            overflowDesktop: 0,
            overflowMobile: 24,
            bodyTextLength: 420,
            canvas: { count: 1, visibleCount: 1, nonBlankCount: 1, detail: "1/1 visible canvas, 1 rendered" },
            interactions: [{ label: "3D View", kind: "button", ok: true, changed: true }],
            issues: ["Mobile 390px has 24px horizontal overflow."],
            summary: "Found 1 issue: Mobile 390px has 24px horizontal overflow.",
          };
        }
        return {
          passed: true,
          desktopScreenshotPath: dPath,
          mobileScreenshotPath: mPath,
          desktopPngBase64: fakePng.toString("base64"),
          mobilePngBase64: fakePng.toString("base64"),
          consoleErrors: [],
          pageErrors: [],
          failedRequests: [],
          overflowDesktop: 0,
          overflowMobile: 0,
          bodyTextLength: 480,
          canvas: { count: 1, visibleCount: 1, nonBlankCount: 1, detail: "1/1 visible canvas, 1 rendered" },
          interactions: [
            { label: "2D Plan", kind: "button", ok: true, changed: true },
            { label: "3D View", kind: "button", ok: true, changed: true },
          ],
          issues: [],
          summary: "Desktop 1280px and mobile 390px verified: 0 errors, 0 overflow, 2/2 interactions passed.",
        };
      },
      acpFactory: (cwd) => {
        let turn = 0;
        return {
          harness: "test-tools",
          label: "Test Tool SI",
          sessionId: "ses-tools-1",
          supportsImages: true,
          async start() {},
          async prompt(text, callbacks, images) {
            seenPrompts.push(text);
            turn += 1;
            if (turn === 1) {
              return `\`\`\`json
{
  "title": "Atelier Plan Studio",
  "slug": "atelier-plan-studio",
  "goalSummary": "Interactive 2D and 3D architectural planner with seasonal sunlight, wind, weather, and interior details.",
  "stack": {
    "summary": "Vite + React + TypeScript + Tailwind CSS + Three.js",
    "framework": "Vite + React + TypeScript",
    "styling": "Tailwind CSS + shadcn/ui",
    "libraries": ["three", "lucide-react"],
    "serverKind": "vite"
  },
  "plan": [
    {"id": "step-1", "title": "2D Plan Editor", "detail": "Draw walls, rooms, and interior fixtures."},
    {"id": "step-2", "title": "3D Scene", "detail": "Render live 3D structure with Three.js."},
    {"id": "step-3", "title": "Environment", "detail": "Simulate seasonal sun, wind, and weather."},
    {"id": "step-4", "title": "Verify & Polish", "detail": "Inspect 1280px and 390px screenshots."}
  ]
}
\`\`\``;
            }
            if (turn === 2) {
              return `\`\`\`json
{
  "architecture": {
    "version": 1,
    "id": "atelier-plan-arch",
    "title": "Atelier Plan Studio Architecture",
    "type": "architecture",
    "preset": "blueprint",
    "nodes": [
      {"id": "plan2d", "label": "2D Plan Editor", "sublabel": "Canvas", "role": "frontend"},
      {"id": "scene3d", "label": "3D Scene", "sublabel": "Three.js", "role": "frontend"},
      {"id": "env", "label": "Weather & Sun Engine", "sublabel": "Physics", "role": "backend"}
    ],
    "edges": [
      {"id": "e1", "from": "plan2d", "to": "scene3d", "label": "extrude", "kind": "emphasis"},
      {"id": "e2", "from": "env", "to": "scene3d", "label": "light & wind", "kind": "normal"}
    ]
  },
  "flowNodes": [
    {"id": "draw", "label": "Draft walls", "sublabel": "2D canvas", "detail": "Draw rooms", "dimensionLayer": "ui"},
    {"id": "sim", "label": "Simulate light", "sublabel": "3D WebGL", "detail": "Adjust season & wind", "dimensionLayer": "runtime"}
  ],
  "flowEdges": [{"from": "draw", "to": "sim", "label": "preview 3D", "kind": "emphasis"}]
}
\`\`\``;
            }
            if (turn === 3) {
              // Dedicated Design stage writes real full-fidelity design references (> 1600 chars!) directly inside cwd/design/
              mkdirSync(join(cwd, "design/candidates/daylight-drafting"), { recursive: true });
              mkdirSync(join(cwd, "design/candidates/obsidian-cad"), { recursive: true });
              writeFileSync(
                join(cwd, "design/direction.md"),
                "# Daylight Drafting\nTokens: --paper: #f6f2ea; --ink: #1a1917; --sun-gold: #d97706;\n",
                "utf8",
              );
              const richHtml = `<!doctype html><html><head><title>Daylight Drafting</title><style>:root{--paper:#f6f2ea;--ink:#1a1917}</style></head><body><h1>Daylight Drafting Studio</h1>${"<!-- rich design tokens & layout reference -->\n".repeat(45)}</body></html>`;
              writeFileSync(join(cwd, "design/candidates/daylight-drafting/index.html"), richHtml, "utf8");
              writeFileSync(
                join(cwd, "design/candidates/obsidian-cad/index.html"),
                `<!doctype html><html><head><title>Obsidian CAD</title></head><body><h1>Obsidian CAD Atelier</h1></body></html>`,
                "utf8",
              );
              callbacks?.onToolCall?.({
                toolCallId: "tc-design-1",
                title: "write",
                kind: "edit",
                status: "completed",
                path: join(cwd, "design/candidates/daylight-drafting/index.html"),
              });
              return `\`\`\`json
{
  "skillsUsed": ["impeccable"],
  "candidates": [
    {
      "id": "daylight-drafting",
      "name": "Daylight Drafting",
      "tagline": "Warm vellum 2D drafting paper paired with bright daylight 3D solar view",
      "rationale": "Ideal for reading architectural annotations and shadow studies",
      "accentGem": "topaz",
      "layoutStyle": "atelier",
      "previewPath": "design/candidates/daylight-drafting/index.html",
      "designBrief": "Paper #f6f2ea, charcoal ink #1a1917, solar amber #d97706"
    },
    {
      "id": "obsidian-cad",
      "name": "Obsidian CAD",
      "tagline": "High-contrast dark drafting viewport with glowing wind vectors",
      "rationale": "Highlights wind particles and luminous seasonal sun arcs",
      "accentGem": "sapphire",
      "layoutStyle": "blueprint",
      "previewPath": "design/candidates/obsidian-cad/index.html",
      "designBrief": "Slate #0f172a, frost ink #f1f5f9, wind cyan #38bdf8"
    }
  ]
}
\`\`\``;
            }
            if (turn === 4) {
              // Build turn writes a multi-file project inside cwd using its tools (with a dev script in package.json)
              mkdirSync(join(cwd, "src"), { recursive: true });
              writeFileSync(
                join(cwd, "package.json"),
                JSON.stringify({ name: "atelier-plan-studio", type: "module", scripts: { dev: "node src/dev.mjs" } }),
                "utf8",
              );
              writeFileSync(
                join(cwd, "src/app.html"),
                "<!doctype html><html><body><h1>Atelier Plan Studio</h1><p>v1 initial</p></body></html>\n",
                "utf8",
              );
              writeFileSync(
                join(cwd, "src/dev.mjs"),
                `import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const server = createServer((_req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(readFileSync(join(process.cwd(), "src/app.html"), "utf8"));
});
server.listen(0, "127.0.0.1", () => {
  process.stdout.write("Local: http://127.0.0.1:" + server.address().port + "\\n");
});
process.on("SIGTERM", () => server.close(() => process.exit(0)));
`,
                "utf8",
              );
              callbacks?.onToolCall?.({
                toolCallId: "tc-build-1",
                title: "write",
                kind: "edit",
                status: "completed",
                path: join(cwd, "src/app.html"),
              });
              return "Multi-file project built cleanly.";
            }
            // Turn 5: revision turn receives desktop + mobile screenshots and fixes mobile overflow!
            expect(images?.length).toBe(2);
            expect(text).toContain("Mobile 390px has 24px horizontal overflow");
            writeFileSync(
              join(cwd, "src/app.html"),
              "<!doctype html><html><body><h1>Atelier Plan Studio</h1><p>v1 revised zero-overflow</p></body></html>\n",
              "utf8",
            );
            return "Fixed mobile overflow and verified cleanly.";
          },
          async stop() {},
        };
      },
      onUpdate: (journey) => {
        if (seenStages[seenStages.length - 1] !== journey.stage) seenStages.push(journey.stage);
      },
    });
    managers.push(manager);

    await manager.start("App that draws building plans, 2D and 3D with weather and light", {
      waitForComplete: true,
    });
    const state = manager.current();
    expect(state).not.toBeNull();
    if (!state) return;

    expect(seenStages).toEqual(["understanding", "shaping", "designing", "building", "running"]);
    expect(state.stage).toBe("running");
    expect(state.stack?.libraries).toContain("three");
    expect(state.designSkillsUsed).toContain("impeccable");
    // Un-truncated full-fidelity candidate HTML (> 1600 chars!) served from disk
    const preview = manager.renderCandidatePreview("daylight-drafting");
    expect(preview && preview.length > 1800).toBe(true);
    // Build prompt carried over the chosen design direction & preview file!
    expect(seenPrompts[3]).toContain("design/candidates/daylight-drafting/index.html");
    expect(seenPrompts[3]).toContain("Paper #f6f2ea");
    // Verify + revise ran BEFORE Running!
    expect(verifyCalls).toBe(2);
    expect(state.verification?.passed).toBe(true);
    expect(state.verification?.revisionPasses).toBe(1);
    const liveHtml = await (await fetch(`${state.app.url}/`)).text();
    expect(liveHtml).toContain("v1 revised zero-overflow");
    // Binary PNG verification screenshot artifact is readable
    const shotArt = state.verification?.desktopScreenshot
      ? manager.readArtifact(state.verification.desktopScreenshot)
      : null;
    expect(shotArt?.contentType).toBe("image/png");
    expect(Buffer.isBuffer(shotArt?.content)).toBe(true);
  });

  it("resets the inactivity timeout while ACP streams activity and times out cleanly when silent", async () => {
    const dir = mkdtempSync(join(tmpdir(), "vis-acp-inactivity-"));
    dirs.push(dir);
    const scriptPath = join(dir, "mock-acp.mjs");
    writeFileSync(
      scriptPath,
      `import { createInterface } from "node:readline";
createInterface({ input: process.stdin }).on("line", (line) => {
  const msg = JSON.parse(line);
  if (msg.method === "initialize") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { agentCapabilities: { promptCapabilities: { image: true } } } }) + "\\n");
  } else if (msg.method === "session/new") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { sessionId: "s-1" } }) + "\\n");
  } else if (msg.method === "session/prompt") {
    const txt = msg.params.prompt[0].text;
    if (txt === "keep-alive") {
      // Emit 4 chunks spaced 120ms apart (total 480ms > 300ms inactivityTimeoutMs!) then complete.
      let count = 0;
      const iv = setInterval(() => {
        count += 1;
        process.stdout.write(JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: { update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "ok-" + count + " " } } } }) + "\\n");
        if (count >= 4) {
          clearInterval(iv);
          process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "end_turn" } }) + "\\n");
        }
      }, 120);
    }
    // For "stall", emit nothing so inactivity timeout fires.
  }
});
`,
      "utf8",
    );

    const boundary = createSandboxBoundary(dir, { origin: "test" });
    const client = new StdioJourneyAcpClient(
      { id: "mock", label: "Mock SI", command: process.execPath, args: [scriptPath] },
      dir,
      boundary,
      { inactivityTimeoutMs: 300 },
    );
    await client.start();
    expect(client.supportsImages).toBe(true);

    // Active streaming longer than 300ms total succeeds because inactivity timer resets on each chunk!
    const activeReply = await client.prompt("keep-alive");
    expect(activeReply).toContain("ok-4");

    // Genuine silence triggers inactivity timeout!
    await expect(client.prompt("stall")).rejects.toThrow(/became inactive/i);
    await client.stop();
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
      [
        `\`\`\`json
{
  "candidates": [
    {
      "id": "shelf-clean",
      "name": "Shelf Clean",
      "tagline": "Warm wood shelf cards",
      "rationale": "Easy browsing",
      "previewHtml": "<!doctype html><html><body><h1>Shelf Clean</h1></body></html>"
    }
  ]
}
\`\`\``,
        turnBuildServer("saved-v1"),
      ],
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

  it("scans monorepos breadth-first without sensitive paths, records redacted acp-trace.json, and tracks tool edits on deep files", async () => {
    const repoDir = mkdtempSync(join(tmpdir(), "vis-monorepo-scan-"));
    const dataDir = mkdtempSync(join(tmpdir(), "vis-monorepo-data-"));
    dirs.push(repoDir, dataDir);

    // Create >130 files inside apps/desktop/src/noise/ so a DFS scanner would starve root package.json & packages/core.
    mkdirSync(join(repoDir, "apps", "desktop", "src", "noise"), { recursive: true });
    for (let i = 0; i < 135; i++) {
      writeFileSync(
        join(repoDir, "apps", "desktop", "src", "noise", `mod-${String(i).padStart(3, "0")}.ts`),
        `export const n = ${i};\n`,
      );
    }
    mkdirSync(join(repoDir, "apps", "desktop", "src", "view"), { recursive: true });
    writeFileSync(
      join(repoDir, "apps", "desktop", "src", "view", "discover.tsx"),
      "export const Discover = () => 'v1';\n",
    );
    mkdirSync(join(repoDir, "packages", "core", "src"), { recursive: true });
    writeFileSync(join(repoDir, "packages", "core", "package.json"), JSON.stringify({ name: "@app/core" }));
    writeFileSync(join(repoDir, "packages", "core", "src", "index.ts"), "export const core = true;\n");
    mkdirSync(join(repoDir, "data", "distillation"), { recursive: true });
    writeFileSync(join(repoDir, "data", "distillation", "private-cv.txt"), "SHOULD NEVER BE SCANNED\n");
    writeFileSync(
      join(repoDir, "package.json"),
      JSON.stringify({ name: "mono-test", scripts: { dev: "node server.mjs" } }),
    );
    writeFileSync(join(repoDir, "README.md"), "# Mono Test\n");
    writeFileSync(
      join(repoDir, "server.mjs"),
      `import { createServer } from "node:http";
const s = createServer((_req, res) => { res.writeHead(200, { "content-type": "text/html" }); res.end("<html><body><h1>Mono</h1></body></html>"); });
s.listen(0, "127.0.0.1", () => process.stdout.write("http://127.0.0.1:" + s.address().port + "\\n"));
process.on("SIGTERM", () => s.close(() => process.exit(0)));
`,
    );

    const boundary = createSandboxBoundary(repoDir, { origin: "test.monorepo" });
    const ctx = readCodebaseContext(boundary);
    expect(ctx.tree).toContain("package.json");
    expect(ctx.tree).toContain("README.md");
    expect(ctx.tree).toContain("packages/core/package.json");
    expect(ctx.tree.some((p) => p.includes("distillation"))).toBe(false);
    expect(ctx.files.map((f) => f.path)).toContain("package.json");

    // Verify tool-driven edit on deep file (>60 files) + acp-trace.json + browser verify hook
    let turn = 0;
    let verifyCalled = 0;
    const manager = new JourneyManager({
      dataDir,
      stageBeatMs: 0,
      acpFactory: () => ({
        harness: "test-acp",
        label: "Test SI",
        sessionId: "ses-mono-1",
        async start() {},
        async prompt(_text, callbacks) {
          turn += 1;
          if (turn === 1) return TURN_1_PLAN;
          if (turn === 2) return TURN_2_SHAPE;
          const target = join(repoDir, "apps", "desktop", "src", "view", "discover.tsx");
          callbacks?.onToolCall?.({
            toolCallId: "tc-1",
            title: "edit",
            kind: "edit",
            status: "in_progress",
            path: target,
          });
          writeFileSync(target, "export const Discover = () => 'v2-updated';\n");
          callbacks?.onToolCall?.({
            toolCallId: "tc-1",
            title: "edit",
            kind: "edit",
            status: "completed",
            path: target,
          });
          return "Updated discover.tsx";
        },
        async stop() {},
      }),
      verifyApp: async () => {
        verifyCalled += 1;
        return {
          passed: true,
          consoleErrors: [],
          pageErrors: [],
          failedRequests: [],
          overflowDesktop: 0,
          overflowMobile: 0,
          bodyTextLength: 40,
          canvas: { count: 0, visibleCount: 0, nonBlankCount: 0, detail: "No canvas" },
          interactions: [{ label: "Stage Role", kind: "button", ok: true, changed: true }],
          issues: [],
          summary: "Desktop 1280px and mobile 390px verified: 0 errors, 0 overflow.",
        };
      },
    });
    managers.push(manager);

    await manager.startFolder(repoDir, { projectId: "mono-1", waitForComplete: true });
    await manager.act({ action: "change", projectId: "mono-1", text: "Update discover view" });

    const cur = manager.current("mono-1");
    expect(cur?.revision).toBe(2);
    expect(verifyCalled).toBe(1);
    expect(cur?.verification?.passed).toBe(true);
    const trace = manager.readArtifact("acp-trace.json", "mono-1");
    expect(trace).not.toBeNull();
    const parsedTrace = JSON.parse(String(trace?.content)) as { turns: Array<{ stage: string }> };
    expect(parsedTrace.turns.map((t) => t.stage)).toEqual(["folder-understanding", "folder-shaping", "folder-edit"]);
  });

  it("includes agy in JOURNEY_ACP_CANDIDATES, resolves it via VISUALIZER_JOURNEY_ACP, and passes model via set_config_option", async () => {
    const agyEntry = JOURNEY_ACP_CANDIDATES.find((c) => c.id === "agy");
    expect(agyEntry).toEqual({
      id: "agy",
      label: "Antigravity",
      command: "agy",
      args: ["acp"],
      checkBin: "agy",
    });

    // Create a temporary bin dir with an executable mock agy script that speaks minimal ACP and logs calls
    const binDir = mkdtempSync(join(tmpdir(), "vis-agy-bin-"));
    const appDir = mkdtempSync(join(tmpdir(), "vis-agy-app-"));
    const logFile = join(appDir, "rpc.jsonl");
    dirs.push(binDir, appDir);

    const mockAgyPath = join(binDir, "agy");
    writeFileSync(
      mockAgyPath,
      `#!${process.execPath}
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";
const logFile = process.env.MOCK_AGY_RPC_LOG;
const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
  const msg = JSON.parse(line);
  if (logFile) appendFileSync(logFile, JSON.stringify({ args: process.argv.slice(2), method: msg.method, params: msg.params }) + "\\n");
  if (msg.method === "initialize") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { protocolVersion: 1, agentCapabilities: { promptCapabilities: { image: true } } } }) + "\\n");
  } else if (msg.method === "session/new") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { sessionId: "agy-ses-1" } }) + "\\n");
  } else if (msg.method === "session/set_config_option") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { configOptions: [{ id: "model", currentValue: msg.params?.value }] } }) + "\\n");
  } else if (msg.method === "session/prompt") {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", method: "session/update", params: { sessionId: "agy-ses-1", update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "ok" } } } }) + "\\n");
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: { stopReason: "end_turn" } }) + "\\n");
  }
});
`,
      { mode: 0o755 },
    );

    const env = {
      ...process.env,
      PATH: `${binDir}:${process.env.PATH ?? ""}`,
      VISUALIZER_JOURNEY_ACP: "agy",
    };
    const resolved = resolveJourneyAcpAgent({ env });
    expect(resolved).toEqual({
      id: "agy",
      label: "Antigravity",
      command: "agy",
      args: ["acp"],
    });

    const prevPath = process.env.PATH;
    const prevLog = process.env.MOCK_AGY_RPC_LOG;
    const prevRecord = process.env.VISUALIZER_ACP_RECORD;
    const recordFile = join(appDir, "acp-record.jsonl");
    process.env.PATH = `${binDir}:${prevPath ?? ""}`;
    process.env.MOCK_AGY_RPC_LOG = logFile;
    process.env.VISUALIZER_ACP_RECORD = recordFile;
    const boundary = createSandboxBoundary(appDir, { origin: "test.agy" });
    const client = new StdioJourneyAcpClient(resolved!, appDir, boundary, { model: "gemini-4-neon-high" });
    try {
      await client.start();
      const reply = await client.prompt("ping");
      expect(reply).toBe("ok");
      expect(client.sessionId).toBe("agy-ses-1");
      expect(client.supportsImages).toBe(true);
    } finally {
      await client.stop();
      if (prevPath === undefined) delete process.env.PATH;
      else process.env.PATH = prevPath;
      if (prevLog === undefined) delete process.env.MOCK_AGY_RPC_LOG;
      else process.env.MOCK_AGY_RPC_LOG = prevLog;
      if (prevRecord === undefined) delete process.env.VISUALIZER_ACP_RECORD;
      else process.env.VISUALIZER_ACP_RECORD = prevRecord;
    }

    const calls = readFileSync(logFile, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as { args: string[]; method: string; params?: Record<string, unknown> });
    expect(calls[0]?.args).toEqual(["acp"]);
    expect(calls.map((c) => c.method)).toEqual(["initialize", "session/new", "session/set_config_option", "session/prompt"]);
    expect(calls[2]?.params).toEqual({
      sessionId: "agy-ses-1",
      configId: "model",
      value: "gemini-4-neon-high",
    });
    expect(existsSync(recordFile)).toBe(true);
    expect(readFileSync(recordFile, "utf8")).toContain("agent_message_chunk");
  });

  it("boots and verifies the target workspace app in a monorepo and omits opinionated localStorage/root build instructions from folder-edit prompts", async () => {
    const repoDir = mkdtempSync(join(tmpdir(), "vis-mono-target-"));
    const dataDir = mkdtempSync(join(tmpdir(), "vis-mono-target-data-"));
    dirs.push(repoDir, dataDir);

    writeFileSync(
      join(repoDir, "package.json"),
      JSON.stringify({
        name: "mono-study",
        workspaces: ["apps/*"],
        scripts: { dev: "node desktop-server.mjs" },
      }),
    );
    writeFileSync(
      join(repoDir, "desktop-server.mjs"),
      `import { createServer } from "node:http";
const s = createServer((_req, res) => { res.writeHead(200, { "content-type": "text/html" }); res.end("<html><body><h1>Desktop Shell</h1></body></html>"); });
s.listen(0, "127.0.0.1", () => process.stdout.write("READY http://127.0.0.1:" + s.address().port + "\\n"));
process.on("SIGTERM", () => s.close(() => process.exit(0)));
`,
    );
    mkdirSync(join(repoDir, "apps", "desktop"), { recursive: true });
    writeFileSync(
      join(repoDir, "apps", "desktop", "package.json"),
      JSON.stringify({ name: "@study/desktop", scripts: { dev: "node ../../desktop-server.mjs" } }),
    );
    mkdirSync(join(repoDir, "apps", "web", "src"), { recursive: true });
    writeFileSync(
      join(repoDir, "apps", "web", "package.json"),
      JSON.stringify({ name: "@study/web", scripts: { dev: "node web-server.mjs" } }),
    );
    writeFileSync(join(repoDir, "apps", "web", "src", "App.tsx"), "export const App = () => 'v1';\n");
    writeFileSync(
      join(repoDir, "apps", "web", "web-server.mjs"),
      `import { createServer } from "node:http";
const s = createServer((_req, res) => { res.writeHead(200, { "content-type": "text/html" }); res.end("<html><body><h1>Web Direction Screen</h1></body></html>"); });
s.listen(0, "127.0.0.1", () => process.stdout.write("READY http://127.0.0.1:" + s.address().port + "\\n"));
process.on("SIGTERM", () => s.close(() => process.exit(0)));
`,
    );

    const staticPrompt = buildFolderEditPrompt({
      title: "mono-study",
      changeRequest: "Fix apps/web without storing anything unless opted in.",
      codebaseBlock: "apps/web/src/App.tsx",
    });
    expect(staticPrompt).not.toMatch(/localStorage/i);
    expect(staticPrompt).not.toContain("pnpm run type-check");
    expect(staticPrompt).not.toContain("pnpm run build");

    let turn = 0;
    let editPromptSeen = "";
    const verifiedHtmls: string[] = [];

    const manager = new JourneyManager({
      dataDir,
      stageBeatMs: 0,
      acpFactory: () => ({
        harness: "test-acp",
        label: "Test SI",
        sessionId: "ses-mono-target",
        async start() {},
        async prompt(text, callbacks) {
          turn += 1;
          if (turn === 1) return TURN_1_PLAN;
          if (turn === 2) return TURN_2_SHAPE;
          editPromptSeen = text;
          const target = join(repoDir, "apps", "web", "src", "App.tsx");
          callbacks?.onToolCall?.({
            toolCallId: "tc-web",
            title: "edit",
            kind: "edit",
            status: "completed",
            path: target,
          });
          writeFileSync(target, "export const App = () => 'v2-web';\n");
          return "Updated apps/web/src/App.tsx";
        },
        async stop() {},
      }),
      verifyApp: async ({ url }) => {
        const html = await (await fetch(`${url}/`)).text();
        verifiedHtmls.push(html);
        return {
          passed: true,
          consoleErrors: [],
          pageErrors: [],
          failedRequests: [],
          overflowDesktop: 0,
          overflowMobile: 0,
          bodyTextLength: html.length,
          canvas: { count: 0, visibleCount: 0, nonBlankCount: 0, detail: "No canvas" },
          interactions: [],
          issues: [],
          summary: "Verified apps/web live.",
        };
      },
    });
    managers.push(manager);

    await manager.startFolder(repoDir, { projectId: "mono-web", waitForComplete: true });
    await manager.act({
      action: "change",
      projectId: "mono-web",
      text: "Fix direction screen in apps/web. Leave apps/desktop untouched.",
    });

    const cur = manager.current("mono-web");
    expect(editPromptSeen).not.toMatch(/localStorage/i);
    expect(editPromptSeen).not.toContain("pnpm run type-check");
    expect(editPromptSeen).not.toContain("pnpm run build");
    expect(editPromptSeen).toContain(".visualizer-scratch");
    expect(editPromptSeen).toContain("$VISUALIZER_SCRATCH_DIR");
    expect(existsSync(join(repoDir, ".visualizer-scratch"))).toBe(true);
    expect(cur?.source?.kind === "folder" ? cur.source.previewCommand : "").toContain("apps/web");
    expect(verifiedHtmls).toHaveLength(1);
    expect(verifiedHtmls[0]).toContain("Web Direction Screen");
    expect(verifiedHtmls[0]).not.toContain("Desktop Shell");
    const liveHtml = await (await fetch(`${cur?.app.url}/`)).text();
    expect(liveHtml).toContain("Web Direction Screen");
  });

  it("shows waiting on person and not verified when an unanswered consent prompt ends the SI turn", async () => {
    const repoDir = mkdtempSync(join(tmpdir(), "vis-consent-wait-"));
    const dataDir = mkdtempSync(join(tmpdir(), "vis-consent-wait-data-"));
    dirs.push(repoDir, dataDir);

    writeFileSync(
      join(repoDir, "package.json"),
      JSON.stringify({ name: "consent-app", scripts: { dev: "node server.mjs" } }),
    );
    writeFileSync(
      join(repoDir, "server.mjs"),
      `import { createServer } from "node:http";
const s = createServer((_req, res) => { res.writeHead(200, { "content-type": "text/html" }); res.end("<html><body><h1>Consent App</h1></body></html>"); });
s.listen(0, "127.0.0.1", () => process.stdout.write("READY http://127.0.0.1:" + s.address().port + "\\n"));
process.on("SIGTERM", () => s.close(() => process.exit(0)));
`,
    );
    writeFileSync(join(repoDir, "index.ts"), "export const v = 1;\n");

    let turn = 0;
    let verifyCalled = 0;

    const manager = new JourneyManager({
      dataDir,
      stageBeatMs: 0,
      consentTimeoutMs: 40,
      acpFactory: (_cwd, ctx) => ({
        harness: "test-acp",
        label: "Test SI",
        sessionId: "ses-consent-1",
        async start() {},
        async prompt(_text, callbacks) {
          turn += 1;
          if (turn === 1) return TURN_1_PLAN;
          if (turn === 2) return TURN_2_SHAPE;
          const file = join(repoDir, "index.ts");
          callbacks?.onToolCall?.({
            toolCallId: "tc-edit-1",
            title: "edit",
            kind: "edit",
            status: "completed",
            path: file,
          });
          writeFileSync(file, "export const v = 2;\n");
          // Request consent for an outside path and never answer it; after timeout SI ends the turn
          const allowed = await ctx?.onConsent(
            {
              decision: "consent",
              reason: "Command targets a path outside the app sandbox.",
              scope: "outside",
              risk: "irreversible",
              title: "Consent required for shell command",
              detail: "Command targets a path outside the app sandbox.",
              command: "KD_SHOT_DIR=/outside/shots pnpm test:e2e",
            },
            { toolCallId: "tc-consent-1", kind: "execute", title: "bash" },
          );
          expect(allowed).toBe(false);
          return "Stopped after consent was not answered.";
        },
        async stop() {},
      }),
      verifyApp: async () => {
        verifyCalled += 1;
        return {
          passed: true,
          consoleErrors: [],
          pageErrors: [],
          failedRequests: [],
          overflowDesktop: 0,
          overflowMobile: 0,
          bodyTextLength: 40,
          canvas: { count: 0, visibleCount: 0, nonBlankCount: 0, detail: "No canvas" },
          interactions: [],
          issues: [],
          summary: "Should not run",
        };
      },
    });
    managers.push(manager);

    await manager.startFolder(repoDir, { projectId: "consent-1", waitForComplete: true });
    await manager.act({ action: "change", projectId: "consent-1", text: "Apply edit and capture shots" });

    const cur = manager.current("consent-1");
    expect(cur?.stage).not.toBe("running");
    expect(cur?.stage).toBe("building");
    expect(cur?.paused).toBe(true);
    expect(cur?.si.working).toBe(false);
    expect(cur?.verification).toBeUndefined();
    expect(verifyCalled).toBe(0);
    expect(cur?.statusLine).toMatch(/Waiting on you/i);
    expect(cur?.statusLine).toMatch(/Not verified/i);
    expect(cur?.approvals.some((a) => a.status === "pending" && a.toolCallId === "tc-consent-1")).toBe(true);
    expect(cur?.evidence.some((e) => e.verdict === "pending" && /Waiting on person/i.test(e.check))).toBe(true);
  });
});
