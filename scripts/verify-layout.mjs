#!/usr/bin/env node
// pnpm verify:layout
//
// Part A (public, always runs): serve the built apps/web/dist and measure real
// Chromium bounding boxes across the viewport matrix. No private dependency.
// Part B (optional, maintainer only): when the private layout-prover CLI is on
// PATH or LAYOUT_PROVER_BIN points at it, run the continuous interval proof on
// layout-specs/*.json. When it is not installed, print a skip note.
//
// Default mode reports Part A findings and exits 0 for them, because the
// current UI has known findings (see docs/VERIFICATION.md). Pass --strict to
// exit 1 when Part A finds anything. Part B failures always exit 1.

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import { delimiter, dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = join(repoRoot, "apps/web/dist");
const specDir = join(repoRoot, "layout-specs");

const args = new Set(process.argv.slice(2));
if (args.has("--help") || args.has("-h")) {
  console.log("Usage: pnpm verify:layout [--strict] [--report-only]");
  console.log("  default / --report-only  print DOM layout findings, exit 0 for them");
  console.log("  --strict                 exit 1 when the DOM layout checks find anything");
  process.exit(0);
}
const strict = args.has("--strict") && !args.has("--report-only");

const VIEWPORTS = [
  { width: 320, height: 568, scale: 1, label: "320x568", mobile: true },
  { width: 360, height: 800, scale: 1, label: "360x800", mobile: true },
  { width: 390, height: 844, scale: 1, label: "390x844", mobile: true },
  { width: 768, height: 1024, scale: 1, label: "768x1024", mobile: false },
  { width: 1024, height: 768, scale: 1, label: "1024x768", mobile: false },
  { width: 1280, height: 800, scale: 1, label: "1280x800", mobile: false },
  { width: 844, height: 390, scale: 1, label: "844x390 landscape", mobile: true },
  { width: 640, height: 400, scale: 2, label: "1280x800 at 200% zoom", mobile: true },
];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
};

function startStaticServer(rootDir) {
  const resolvedRoot = resolve(rootDir);
  const prefix = resolvedRoot.endsWith(sep) ? resolvedRoot : resolvedRoot + sep;
  return new Promise((resolvePromise, reject) => {
    const server = http.createServer((req, res) => {
      const rawPath = (req.url ?? "/").split("?")[0] ?? "/";
      let decoded;
      try {
        decoded = decodeURIComponent(rawPath);
      } catch {
        res.writeHead(400).end("Bad Request");
        return;
      }
      const rel = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
      let filePath = resolve(resolvedRoot, rel);
      if (filePath !== resolvedRoot && !filePath.startsWith(prefix)) {
        res.writeHead(403).end("Forbidden");
        return;
      }
      if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
        filePath = join(resolvedRoot, "index.html");
      }
      try {
        const body = readFileSync(filePath);
        res.writeHead(200, { "Content-Type": MIME[extname(filePath).toLowerCase()] ?? "application/octet-stream" });
        res.end(body);
      } catch {
        res.writeHead(500).end("Internal Server Error");
      }
    });
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        reject(new Error("Could not determine the static server port."));
        return;
      }
      resolvePromise({ server, url: "http://127.0.0.1:" + addr.port + "/" });
    });
  });
}

