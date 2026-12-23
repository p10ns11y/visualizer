import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");

function read(path) {
  return readFileSync(resolve(root, path), "utf8");
}

function sliceBalanced(source, openIndex) {
  let depth = 0;
  for (let i = openIndex; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return source.slice(openIndex, i + 1);
    }
  }
  return source.slice(openIndex);
}

function updaterBodies(source) {
  const bodies = [];
  const starts = source.matchAll(/set[A-Z]\w*\(\s*(?:\([^)]*\)|[A-Za-z_]\w*)\s*=>\s*\{/g);
  for (const match of starts) {
    const open = source.indexOf("{", match.index ?? 0);
    if (open >= 0) bodies.push(sliceBalanced(source, open));
  }
  return bodies;
}

function functionBody(source, name) {
  const match = source.match(new RegExp(String.raw`(?:export\s+)?function\s+${name}\s*\(`));
  if (!match || match.index == null) return "";
  const open = source.indexOf("{", match.index);
  return open >= 0 ? sliceBalanced(source, open) : "";
}

export function findUpdaterThenRead(source, path = "source") {
  const findings = [];
  for (const body of updaterBodies(source)) {
    for (const match of body.matchAll(/\b([A-Za-z_][\w]*)\s*=/g)) {
      const name = match[1];
      if (name === "const" || name === "let") continue;
      const declared = new RegExp(String.raw`\blet\s+${name}\b`).test(source);
      if (!declared) continue;
      const after = source.slice(source.indexOf(body) + body.length, source.indexOf(body) + body.length + 240);
      if (new RegExp(String.raw`\b${name}\b`).test(after)) {
        findings.push(`updater-then-read ${path} ${name}`);
      }
    }
  }
  return findings;
}

export function findUpdaterSideEffect(source, path = "source") {
  const findings = [];
  for (const body of updaterBodies(source)) {
    if (/\b(saveProjects|saveWorkspaceProject|setStatus|localStorage|fetch)\b/.test(body)) {
      findings.push(`updater-side-effect ${path}`);
    }
  }
  return findings;
}

export function findStatusObjectBind(source, path = "source") {
  const findings = [];
  const effects = source.matchAll(/useEffect\(\s*\(\)\s*=>\s*\{([\s\S]*?)\},\s*\[([^\]]*)\]\s*\)/g);
  for (const match of effects) {
    const body = match[1] ?? "";
    const deps = match[2] ?? "";
    if (!/\bsetElyxFile\b/.test(body)) continue;
    if (/\belyxStatus\b/.test(deps) || /(^|,\s*)state(\s*,|$)/.test(deps)) {
      findings.push(`status-object-bind ${path}`);
    }
  }
  return findings;
}

function hiddenSelectors(css) {
  const hidden = new Set();
  const blocks = css.matchAll(/([^{}]+)\{([^{}]*display\s*:\s*none[^{}]*)\}/g);
  for (const match of blocks) {
    for (const selector of (match[1] ?? "").split(",")) {
      const trimmed = selector.trim();
      if (trimmed) hidden.add(trimmed);
    }
  }
  return hidden;
}

export function findHiddenClickTarget(html, path = "source") {
  const findings = [];
  const style = html.match(/<style>([\s\S]*?)<\/style>/i)?.[1] ?? "";
  const hidden = hiddenSelectors(style);
  const aliases = new Map();
  for (const match of html.matchAll(/(?:const|let|var)\s+(\w+)\s*=\s*document\.getElementById\(["']([^"']+)["']\)/g)) {
    aliases.set(match[1], match[2]);
  }
  const writes = html.matchAll(/(?:getElementById\(["']([^"']+)["']\)|(\w+))\.textContent\s*=/g);
  for (const match of writes) {
    const id = match[1] ?? aliases.get(match[2] ?? "");
    if (!id) continue;
    const tag = html.match(new RegExp(`<[^>]*\\bid=["']${id}["'][^>]*>`, "i"))?.[0] ?? "";
    const className = tag.match(/\bclass=["']([^"']+)["']/)?.[1] ?? "";
    const selectors = [
      `#${id}`,
      ...className
        .split(/\s+/)
        .filter(Boolean)
        .map((name) => `.${name}`),
    ];
    if (selectors.some((selector) => hidden.has(selector))) {
      findings.push(`hidden-click-target ${path} #${id}`);
    }
  }
  return findings;
}

