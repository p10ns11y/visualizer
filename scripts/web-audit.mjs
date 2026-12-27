#!/usr/bin/env node
// Full web audit: CDP memory leak finder (headline), Lighthouse desktop + mobile,
// CDP performance trace, V8 CPU profile, and CSS/JS coverage.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { createServer as createNetServer } from "node:net";
import { createServer as createHttpServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { extname } from "node:path";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webRoot = path.join(repoRoot, "apps", "web");

function parseArgs(argv) {
  const opts = { url: "", out: "audit-artifacts", cycles: 5, strict: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") continue;
    if (arg === "--help" || arg === "-h") opts.help = true;
    else if (arg === "--strict") opts.strict = true;
    else if (arg === "--url") opts.url = argv[++i] ?? "";
    else if (arg.startsWith("--url=")) opts.url = arg.slice(6);
    else if (arg === "--out") opts.out = argv[++i] ?? opts.out;
    else if (arg.startsWith("--out=")) opts.out = arg.slice(6);
    else if (arg === "--cycles") opts.cycles = Number(argv[++i]);
    else if (arg.startsWith("--cycles=")) opts.cycles = Number(arg.slice(9));
    else throw new Error("Unknown argument: " + arg);
  }
  if (!Number.isInteger(opts.cycles) || opts.cycles < 1) throw new Error("--cycles must be a positive integer");
  return opts;
}

function usage() {
  return [
    "Usage: pnpm audit:web [--url <url>] [--out <dir>] [--cycles <n>] [--strict]",
    "",
    "  --url <url>    Audit a live URL. When omitted, build and preview apps/web.",
    "  --out <dir>    Artifact directory (default audit-artifacts).",
    "  --cycles <n>   Interaction cycles for the memory leak audit (default 5).",
    "  --strict       Exit non-zero on a memory leak FAIL or a budget failure.",
  ].join("\n");
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
    server.on("error", reject);
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHttp(url, timeoutMs) {
  const start = Date.now();
  let last = "";
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 404) return;
      last = String(res.status);
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
    }
    await sleep(200);
  }
  throw new Error("Timed out waiting for " + url + (last ? " (" + last + ")" : ""));
}

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit", cwd: repoRoot });
  if (result.status !== 0) {
    throw new Error(command + " " + args.join(" ") + " failed with status " + result.status);
  }
}

async function evaluate(cdp, expression) {
  const result = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text || "evaluate failed");
  }
  return result.result ? result.result.value : undefined;
}

async function navigate(cdp, url) {
  const loaded = new Promise((resolve) => {
    const off = cdp.on((msg) => {
      if (msg.method === "Page.loadEventFired") {
        off();
        resolve();
      }
    });
    setTimeout(() => {
      off();
      resolve();
    }, 20000);
  });
  await cdp.send("Page.navigate", { url });
  await loaded;
  await sleep(800);
}

async function collectGarbage(cdp) {
  await cdp.send("HeapProfiler.collectGarbage");
  await cdp.send("HeapProfiler.collectGarbage");
}

async function readMetrics(cdp) {
  const payload = await cdp.send("Performance.getMetrics");
  const map = Object.fromEntries((payload.metrics ?? []).map((m) => [m.name, m.value]));
  return {
    JSHeapUsedSize: map.JSHeapUsedSize ?? 0,
    Nodes: map.Nodes ?? 0,
    JSEventListeners: map.JSEventListeners ?? 0,
    Documents: map.Documents ?? 0,
  };
}

async function takeHeapSnapshot(cdp, file) {
  const chunks = [];
  const off = cdp.on((msg) => {
    if (msg.method === "HeapProfiler.addHeapSnapshotChunk") chunks.push(msg.params.chunk);
  });
  await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false, captureNumericValue: false });
  off();
  const text = chunks.join("");
  writeFileSync(file, text);
  return JSON.parse(text);
}

const DETACHED_NAME = /^Detached (HTML|SVG|Text|Comment|Node|InternalNode)/;