// Runs inside the page. Returns findings for one screen state.
function auditPage() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const TOL = 1;
  const findings = { overflow: 0, clippedText: [], escapes: [], touch: [] };

  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) return false;
    if (el.closest("[aria-hidden='true'], [inert]")) return false;
    return true;
  };
  const name = (el) => {
    const label = el.getAttribute("aria-label");
    const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 32);
    const role = el.getAttribute("role");
    return (
      el.tagName.toLowerCase() +
      (role ? "[role=" + role + "]" : "") +
      (label ? "[" + label + "]" : "") +
      (text ? ' "' + text + '"' : "")
    );
  };
  const box = (r) =>
    "[" + Math.round(r.left) + "," + Math.round(r.top) + " " + Math.round(r.width) + "x" + Math.round(r.height) + "]";

  findings.overflow = Math.max(
    document.documentElement.scrollWidth - vw,
    document.body ? document.body.scrollWidth - vw : 0,
    0,
  );

  const clips = (value) => value === "hidden" || value === "clip";
  const scrolls = (value) => value === "auto" || value === "scroll";

  for (const el of document.querySelectorAll("body *")) {
    if (!visible(el)) continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();

    // Clipped text: the element's own text is wider than its box and hidden or ellipsized.
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim().length > 0);
    if (hasText && el.clientWidth > 2 && el.scrollWidth > el.clientWidth + TOL) {
      if (clips(cs.overflowX) || cs.textOverflow === "ellipsis") {
        findings.clippedText.push(name(el) + " text " + el.scrollWidth + "px in " + el.clientWidth + "px box");
      }
    }

    const interactive = el.matches(
      "button, a[href], [role='tab'], [role='radio'], [role='menuitem'], [role='switch'], summary, select",
    );
    if (!interactive) continue;

    // Container escape: the control sticks out of an ancestor that hides overflow,
    // and no scrollable ancestor on that axis lets a person scroll it into view.
    let scrollX = false;
    let scrollY = false;
    let escape = null;
    for (let p = el.parentElement; p; p = p.parentElement) {
      const pcs = getComputedStyle(p);
      const pr = p.getBoundingClientRect();
      const outX = r.left < pr.left - TOL || r.right > pr.right + TOL;
      const outY = r.top < pr.top - TOL || r.bottom > pr.bottom + TOL;
      if (outX && !scrollX && clips(pcs.overflowX)) escape = p;
      if (outY && !scrollY && clips(pcs.overflowY)) escape = p;
      if (scrolls(pcs.overflowX)) scrollX = true;
      if (scrolls(pcs.overflowY)) scrollY = true;
      if (escape) break;
    }
    const offscreenX = r.right > vw + TOL || r.left < -TOL;
    const offscreenY = r.bottom > vh + TOL || r.top < -TOL;
    if (!escape && ((offscreenX && !scrollX) || (offscreenY && !scrollY))) escape = document.documentElement;
    if (escape) {
      findings.escapes.push(
        name(el) +
          " " +
          box(r) +
          " clipped by " +
          (escape === document.documentElement ? "the viewport" : name(escape)),
      );
    }
  }
  return findings;
}

function auditTouchTargets() {
  const findings = [];
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 1.5 || r.height <= 1.5) return false;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none") return false;
    if (el.closest("[aria-hidden='true'], [inert]")) return false;
    return true;
  };
  for (const el of document.querySelectorAll(
    "button, a[href], [role='tab'], [role='radio'], [role='switch'], [role='menuitem'], summary, select, input:not([type='hidden'])",
  )) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 44 || r.height < 44) {
      const label = el.getAttribute("aria-label") || (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 32);
      findings.push(
        el.tagName.toLowerCase() +
          (label ? ' "' + label + '"' : "") +
          " " +
          Math.round(r.width) +
          "x" +
          Math.round(r.height) +
          "px",
      );
    }
  }
  return findings;
}

async function settle(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(350);
}

async function clickIfVisible(page, locator) {
  if (await locator.isVisible().catch(() => false)) {
    await locator.click({ timeout: 5000 }).catch(() => {});
    await settle(page);
    return true;
  }
  return false;
}

async function runDomChecks(browser, url) {
  const rows = [];
  const findings = [];
  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: vp.scale,
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const record = async (state) => {
      const result = await page.evaluate(auditPage);
      const touch = vp.mobile ? await page.evaluate(auditTouchTargets) : [];
      const count = (result.overflow > 0 ? 1 : 0) + result.clippedText.length + result.escapes.length + touch.length;
      rows.push({
        viewport: vp.label,
        state,
        overflow: result.overflow,
        clipped: result.clippedText.length,
        escapes: result.escapes.length,
        touch: vp.mobile ? touch.length : null,
      });
      const where = vp.label + " / " + state;
      if (result.overflow > 0) findings.push(where + ": horizontal overflow of " + result.overflow + "px");
      for (const f of result.clippedText) findings.push(where + ": clipped text: " + f);
      for (const f of result.escapes) findings.push(where + ": container escape: " + f);
      for (const f of touch) findings.push(where + ": mobile touch target under 44px: " + f);
    };

    await page.goto(url, { waitUntil: "load" });
    await settle(page);
    await record("start");

    if (await clickIfVisible(page, page.getByRole("button", { name: "Settings" }))) {
      await record("settings");
      await page.keyboard.press("Escape");
      await settle(page);
    }

    const idea = page.getByRole("textbox", { name: "Describe the idea" });
    if (await idea.isVisible().catch(() => false)) {
      await idea.fill("A web app for a neighborhood bakery to take pre-orders");
      await clickIfVisible(page, page.getByRole("button", { name: "Continue" }));
      await record("type pick");
      if (await clickIfVisible(page, page.getByRole("radio", { name: /^Web app/ }))) {
        await page.waitForTimeout(800);
        await record("canvas");
        if (await clickIfVisible(page, page.getByRole("button", { name: /^Local agent/ }).first())) {
          await record("agent drawer");
          await page.keyboard.press("Escape");
          await settle(page);
        }
        if (await clickIfVisible(page, page.getByRole("button", { name: /^(Show|Hide) projects/ }).first())) {
          await record("projects drawer");
        }
      }
    }
    for (const err of pageErrors) findings.push(vp.label + ": page error: " + err);
    await context.close();
  }
  return { rows, findings };
}