export function findKilnShortHeight(html, path = "design/examples/kiln/index.html") {
  const findings = [];
  if (!/@media\s*\(max-height:\s*520px\)/.test(html)) {
    findings.push(`kiln-short-height ${path} missing-query`);
  }
  if (!/\.hero[\s\S]{0,180}overflow:\s*hidden/.test(html)) {
    findings.push(`kiln-short-height ${path} missing-clip`);
  }
  if (/@media\s*\(max-height:\s*520px\)[\s\S]*?\.note\s*\{[^}]*display:\s*none/.test(html)) {
    findings.push(`kiln-short-height ${path} hidden-note`);
  }
  return findings;
}

function machineState(machine, name, nextName) {
  const start = machine.indexOf(`${name}:`);
  const end = nextName ? machine.indexOf(`${nextName}:`) : machine.length;
  return start >= 0 && end > start ? machine.slice(start, end) : "";
}

export function findFailedSaveShownSaved(machine, view, path = "workspaceStore") {
  const findings = [];
  const failed = machine.match(/SAVE_FAILED:\s*\{\s*target:\s*"([^"]+)"/);
  const saved = machine.match(/SAVED:\s*\{\s*target:\s*"([^"]+)"/);
  if (failed && saved && failed[1] === saved[1]) {
    findings.push(`failed-save-same-state ${path}`);
  }
  if (!/\bstorePhase\b/.test(view) || /MonoLabel[\s\S]{0,80}>\s*Saved\s*</.test(view)) {
    findings.push(`static-saved-label ${path}`);
  }
  if (failed && failed[1] !== "ready" && !view.includes(`"${failed[1]}"`) && !view.includes("Unsaved")) {
    findings.push(`failed-save-label ${path}`);
  }
  for (const [name, next] of [
    ["ready", "saving"],
    ["saving", "unsaved"],
    ["unsaved", "offline"],
  ]) {
    const block = machineState(machine, name, next);
    if (!/SAVE_FAILED:\s*\{\s*target:\s*"unsaved"/.test(block)) {
      findings.push(`dropped-save-failed ${path} ${name}`);
    }
  }
  return findings;
}

export function findStaleSaveReply(source, path = "board") {
  if (!/\bsaveSeq\b/.test(source) || !/seq !== saveSeq\.current/.test(source)) {
    return [`stale-save-reply ${path}`];
  }
  return [];
}

export function findProbeOverwrite(source, path = "board") {
  const at = source.indexOf("fetchElyxStatus");
  if (at < 0) return [`probe-overwrite ${path} missing-probe`];
  const slice = source.slice(at, at + 800);
  if (/\bsetElyxFile\(/.test(slice) && !/\belyxChosenRef\b/.test(slice)) {
    return [`probe-overwrite ${path}`];
  }
  return [];
}

export function findMissingSelfTransition(machine, path = "designFace") {
  const findings = [];
  const designAt = machine.indexOf("design:");
  const previewAt = machine.indexOf("preview:");
  const design = designAt >= 0 && previewAt > designAt ? machine.slice(designAt, previewAt) : "";
  const preview = previewAt >= 0 ? machine.slice(previewAt) : "";
  if (!/SHOW_DESIGN:\s*\{\s*target:\s*"design"/.test(design)) {
    findings.push(`missing-self-transition ${path} SHOW_DESIGN`);
  }
  if (!/SHOW_PREVIEW:\s*\{\s*target:\s*"preview"/.test(preview)) {
    findings.push(`missing-self-transition ${path} SHOW_PREVIEW`);
  }
  return findings;
}

export function findWriteAdmission(store, server, path = "workspace-write") {
  const findings = [];
  if (!/from "@adaptate\/core\/result"/.test(store) || !/\bparse\(/.test(store)) {
    findings.push(`missing-adaptate-parse ${path}`);
  }
  if (!/export function isProjectId[\s\S]{0,120}typeof value === "string"/.test(store)) {
    findings.push(`missing-string-id ${path}`);
  }
  if (!/admitProjectWrite\(putBody\)/.test(server)) {
    findings.push(`missing-project-admit ${path}`);
  }
  return findings;
}

export function findStoreIoAmplification(store, server, path = "machine-store") {
  const findings = [];
  const atomic = functionBody(store, "atomicWrite");
  if (!/randomUUID\(/.test(atomic)) findings.push(`shared-temp-name ${path}`);
  const session = functionBody(store, "writeSession");
  if (/readWorkspace\(/.test(session)) findings.push(`session-rescans-projects ${path}`);
  const examples = server.match(/path\.startsWith\("\/runner\/examples\/"\)[\s\S]{0,500}/)?.[0] ?? "";
  if (/ensureStore\(/.test(examples)) findings.push(`examples-reseed ${path}`);
  return findings;
}

export function findDurabilityGaps(store, bind, cli, copyAssets, path = "durability") {
  const findings = [];
  if (!/migrateLegacyHistory\(/.test(store) || !/legacyDataDir\(/.test(store)) {
    findings.push(`missing-history-migration ${path}`);
  }
  if (!/state\.exampleKey/.test(bind)) findings.push(`missing-example-key ${path}`);
  if (!/assets\/examples\.json/.test(cli) || !/copy-assets\.mjs/.test(copyAssets)) {
    findings.push(`missing-cli-assets ${path}`);
  }
  return findings;
}

function exampleHtmlFiles() {
  const dir = resolve(root, "design/examples");
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `design/examples/${entry.name}/index.html`);
}

export function checkMisses({
  boardSource = read("apps/web/src/features/board/index.tsx"),
  machineSource = read("apps/web/src/features/board/workspaceStoreMachine.ts"),
  viewSource = read("apps/web/src/features/board/BoardView.tsx"),
  designFace = read("apps/web/src/features/board/designFaceMachine.ts"),
  storeSource = read("packages/runner/src/store.ts"),
  serverSource = read("packages/runner/src/server.ts"),
  bindSource = read("apps/web/src/features/board/exampleBind.ts"),
  cliSource = read("packages/cli/src/bin.ts"),
  cliPackage = read("packages/cli/package.json"),
  kilnHtml = read("design/examples/kiln/index.html"),
  examples = exampleHtmlFiles().map((path) => ({ path, html: read(path) })),
} = {}) {
  const findings = [
    ...findWriteAdmission(storeSource, serverSource),
    ...findStoreIoAmplification(storeSource, serverSource),
    ...findStatusObjectBind(boardSource, "apps/web/src/features/board/index.tsx"),
    ...findKilnShortHeight(kilnHtml),
    ...findUpdaterSideEffect(boardSource, "apps/web/src/features/board/index.tsx"),
    ...findUpdaterThenRead(boardSource, "apps/web/src/features/board/index.tsx"),
    ...findFailedSaveShownSaved(machineSource, viewSource),
    ...findStaleSaveReply(boardSource, "apps/web/src/features/board/index.tsx"),
    ...findProbeOverwrite(boardSource, "apps/web/src/features/board/index.tsx"),
    ...findMissingSelfTransition(designFace),
    ...findDurabilityGaps(storeSource, bindSource, cliSource, cliPackage),
    ...examples.flatMap((example) => findHiddenClickTarget(example.html, example.path)),
  ];
  return [...new Set(findings)].sort((a, b) => a.localeCompare(b));
}

const seeded = [
  {
    name: "missing-adaptate-parse",
    expectPrefix: "missing-adaptate-parse",
    run: () =>
      findWriteAdmission(
        "export function isProjectId(value) { return PROJECT_ID.test(value); }",
        "putBody as StoreProject",
      ),
  },
  {
    name: "shared-temp-name",
    expectPrefix: "shared-temp-name",
    run: () =>
      findStoreIoAmplification(
        "function atomicWrite(file, body) { const tmp = `${file}.${process.pid}.tmp`; }\nfunction writeSession() { return readWorkspace(); }",
        'if (request.method === "GET" && path.startsWith("/runner/examples/")) { ensureStore(store); }',
      ),
  },
  {
    name: "status-object-bind",
    expectPrefix: "status-object-bind",
    run: () =>
      findStatusObjectBind(
        `useEffect(() => {
          setElyxFile(elyxScreenForBoard(elyxStatus.files, state));
        }, [state, elyxStatus]);`,
        "seed",
      ),
  },
  {
    name: "kiln-short-height",
    expectPrefix: "kiln-short-height",
    run: () => findKilnShortHeight("<style>.hero { display: grid; }</style>", "seed"),
  },
  {
    name: "updater-side-effect",
    expectPrefix: "updater-side-effect",
    run: () =>
      findUpdaterSideEffect(
        `setProjects((list) => {
          saveProjects(localStorage, list);
          return list;
        });`,
        "seed",
      ),
  },
  {
    name: "updater-then-read",
    expectPrefix: "updater-then-read",
    run: () =>
      findUpdaterThenRead(
        `let merged;
        setProjects((list) => {
          merged = list;
          return merged;
        });
        if (merged) saveProjects(localStorage, merged);`,
        "seed",
      ),
  },
  {
    name: "static-saved-label",
    expectPrefix: "static-saved-label",
    run: () =>
      findFailedSaveShownSaved(
        `SAVED: { target: "ready" }, SAVE_FAILED: { target: "unsaved" }`,
        `<UI.MonoLabel>Saved</UI.MonoLabel>`,
      ),
  },
  {
    name: "missing-self-transition",
    expectPrefix: "missing-self-transition",
    run: () =>
      findMissingSelfTransition(
        `design: { on: { SHOW_PREVIEW: { target: "preview" } } }, preview: { on: { SHOW_DESIGN: { target: "design" } } }`,
      ),
  },
  {
    name: "missing-history-migration",
    expectPrefix: "missing-history-migration",
    run: () =>
      findDurabilityGaps(
        "export function ensureStore() {}",
        "workedExampleForBoard(state.text)",
        "examples.json",
        "{}",
      ),
  },
  {
    name: "hidden-click-target",
    expectPrefix: "hidden-click-target",
    run: () =>
      findHiddenClickTarget(
        `<style>@media (max-height: 520px) { .note { display: none; } }</style>
         <p class="note" id="note"></p>
         <script>
           const note = document.getElementById("note");
           note.textContent = "ok";
         </script>`,
        "seed",
      ),
  },
  {
    name: "failed-save-same-state",
    expectPrefix: "failed-save-same-state",
    run: () =>
      findFailedSaveShownSaved(
        `SAVED: { target: "ready" }, SAVE_FAILED: { target: "ready" }`,
        `board.storePhase === "loading" ? "Loading" : "Saved"`,
      ),
  },
  {
    name: "dropped-save-failed",
    expectPrefix: "dropped-save-failed",
    run: () =>
      findFailedSaveShownSaved(
        `ready: { on: { SAVE: { target: "saving" } } }, saving: { on: { SAVED: { target: "ready" }, SAVE_FAILED: { target: "unsaved" } } }, unsaved: { on: { SAVE: { target: "saving" }, SAVED: { target: "ready" } } }, offline: {}`,
        `board.storePhase === "unsaved" ? "Unsaved" : "Saved"`,
      ),
  },
  {
    name: "stale-save-reply",
    expectPrefix: "stale-save-reply",
    run: () =>
      findStaleSaveReply(
        `void saveWorkspaceSession(projectId ?? null, state).then((ok) => {
          storeActor.current.send({ type: ok ? "SAVED" : "SAVE_FAILED" });
        });`,
        "seed",
      ),
  },
  {
    name: "probe-overwrite",
    expectPrefix: "probe-overwrite",
    run: () =>
      findProbeOverwrite(
        `void fetchElyxStatus({ signal }).then((next) => {
          setElyxStatus(next);
          if (next.status === "ready" && next.files && next.files.length > 0) {
            setElyxFile(elyxScreenForBoard(next.files, stateRef.current));
          }
        });`,
        "seed",
      ),
  },
];

const findings = checkMisses();
const faultResults = seeded.map((fault) => {
  const hits = fault.run();
  return {
    name: fault.name,
    expectPrefix: fault.expectPrefix,
    caught: hits.some((finding) => finding.startsWith(fault.expectPrefix)),
    findings: hits,
  };
});

const failed = [];
if (findings.length > 0) {
  failed.push(`live miss check reported ${findings.length} finding(s): ${findings.join("; ")}`);
}
for (const fault of faultResults) {
  if (!fault.caught) {
    failed.push(`seeded miss '${fault.name}' was NOT caught with prefix '${fault.expectPrefix}'`);
  }
}

console.log(`liturgy misses findings=${findings.length} seeded=${faultResults.length}`);
for (const fault of faultResults) {
  console.log(
    `liturgy miss ${fault.name} caught=${fault.caught} expect=${fault.expectPrefix} hits=${fault.findings.join(",")}`,
  );
}

if (failed.length > 0) {
  for (const line of failed) console.error(line);
  process.exit(1);
}
console.log(
  `liturgy misses passed (${faultResults.length}/${faultResults.length} seeded misses caught, 0 findings on main)`,
);