function analyzeSnapshot(snapshot) {
  const meta = snapshot.snapshot.meta;
  const fields = meta.node_fields;
  const stride = fields.length;
  const nameIndex = fields.indexOf("name");
  const sizeIndex = fields.indexOf("self_size");
  const typeIndex = fields.indexOf("type");
  const typeNames = Array.isArray(meta.node_types && meta.node_types[typeIndex]) ? meta.node_types[typeIndex] : [];
  const nodes = snapshot.nodes;
  const strings = snapshot.strings;
  const byName = new Map();
  let detachedDom = 0;
  const detachedSamples = new Map();
  const count = nodes.length / stride;
  for (let i = 0; i < count; i += 1) {
    const base = i * stride;
    const name = strings[nodes[base + nameIndex]] ?? "";
    const selfSize = nodes[base + sizeIndex] ?? 0;
    const typeName = typeNames[nodes[base + typeIndex]] ?? "";
    if (DETACHED_NAME.test(name)) {
      detachedDom += 1;
      detachedSamples.set(name, (detachedSamples.get(name) ?? 0) + 1);
    }
    const key = (name || typeName || "(anonymous)").replace(/ @\d+/g, "");
    const prev = byName.get(key) ?? { count: 0, selfSize: 0 };
    prev.count += 1;
    prev.selfSize += selfSize;
    byName.set(key, prev);
  }
  return { detachedDom, detachedSamples: Object.fromEntries(detachedSamples), byName, nodeCount: count };
}

function diffConstructors(before, after) {
  const names = new Set([...before.byName.keys(), ...after.byName.keys()]);
  const rows = [];
  for (const name of names) {
    const a = before.byName.get(name) ?? { count: 0, selfSize: 0 };
    const b = after.byName.get(name) ?? { count: 0, selfSize: 0 };
    const selfSizeDelta = b.selfSize - a.selfSize;
    const countDelta = b.count - a.count;
    if (selfSizeDelta === 0 && countDelta === 0) continue;
    rows.push({ name, selfSizeDelta, countDelta, selfSizeAfter: b.selfSize, countAfter: b.count });
  }
  const bySize = [...rows].sort((x, y) => y.selfSizeDelta - x.selfSizeDelta).slice(0, 12);
  const byCount = [...rows].sort((x, y) => y.countDelta - x.countDelta).slice(0, 12);
  return { bySelfSize: bySize, byCount };
}

function mb(bytes) {
  return bytes / (1024 * 1024);
}

function round(n, digits = 2) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function isMonotonic(values) {
  if (values.length < 2) return false;
  let rose = false;
  for (let i = 1; i < values.length; i += 1) {
    if (values[i] < values[i - 1]) return false;
    if (values[i] > values[i - 1]) rose = true;
  }
  return rose;
}

const INTERACT = [
  "(async () => {",
  "  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));",
  "  const label = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\\s+/g, ' ');",
  "  const buttons = () => [...document.querySelectorAll('button, [role=button], [role=tab], [role=radio]')];",
  "  const find = (name) => buttons().find((el) => label(el) === name && !el.disabled);",
  "  const click = async (name) => {",
  "    const el = find(name);",
  "    if (!el) return false;",
  "    el.click();",
  "    await sleep(250);",
  "    return true;",
  "  };",
  "  const actions = [];",
  "  if (await click('Settings')) {",
  "    actions.push('Settings');",
  "    for (const theme of ['Dark', 'Light', 'System']) {",
  "      if (await click(theme)) actions.push(theme);",
  "    }",
  "    if (!(await click('Close'))) {",
  "      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));",
  "      await sleep(200);",
  "    }",
  "    actions.push('Close settings');",
  "  }",
  "  if (await click('Open folder')) {",
  "    actions.push('Open folder');",
  "    const esc = buttons().find((el) => /close Open folder/i.test(label(el)) || label(el) === 'Esc');",
  "    if (esc) esc.click();",
  "    else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));",
  "    await sleep(250);",
  "    actions.push('Close folder');",
  "  }",
  "  const tabs = [...document.querySelectorAll('[role=tab]')].filter((el) => !el.disabled);",
  "  for (const tab of tabs.slice(0, 4)) {",
  "    tab.click();",
  "    await sleep(150);",
  "    actions.push('tab:' + label(tab).slice(0, 40));",
  "  }",
  "  return { actions, url: location.href, title: document.title };",
  "})()",
].join("\n");

async function runCycle(cdp, startUrl) {
  const result = await evaluate(cdp, INTERACT);
  await navigate(cdp, startUrl);
  return result;
}