function findLayoutProver() {
  const fromEnv = process.env.LAYOUT_PROVER_BIN;
  if (fromEnv) return existsSync(fromEnv) ? fromEnv : null;
  const exe =
    process.platform === "win32" ? ["layout-prover.cmd", "layout-prover.exe", "layout-prover"] : ["layout-prover"];
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!dir) continue;
    for (const candidate of exe) {
      const full = join(dir, candidate);
      if (existsSync(full)) return full;
    }
  }
  return null;
}

function runContinuousProof() {
  const bin = findLayoutProver();
  if (!bin) {
    if (process.env.LAYOUT_PROVER_BIN) {
      console.error("LAYOUT_PROVER_BIN is set but does not point at a file: " + process.env.LAYOUT_PROVER_BIN);
      return false;
    }
    console.log(
      "Optional continuous proof skipped (private layout-prover CLI not installed); public DOM layout checks completed.",
    );
    return true;
  }
  const specs = existsSync(specDir)
    ? readdirSync(specDir)
        .filter((f) => f.endsWith(".json"))
        .sort()
    : [];
  if (specs.length === 0) {
    console.error("No layout spec files found in layout-specs/.");
    return false;
  }
  let ok = true;
  for (const spec of specs) {
    const specPath = join(specDir, spec);
    const isScript = /\.[cm]?js$/.test(bin);
    const command = isScript ? process.execPath : bin;
    const commandArgs = [...(isScript ? [bin] : []), "verify", "--spec", specPath];
    console.log("\nContinuous proof: layout-prover verify --spec layout-specs/" + spec);
    const result = spawnSync(command, commandArgs, {
      encoding: "utf8",
      shell: !isScript && process.platform === "win32",
    });
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    if (result.error || result.status !== 0) {
      console.error(
        "Continuous proof failed for layout-specs/" + spec + (result.error ? ": " + result.error.message : ""),
      );
      ok = false;
    }
  }
  return ok;
}

async function main() {
  if (!existsSync(join(distDir, "index.html"))) {
    console.error("apps/web/dist is missing. Run: pnpm --filter @p10ns11y/web build");
    process.exit(1);
  }
  const requireFromWeb = createRequire(join(repoRoot, "apps/web/package.json"));
  let chromium;
  try {
    ({ chromium } = requireFromWeb("@playwright/test"));
  } catch {
    console.error("Playwright is not installed. Run: pnpm install --frozen-lockfile");
    process.exit(1);
  }

  const { server, url } = await startStaticServer(distDir);
  let browser;
  let domFindings = [];
  try {
    browser = await chromium.launch();
    const { rows, findings } = await runDomChecks(browser, url);
    domFindings = findings;
    console.log("Public DOM layout checks on apps/web/dist (" + (strict ? "strict" : "report-only") + "):");
    console.log("Viewport                 | State           | Overflow | Clipped text | Escapes | Touch < 44px");
    console.log("-------------------------+-----------------+----------+--------------+---------+-------------");
    for (const r of rows) {
      console.log(
        r.viewport.padEnd(24) +
          " | " +
          r.state.padEnd(15) +
          " | " +
          (r.overflow + "px").padStart(8) +
          " | " +
          String(r.clipped).padStart(12) +
          " | " +
          String(r.escapes).padStart(7) +
          " | " +
          (r.touch === null ? "n/a" : String(r.touch)).padStart(12),
      );
    }
    console.log("");
    if (domFindings.length > 0) {
      console.log("DOM layout findings (" + domFindings.length + "):");
      for (const f of domFindings) console.log("  - " + f);
      console.log(
        strict
          ? "Strict mode: these findings fail the run."
          : "Report-only mode: these findings do not fail the run. Pass --strict to fail on them.",
      );
    } else {
      console.log(
        "DOM layout checks found no overflow, clipped text, container escapes, or small mobile touch targets.",
      );
    }
  } finally {
    if (browser) await browser.close();
    await new Promise((done) => server.close(() => done()));
  }

  const proofOk = runContinuousProof();
  if (!proofOk || (strict && domFindings.length > 0)) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? (err.stack ?? err.message) : String(err));
  process.exit(1);
});