function memoryVerdict(report) {
  const reasons = [];
  let verdict = "PASS";
  const fail = (reason) => {
    verdict = "FAIL";
    reasons.push(reason);
  };
  const warn = (reason) => {
    if (verdict !== "FAIL") verdict = "WARN";
    reasons.push(reason);
  };
  if (report.detachedDom.delta > 10) fail("Detached DOM delta " + report.detachedDom.delta + " > 10");
  else if (report.detachedDom.delta > 0) warn("Detached DOM delta " + report.detachedDom.delta + " > 0");

  const heapFail = report.heap.monotonic && report.heap.deltaBytes > 5 * 1024 * 1024 && report.heap.deltaPercent > 15;
  if (heapFail) {
    fail(
      "Post-GC heap grew monotonically by " +
        round(report.heap.deltaMb) +
        " MB (" +
        round(report.heap.deltaPercent) +
        "%)",
    );
  } else if (report.heap.deltaBytes > 0 && (report.heap.monotonic || report.heap.deltaPercent > 5)) {
    warn(
      "Post-GC heap delta " +
        round(report.heap.deltaMb) +
        " MB (" +
        round(report.heap.deltaPercent) +
        "%)" +
        (report.heap.monotonic ? ", monotonic" : ""),
    );
  }

  if (report.listeners.delta > 25) fail("JSEventListeners delta " + report.listeners.delta + " > 25");
  else if (report.listeners.delta > 0) warn("JSEventListeners delta " + report.listeners.delta + " > 0");

  if (report.nodes.delta > 50) warn("DOM Nodes delta " + report.nodes.delta + " > 50");
  else if (report.nodes.delta > 0) warn("DOM Nodes delta " + report.nodes.delta + " > 0");

  if (reasons.length === 0) reasons.push("No detached DOM, heap, listener, or node growth past the thresholds.");
  return { verdict, reasons };
}

async function memoryAudit(cdp, url, outDir, cycles) {
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Performance.enable");
  await cdp.send("HeapProfiler.enable");
  await navigate(cdp, url);
  const warmup = await runCycle(cdp, url);
  await collectGarbage(cdp);
  const baselineMetrics = await readMetrics(cdp);
  const baselineSnap = await takeHeapSnapshot(cdp, path.join(outDir, "baseline.heapsnapshot"));
  const baselineAnalysis = analyzeSnapshot(baselineSnap);

  const samples = [{ cycle: 0, ...baselineMetrics }];
  const cycleActions = [];
  for (let i = 1; i <= cycles; i += 1) {
    const acted = await runCycle(cdp, url);
    cycleActions.push({ cycle: i, actions: acted && acted.actions ? acted.actions : [] });
    await collectGarbage(cdp);
    samples.push({ cycle: i, ...(await readMetrics(cdp)) });
  }

  const postSnap = await takeHeapSnapshot(cdp, path.join(outDir, "post-cycles.heapsnapshot"));
  const postAnalysis = analyzeSnapshot(postSnap);
  const last = samples[samples.length - 1];
  const heapSeries = samples.map((s) => s.JSHeapUsedSize);
  const deltaBytes = last.JSHeapUsedSize - baselineMetrics.JSHeapUsedSize;
  const deltaPercent = baselineMetrics.JSHeapUsedSize ? (deltaBytes / baselineMetrics.JSHeapUsedSize) * 100 : 0;

  const report = {
    check: "CDP Memory Leak Finder / Audit",
    cycles,
    warmupActions: warmup && warmup.actions ? warmup.actions : [],
    cycleActions,
    baseline: baselineMetrics,
    samples,
    heap: {
      baselineBytes: baselineMetrics.JSHeapUsedSize,
      postBytes: last.JSHeapUsedSize,
      deltaBytes,
      deltaMb: mb(deltaBytes),
      deltaPercent,
      monotonic: isMonotonic(heapSeries),
      seriesBytes: heapSeries,
    },
    nodes: {
      baseline: baselineMetrics.Nodes,
      post: last.Nodes,
      delta: last.Nodes - baselineMetrics.Nodes,
    },
    listeners: {
      baseline: baselineMetrics.JSEventListeners,
      post: last.JSEventListeners,
      delta: last.JSEventListeners - baselineMetrics.JSEventListeners,
    },
    documents: {
      baseline: baselineMetrics.Documents,
      post: last.Documents,
      delta: last.Documents - baselineMetrics.Documents,
    },
    detachedDom: {
      baseline: baselineAnalysis.detachedDom,
      post: postAnalysis.detachedDom,
      delta: postAnalysis.detachedDom - baselineAnalysis.detachedDom,
      baselineNames: baselineAnalysis.detachedSamples,
      postNames: postAnalysis.detachedSamples,
    },
    constructors: diffConstructors(baselineAnalysis, postAnalysis),
    thresholds: {
      failDetachedDomDelta: 10,
      failHeapMonotonicMb: 5,
      failHeapMonotonicPercent: 15,
      failListenerDelta: 25,
    },
    snapshots: {
      baselineNodes: baselineAnalysis.nodeCount,
      postNodes: postAnalysis.nodeCount,
    },
  };
  const judged = memoryVerdict(report);
  report.verdict = judged.verdict;
  report.reasons = judged.reasons;
  writeFileSync(path.join(outDir, "memory-leak-report.json"), JSON.stringify(report, null, 2) + "\n");
  return report;
}

function scoreOf(lhr, id) {
  const score = lhr.categories && lhr.categories[id] ? lhr.categories[id].score : null;
  return typeof score === "number" ? Math.round(score * 100) : null;
}

function auditNumeric(lhr, id) {
  const value = lhr.audits && lhr.audits[id] ? lhr.audits[id].numericValue : null;
  return typeof value === "number" ? value : null;
}

async function runLighthouse(url, port, outDir, formFactor) {
  const lighthouse = (await import("lighthouse")).default;
  const config =
    formFactor === "desktop" ? (await import("lighthouse/core/config/desktop-config.js")).default : undefined;
  const result = await lighthouse(
    url,
    {
      port,
      output: ["html", "json"],
      logLevel: "error",
      onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
    },
    config,
  );
  if (!result || !result.lhr) throw new Error("Lighthouse returned no report for " + formFactor);
  const reports = Array.isArray(result.report) ? result.report : [result.report, JSON.stringify(result.lhr)];
  writeFileSync(path.join(outDir, "lighthouse." + formFactor + ".html"), reports[0]);
  writeFileSync(path.join(outDir, "lighthouse." + formFactor + ".json"), reports[1]);
  const lhr = result.lhr;
  return {
    formFactor,
    performance: scoreOf(lhr, "performance"),
    accessibility: scoreOf(lhr, "accessibility"),
    bestPractices: scoreOf(lhr, "best-practices"),
    seo: scoreOf(lhr, "seo"),
    lcpMs: auditNumeric(lhr, "largest-contentful-paint"),
    cls: auditNumeric(lhr, "cumulative-layout-shift"),
    tbtMs: auditNumeric(lhr, "total-blocking-time"),
    runtimeError: lhr.runtimeError ? lhr.runtimeError.code || lhr.runtimeError.message : null,
  };
}

function analyzeTrace(events) {
  const tasks = events.filter((e) => e.name === "RunTask" && typeof e.dur === "number");
  const longTasks = tasks.filter((e) => e.dur > 50000);
  const maxTaskUs = tasks.reduce((max, e) => Math.max(max, e.dur), 0);
  const shifts = events.filter((e) => e.name === "LayoutShift");
  let cls = 0;
  for (const shift of shifts) {
    const data = shift.args && shift.args.data;
    if (data && data.had_recent_input) continue;
    if (data && typeof data.score === "number") cls += data.score;
  }
  return {
    taskCount: tasks.length,
    longTasksOver50ms: longTasks.length,
    maxTaskMs: round(maxTaskUs / 1000),
    layoutShifts: shifts.length,
    layoutShiftScore: round(cls, 4),
  };
}

async function collectTrace(cdp, url) {
  const events = [];
  const done = new Promise((resolve) => {
    const off = cdp.on((msg) => {
      if (msg.method === "Tracing.dataCollected") events.push(...(msg.params.value ?? []));
      if (msg.method === "Tracing.tracingComplete") {
        off();
        resolve();
      }
    });
  });
  await cdp.send("Tracing.start", {
    transferMode: "ReportEvents",
    traceConfig: {
      recordMode: "recordContinuously",
      includedCategories: [
        "devtools.timeline",
        "disabled-by-default-devtools.timeline",
        "blink.user_timing",
        "loading",
        "latencyInfo",
      ],
    },
  });
  await navigate(cdp, url);
  await evaluate(cdp, INTERACT);
  await cdp.send("Tracing.end");
  await done;
  return events;
}

function coverageFromJs(entries) {
  let total = 0;
  let unused = 0;
  for (const entry of entries ?? []) {
    const ranges = [];
    for (const fn of entry.functions ?? []) {
      for (const range of fn.ranges ?? []) ranges.push(range);
    }
    if (!ranges.length) continue;
    const points = new Set();
    for (const range of ranges) {
      points.add(range.startOffset);
      points.add(range.endOffset);
    }
    const sorted = [...points].sort((a, b) => a - b);
    for (let i = 0; i < sorted.length - 1; i += 1) {
      const start = sorted[i];
      const end = sorted[i + 1];
      const len = end - start;
      if (len <= 0) continue;
      let count = 0;
      let best = Infinity;
      for (const range of ranges) {
        if (range.startOffset <= start && range.endOffset >= end) {
          const span = range.endOffset - range.startOffset;
          if (span < best) {
            best = span;
            count = range.count;
          }
        }
      }
      total += len;
      if (count === 0) unused += len;
    }
  }
  return {
    totalBytes: total,
    unusedBytes: unused,
    unusedPercent: total ? round((unused / total) * 100) : 0,
  };
}

function coverageFromCss(ruleUsage) {
  let total = 0;
  let unused = 0;
  for (const rule of ruleUsage ?? []) {
    const len = Math.max(0, (rule.endOffset ?? 0) - (rule.startOffset ?? 0));
    total += len;
    if (!rule.used) unused += len;
  }
  return {
    totalBytes: total,
    unusedBytes: unused,
    unusedPercent: total ? round((unused / total) * 100) : 0,
    rules: (ruleUsage ?? []).length,
  };
}

async function perfCoverageAudit(cdp, url, outDir) {
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");

  const traceEvents = await collectTrace(cdp, url);
  writeFileSync(path.join(outDir, "trace.json"), JSON.stringify({ traceEvents }));
  const trace = analyzeTrace(traceEvents);

  await navigate(cdp, url);
  await cdp.send("Profiler.enable");
  await cdp.send("Profiler.start");
  await evaluate(cdp, INTERACT);
  const profile = await cdp.send("Profiler.stop");
  writeFileSync(path.join(outDir, "profile.cpuprofile"), JSON.stringify(profile.profile ?? profile));
  const cpu = {
    nodes: profile.profile && profile.profile.nodes ? profile.profile.nodes.length : 0,
    samples: profile.profile && profile.profile.samples ? profile.profile.samples.length : 0,
  };

  await cdp.send("DOM.enable");
  await cdp.send("CSS.enable");
  await cdp.send("CSS.startRuleUsageTracking");
  await cdp.send("Profiler.startPreciseCoverage", { callCount: false, detailed: true });
  await navigate(cdp, url);
  await evaluate(cdp, INTERACT);
  const js = await cdp.send("Profiler.takePreciseCoverage");
  const css = await cdp.send("CSS.stopRuleUsageTracking");
  await cdp.send("Profiler.stopPreciseCoverage");
  const coverage = {
    js: coverageFromJs(js.result),
    css: coverageFromCss(css.ruleUsage),
  };
  writeFileSync(path.join(outDir, "coverage.json"), JSON.stringify(coverage, null, 2) + "\n");
  return { trace, cpu, coverage };
}

const BUDGETS = {
  performance: 90,
  accessibility: 90,
  bestPractices: 90,
  seo: 90,
  cls: 0.05,
};

function budgetFailures(lighthouseReports) {
  const failures = [];
  for (const report of lighthouseReports) {
    if (!report || report.error) {
      failures.push(
        "Lighthouse " + (report && report.formFactor ? report.formFactor : "unknown") + " did not complete",
      );
      continue;
    }
    for (const key of ["performance", "accessibility"]) {
      const value = report[key];
      if (value == null || value < BUDGETS[key]) {
        failures.push("Lighthouse " + report.formFactor + " " + key + " " + value + " < " + BUDGETS[key]);
      }
    }
    if (report.cls == null || report.cls > BUDGETS.cls) {
      failures.push("Lighthouse " + report.formFactor + " CLS " + report.cls + " > " + BUDGETS.cls);
    }
  }
  return failures;
}

function fmtMs(value) {
  return value == null ? "n/a" : round(value, 0) + " ms";
}

function fmtScore(value) {
  return value == null ? "n/a" : String(value);
}

function cell(name) {
  return String(name).replace(/\|/g, "\\|").slice(0, 80);
}

function summaryMarkdown(input) {
  const memory = input.memory;
  const lighthouseReports = input.lighthouseReports;
  const perf = input.perf;
  const lines = [];
  lines.push("# Web audit summary");
  lines.push("");
  lines.push("Target: " + input.urlLabel);
  lines.push("");
  lines.push("Cycles: " + input.cycles + (input.strict ? ". Strict mode on." : "."));
  lines.push("");
  lines.push("## Memory Leak Audit");
  lines.push("");
  if (!memory || memory.error) {
    lines.push("Verdict: **ERROR**");
    lines.push("");
    lines.push(memory && memory.error ? memory.error : "Memory audit did not run.");
  } else {
    lines.push("Verdict: **" + memory.verdict + "**");
    lines.push("");
    lines.push("| Metric | Baseline | After cycles | Delta |");
    lines.push("| --- | ---: | ---: | ---: |");
    lines.push(
      "| Post-GC JS heap | " +
        round(mb(memory.heap.baselineBytes)) +
        " MB | " +
        round(mb(memory.heap.postBytes)) +
        " MB | " +
        round(memory.heap.deltaMb) +
        " MB (" +
        round(memory.heap.deltaPercent) +
        "%) |",
    );
    lines.push(
      "| Detached DOM nodes | " +
        memory.detachedDom.baseline +
        " | " +
        memory.detachedDom.post +
        " | " +
        memory.detachedDom.delta +
        " |",
    );
    lines.push(
      "| DOM nodes | " + memory.nodes.baseline + " | " + memory.nodes.post + " | " + memory.nodes.delta + " |",
    );
    lines.push(
      "| JS event listeners | " +
        memory.listeners.baseline +
        " | " +
        memory.listeners.post +
        " | " +
        memory.listeners.delta +
        " |",
    );
    lines.push(
      "| Documents | " +
        memory.documents.baseline +
        " | " +
        memory.documents.post +
        " | " +
        memory.documents.delta +
        " |",
    );
    lines.push("");
    lines.push("Heap growth monotonic across cycles: " + (memory.heap.monotonic ? "yes" : "no") + ".");
    lines.push("");
    lines.push("Per-cycle post-GC samples:");
    lines.push("");
    lines.push("| Cycle | JS heap (MB) | Nodes | Listeners | Documents |");
    lines.push("| ---: | ---: | ---: | ---: | ---: |");
    for (const sample of memory.samples) {
      lines.push(
        "| " +
          sample.cycle +
          " | " +
          round(mb(sample.JSHeapUsedSize)) +
          " | " +
          sample.Nodes +
          " | " +
          sample.JSEventListeners +
          " | " +
          sample.Documents +
          " |",
      );
    }
    lines.push("");
    lines.push("Reasons:");
    for (const reason of memory.reasons) lines.push("- " + reason);
    lines.push("");
    lines.push("Top growing constructors by self size:");
    lines.push("");
    lines.push("| Name | Self-size delta (bytes) | Count delta |");
    lines.push("| --- | ---: | ---: |");
    for (const row of memory.constructors.bySelfSize) {
      lines.push("| " + cell(row.name) + " | " + row.selfSizeDelta + " | " + row.countDelta + " |");
    }
    lines.push("");
    lines.push("Top growing constructors by instance count:");
    lines.push("");
    lines.push("| Name | Count delta | Self-size delta (bytes) |");
    lines.push("| --- | ---: | ---: |");
    for (const row of memory.constructors.byCount) {
      lines.push("| " + cell(row.name) + " | " + row.countDelta + " | " + row.selfSizeDelta + " |");
    }
    lines.push("");
    lines.push(
      "Thresholds: FAIL if detached DOM delta > 10, or post-GC heap grows monotonically by more than 5 MB and more than 15%, or event listener delta > 25. WARN on smaller positive trends.",
    );
  }
  lines.push("");
  lines.push("## Lighthouse");
  lines.push("");
  lines.push("| Preset | Performance | Accessibility | Best Practices | SEO | LCP | CLS | TBT |");
  lines.push("| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
  for (const report of lighthouseReports) {
    if (!report || report.error) {
      lines.push("| " + (report && report.formFactor ? report.formFactor : "?") + " | error | | | | | | |");
      continue;
    }
    lines.push(
      "| " +
        report.formFactor +
        " | " +
        fmtScore(report.performance) +
        " | " +
        fmtScore(report.accessibility) +
        " | " +
        fmtScore(report.bestPractices) +
        " | " +
        fmtScore(report.seo) +
        " | " +
        fmtMs(report.lcpMs) +
        " | " +
        (report.cls == null ? "n/a" : round(report.cls, 3)) +
        " | " +
        fmtMs(report.tbtMs) +
        " |",
    );
  }
  lines.push("");
  lines.push("Budgets: Performance and Accessibility >= 90, CLS <= 0.05. SEO and Best Practices are reported.");
  if (input.budgets.length) {
    lines.push("");
    lines.push("Budget failures:");
    for (const item of input.budgets) lines.push("- " + item);
  } else {
    lines.push("");
    lines.push("Budget failures: none.");
  }
  lines.push("");
  lines.push("## CDP performance, coverage, and CPU profile");
  lines.push("");
  if (!perf || perf.error) {
    lines.push(perf && perf.error ? perf.error : "CDP performance checks did not run.");
  } else {
    lines.push("| Metric | Value |");
    lines.push("| --- | ---: |");
    lines.push("| Long tasks > 50 ms | " + perf.trace.longTasksOver50ms + " |");
    lines.push("| Max task duration | " + perf.trace.maxTaskMs + " ms |");
    lines.push("| Layout shift events | " + perf.trace.layoutShifts + " |");
    lines.push("| Layout shift score | " + perf.trace.layoutShiftScore + " |");
    lines.push("| CPU profile nodes | " + perf.cpu.nodes + " |");
    lines.push("| CPU profile samples | " + perf.cpu.samples + " |");
    lines.push("| Unused JS | " + perf.coverage.js.unusedPercent + "% of " + perf.coverage.js.totalBytes + " bytes |");
    lines.push(
      "| Unused CSS | " + perf.coverage.css.unusedPercent + "% of " + perf.coverage.css.totalBytes + " bytes |",
    );
  }
  lines.push("");
  lines.push("## Artifacts");
  lines.push("");
  for (const name of [
    "audit-summary.md",
    "memory-leak-report.json",
    "baseline.heapsnapshot",
    "post-cycles.heapsnapshot",
    "lighthouse.desktop.html",
    "lighthouse.desktop.json",
    "lighthouse.mobile.html",
    "lighthouse.mobile.json",
    "trace.json",
    "profile.cpuprofile",
    "coverage.json",
  ]) {
    lines.push("- " + name);
  }
  lines.push("");
  return lines.join("\n");
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".map": "application/json",
};

function startStaticServer(root, port) {
  const server = createHttpServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    const relative = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
    const file = path.resolve(root, relative);
    const rootPrefix = root.endsWith(path.sep) ? root : root + path.sep;
    let target = file;
    let ok = file.startsWith(rootPrefix) && existsSync(file) && statSync(file).isFile();
    if (!ok) {
      target = path.join(root, "index.html");
      ok = existsSync(target);
    }
    if (!ok) {
      res.writeHead(404);
      res.end("not found");
      return;
    }
    res.writeHead(200, { "content-type": MIME[extname(target)] || "application/octet-stream" });
    createReadStream(target).pipe(res);
  });
  server.listen(port, "127.0.0.1");
  return {
    pid: null,
    killed: false,
    kill() {
      server.close();
    },
    stdout: { on() {} },
    stderr: { on() {} },
  };
}

async function startPreview() {
  run("pnpm", ["--filter", "@p10ns11y/web", "build"]);
  const port = await freePort();
  const child = startStaticServer(path.join(webRoot, "dist"), port);
  let log = "";
  child.stdout.on("data", (d) => {
    log += d.toString();
  });
  child.stderr.on("data", (d) => {
    log += d.toString();
  });
  const url = "http://127.0.0.1:" + port + "/";
  try {
    await waitForHttp(url, 30000);
  } catch (err) {
    stopChild(child);
    throw new Error((err instanceof Error ? err.message : String(err)) + "\n" + log.slice(-1500));
  }
  return { url, child, port };
}

function stopChild(child) {
  if (!child) return;
  if (typeof child.kill === "function" && child.pid == null) {
    child.kill();
    return;
  }
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    try {
      child.kill("SIGTERM");
    } catch {
      // already stopped
    }
  }
}

function loadPlaywright() {
  const require = createRequire(path.join(webRoot, "package.json"));
  const fromTest = createRequire(require.resolve("@playwright/test"));
  return fromTest("playwright");
}

// Adapts a Playwright CDPSession to the send/on shape used by the audit phases.
class SessionCdp {
  constructor(session) {
    this.session = session;
    this.listeners = new Set();
    for (const method of [
      "Page.loadEventFired",
      "HeapProfiler.addHeapSnapshotChunk",
      "Tracing.dataCollected",
      "Tracing.tracingComplete",
    ]) {
      session.on(method, (params) => {
        for (const listener of this.listeners) listener({ method, params });
      });
    }
  }

  send(method, params = {}) {
    return this.session.send(method, params);
  }

  on(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

// Fresh Playwright Chromium for one CDP phase, so no phase inherits another phase's target.
async function openCdpBrowser() {
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    const session = await context.newCDPSession(page);
    return { browser, cdp: new SessionCdp(session) };
  } catch (err) {
    await browser.close().catch(() => {});
    throw err;
  }
}

async function closeBrowser(browser) {
  if (!browser) return;
  try {
    await browser.close();
  } catch {
    // already closed
  }
}

// Dedicated Playwright Chromium with a debugging port for one Lighthouse run.
async function withLighthousePort(fn) {
  const { chromium } = loadPlaywright();
  const port = await freePort();
  const browser = await chromium.launch({
    headless: true,
    args: ["--remote-debugging-port=" + port, "--remote-debugging-address=127.0.0.1"],
  });
  try {
    await waitForHttp("http://127.0.0.1:" + port + "/json/version", 20000);
    return await fn(port);
  } finally {
    await closeBrowser(browser);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(usage());
    return;
  }
  const outDir = path.resolve(repoRoot, opts.out);
  mkdirSync(outDir, { recursive: true });

  let preview = null;
  let exitCode = 0;
  const errors = [];
  try {
    let url = opts.url;
    const urlLabel = opts.url ? opts.url : "apps/web production preview";
    if (!url) {
      preview = await startPreview();
      url = preview.url;
    }
    let memory = null;
    let memoryBrowser = null;
    try {
      memoryBrowser = await openCdpBrowser();
      memory = await memoryAudit(memoryBrowser.cdp, url, outDir, opts.cycles);
      console.log("Memory leak audit: " + memory.verdict);
    } catch (err) {
      memory = { error: err instanceof Error ? err.message : String(err) };
      errors.push("memory: " + memory.error);
      console.error("Memory leak audit failed:", memory.error);
    } finally {
      if (memoryBrowser) await closeBrowser(memoryBrowser.browser);
    }

    const lighthouseReports = [];
    for (const formFactor of ["desktop", "mobile"]) {
      try {
        const report = await withLighthousePort((port) => runLighthouse(url, port, outDir, formFactor));
        lighthouseReports.push(report);
        console.log(
          "Lighthouse " +
            formFactor +
            ": perf " +
            report.performance +
            ", a11y " +
            report.accessibility +
            ", bp " +
            report.bestPractices +
            ", seo " +
            report.seo,
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        lighthouseReports.push({ formFactor, error: message });
        errors.push("lighthouse " + formFactor + ": " + message);
        console.error("Lighthouse " + formFactor + " failed:", message);
      }
    }

    let perf = null;
    let perfBrowser = null;
    try {
      perfBrowser = await openCdpBrowser();
      perf = await perfCoverageAudit(perfBrowser.cdp, url, outDir);
      console.log(
        "CDP perf: long tasks " +
          perf.trace.longTasksOver50ms +
          ", unused JS " +
          perf.coverage.js.unusedPercent +
          "%, unused CSS " +
          perf.coverage.css.unusedPercent +
          "%",
      );
    } catch (err) {
      perf = { error: err instanceof Error ? err.message : String(err) };
      errors.push("perf: " + perf.error);
      console.error("CDP perf/coverage failed:", perf.error);
    } finally {
      if (perfBrowser) await closeBrowser(perfBrowser.browser);
    }

    const budgets = budgetFailures(lighthouseReports);
    const summary = summaryMarkdown({
      memory,
      lighthouseReports,
      perf,
      urlLabel,
      cycles: opts.cycles,
      strict: opts.strict,
      budgets,
    });
    writeFileSync(path.join(outDir, "audit-summary.md"), summary);
    console.log("Wrote " + path.join(opts.out, "audit-summary.md"));

    if (errors.length) exitCode = 1;
    if (opts.strict) {
      if (!memory || memory.verdict === "FAIL" || memory.error) exitCode = 1;
      if (budgets.length) exitCode = 1;
      if (!perf || perf.error) exitCode = 1;
    }
  } finally {
    if (preview) stopChild(preview.child);
  }
  process.exit(exitCode);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack || err.message : err);
  process.exit(1);
});
