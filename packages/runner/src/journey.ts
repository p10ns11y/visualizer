import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  DEFAULT_DIMENSION_AXES,
  buildCandidateDesigns,
  buildDomainSpecFromPrompt,
  buildInitialUnknowns,
  buildJourneyA2UiSurface,
  buildJourneyFlowGraph,
  defaultCoordinate,
  projectToMermaid,
  proposeJourneyArchitecture,
  validateArchifyLiteSpec,
  type ArchifyLiteSpec,
  type DimensionCoordinate,
  type JourneyApprovalRequest,
  type JourneyArtifactInfo,
  type JourneyDecisionRecord,
  type JourneyState,
  type Surface,
} from "@p10ns11y/sdk";
import { resolveDataDir } from "./history";
import { createSandboxBoundary, type SandboxBoundary } from "./sandboxBoundary";

// Live continuous journey builder (#270, #263, #119, #120, #198, #216).
// Scaffolds a real runnable loopback Node application and its versioned artifacts strictly inside
// createSandboxBoundary(<dataDir>/journey-apps/<slug>-<id>), starts it on 127.0.0.1:0, health-checks
// it, and projects every human or SI edit directly onto disk and into the live running server.

export type JourneyOptions = {
  dataDir?: string;
  env?: NodeJS.ProcessEnv;
  home?: string;
  getLiveAgentLabel?: () => string | null;
  onUpdate?: (journey: JourneyState, surface: Surface | null) => void;
};

type AppConfig = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  revision: number;
  candidateId: string;
  candidateName: string;
  density: "editorial" | "compact";
  layout: "counter-split" | "queue-grid";
  authMode: string;
  soldOutPolicy: string;
  primaryViewLabel: string;
  secondaryViewLabel: string;
  slotLabel: string;
  slots: string[];
  workflowStates: string[];
  extraFeatures: string[];
  architectureNodes: Array<{ id: string; label: string; sublabel?: string; role: string }>;
  siMode: "live-acp" | "simulated-local";
  siLabel: string;
  updatedAt: string;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function digestJson(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 12);
}

function generatedServerSource(): string {
  return `import { createServer } from "node:http";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const CONFIG_PATH = join(ROOT, "config.json");
const DATA_PATH = join(ROOT, "data.json");
const HTML_PATH = join(ROOT, "public", "index.html");

function readConfig() {
  return JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
}

function readData() {
  if (!existsSync(DATA_PATH)) return { items: [], orders: [], nextOrderNum: 101 };
  return JSON.parse(readFileSync(DATA_PATH, "utf8"));
}

function writeData(data) {
  writeFileSync(DATA_PATH, JSON.stringify(data, null, 2) + "\\n", "utf8");
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > 262144) {
        reject(new Error("Body too large"));
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  const path = url.pathname;

  if (req.method === "GET" && path === "/health") {
    const config = readConfig();
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    return sendJson(res, 200, { ok: true, slug: config.slug, revision: config.revision, port });
  }

  if (req.method === "GET" && path === "/api/state") {
    const config = readConfig();
    const data = readData();
    return sendJson(res, 200, {
      config,
      items: data.items,
      orders: data.orders,
      revision: config.revision,
    });
  }

  if (req.method === "POST" && path === "/api/orders") {
    try {
      const body = await readBody(req);
      const config = readConfig();
      const data = readData();
      const itemId = typeof body.itemId === "string" ? body.itemId : "";
      const quantity = Math.max(1, Math.min(12, Number(body.quantity) || 1));
      const slot = typeof body.slot === "string" && body.slot.trim() ? body.slot.trim() : config.slots[0] || "Next";
      const customer = typeof body.customer === "string" && body.customer.trim() ? body.customer.trim() : "Guest";
      const email = typeof body.email === "string" ? body.email.trim() : "";
      if (config.authMode === "email-account" && (!email || !email.includes("@"))) {
        return sendJson(res, 400, { error: "Email sign-in is active — enter a valid email address." });
      }
      const item = data.items.find((entry) => entry.id === itemId);
      if (!item) return sendJson(res, 404, { error: "Item not found" });
      if (item.stock < quantity) {
        if (config.soldOutPolicy === "lock-slot") {
          return sendJson(res, 409, { error: item.name + " is sold out for this window." });
        }
        const waitlistOrder = {
          id: "ord-" + data.nextOrderNum++,
          code: "W" + String(data.nextOrderNum).slice(-3),
          itemId: item.id,
          itemName: item.name,
          quantity,
          slot,
          customer: email || customer,
          status: "waitlist",
          createdAt: new Date().toISOString(),
        };
        data.orders.unshift(waitlistOrder);
        writeData(data);
        return sendJson(res, 201, { ok: true, order: waitlistOrder, items: data.items, orders: data.orders });
      }
      item.stock = Math.max(0, item.stock - quantity);
      const code = "BK" + String(data.nextOrderNum).slice(-2);
      const order = {
        id: "ord-" + data.nextOrderNum++,
        code,
        itemId: item.id,
        itemName: item.name,
        quantity,
        slot,
        customer: email || customer,
        status: config.workflowStates[0] || "queued",
        createdAt: new Date().toISOString(),
      };
      data.orders.unshift(order);
      writeData(data);
      return sendJson(res, 201, { ok: true, order, items: data.items, orders: data.orders });
    } catch (err) {
      return sendJson(res, 400, { error: err instanceof Error ? err.message : "Invalid order payload" });
    }
  }

  if (req.method === "PATCH" && path.startsWith("/api/orders/")) {
    try {
      const id = path.slice("/api/orders/".length);
      const body = await readBody(req);
      const config = readConfig();
      const data = readData();
      const order = data.orders.find((entry) => entry.id === id);
      if (!order) return sendJson(res, 404, { error: "Order not found" });
      const states = config.workflowStates || ["queued", "baking", "ready", "picked_up"];
      if (typeof body.status === "string" && states.includes(body.status)) {
        order.status = body.status;
      } else {
        const idx = states.indexOf(order.status);
        order.status = states[Math.min(states.length - 1, idx + 1)] || states[0];
      }
      order.updatedAt = new Date().toISOString();
      writeData(data);
      return sendJson(res, 200, { ok: true, order, orders: data.orders });
    } catch (err) {
      return sendJson(res, 400, { error: err instanceof Error ? err.message : "Invalid update" });
    }
  }

  if (req.method === "GET") {
    const html = readFileSync(HTML_PATH, "utf8");
    res.writeHead(200, {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    });
    res.end(html);
    return;
  }

  sendJson(res, 404, { error: "Not found" });
});

server.listen(0, "127.0.0.1", () => {
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  process.stdout.write("READY http://127.0.0.1:" + port + "\\n");
});

process.on("SIGTERM", () => server.close(() => process.exit(0)));
process.on("SIGINT", () => server.close(() => process.exit(0)));
`;
}

function generatedAppHtml(config: AppConfig, previewOnlyCandidate = false): string {
  const isCompact = config.density === "compact";
  const safeTitle = escapeHtml(config.title);
  const safeSummary = escapeHtml(config.summary);
  const safeCandidate = escapeHtml(config.candidateName);
  const safePrimary = escapeHtml(config.primaryViewLabel);
  const safeSecondary = escapeHtml(config.secondaryViewLabel);
  const safeSlot = escapeHtml(config.slotLabel);
  const previewBanner = previewOnlyCandidate
    ? `<div class="candidate-note">Candidate design: <strong>${safeCandidate}</strong> (${config.density} · ${config.layout}) — static HTML mock (#120). Select to apply to live running app.</div>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${safeTitle}</title>
<style>
  :root {
    --bg: #f7f4ee;
    --card: #ffffff;
    --ink: #1c1917;
    --muted: #64605b;
    --border: #e5dfd3;
    --accent: #0f766e;
    --accent-soft: #e6f4f1;
    --warn: #b45309;
    --warn-soft: #fef3c7;
    --radius: ${isCompact ? "10px" : "16px"};
    --pad: ${isCompact ? "12px" : "18px"};
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) {
      --bg: #171512; --card: #211e1a; --ink: #f5f2eb; --muted: #a8a29e;
      --border: #332e27; --accent: #2dd4bf; --accent-soft: #132c2a;
      --warn: #f59e0b; --warn-soft: #2e2212;
    }
  }
  :root[data-theme="dark"] {
    --bg: #171512; --card: #211e1a; --ink: #f5f2eb; --muted: #a8a29e;
    --border: #332e27; --accent: #2dd4bf; --accent-soft: #132c2a;
    --warn: #f59e0b; --warn-soft: #2e2212;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Inter", sans-serif;
    background: var(--bg); color: var(--ink); line-height: 1.45;
  }
  .shell { max-width: 1040px; margin: 0 auto; padding: ${isCompact ? "14px" : "22px"}; display: grid; gap: ${isCompact ? "12px" : "18px"}; }
  .candidate-note {
    background: var(--accent-soft); border: 1px solid var(--accent); color: var(--ink);
    padding: 8px 12px; border-radius: 10px; font-size: 12px;
  }
  header {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
    padding-bottom: 12px; border-bottom: 1px solid var(--border);
  }
  h1 { margin: 0; font-size: ${isCompact ? "20px" : "26px"}; font-weight: 600; letter-spacing: -0.02em; }
  .meta { font-size: 12px; color: var(--muted); display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
  .pill {
    display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px; border-radius: 999px;
    border: 1px solid var(--border); background: var(--card); font-size: 11px; font-weight: 500;
  }
  .pill-live { border-color: var(--accent); background: var(--accent-soft); color: var(--ink); }
  nav { display: flex; gap: 6px; flex-wrap: wrap; }
  .tab {
    border: 1px solid var(--border); background: var(--card); color: var(--ink);
    padding: 8px 13px; border-radius: 999px; font-size: 13px; font-weight: 500; cursor: pointer;
    min-height: 36px;
  }
  .tab[aria-current="page"] { background: var(--accent); color: #fff; border-color: var(--accent); }
  :root[data-theme="dark"] .tab[aria-current="page"] { color: #0b1615; }
  .grid {
    display: grid;
    grid-template-columns: ${config.layout === "queue-grid" ? "minmax(0,1fr) minmax(0,1fr)" : "minmax(0,1.45fr) minmax(260px,0.85fr)"};
    gap: ${isCompact ? "12px" : "18px"};
  }
  @media (max-width: 720px) { .grid { grid-template-columns: 1fr; } }
  .card {
    background: var(--card); border: 1px solid var(--border); border-radius: var(--radius);
    padding: var(--pad); display: grid; gap: 12px; align-content: start;
  }
  .card h2 { margin: 0; font-size: 15px; font-weight: 600; }
  .items { display: grid; grid-template-columns: repeat(auto-fill, minmax(${isCompact ? "190px" : "220px"}, 1fr)); gap: 10px; }
  .item {
    border: 1px solid var(--border); border-radius: 12px; padding: 12px; display: grid; gap: 6px;
    background: var(--bg);
  }
  .item-top { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
  .item-name { font-weight: 600; font-size: 14px; }
  .item-price { font-family: ui-monospace, monospace; font-size: 12px; color: var(--accent); }
  .tags { display: flex; flex-wrap: wrap; gap: 4px; }
  .tag { font-size: 10px; padding: 2px 6px; border-radius: 6px; background: var(--card); border: 1px solid var(--border); color: var(--muted); }
  .btn {
    border: 1px solid var(--border); background: var(--card); color: var(--ink);
    padding: 8px 12px; border-radius: 10px; font-size: 12px; font-weight: 600; cursor: pointer;
    min-height: 36px;
  }
  .btn-primary { background: var(--accent); color: #fff; border-color: var(--accent); }
  :root[data-theme="dark"] .btn-primary { color: #0b1615; }
  .btn:disabled { opacity: 0.45; cursor: not-allowed; }
  .field { display: grid; gap: 4px; font-size: 12px; }
  input, select {
    padding: 8px 10px; border-radius: 9px; border: 1px solid var(--border);
    background: var(--bg); color: var(--ink); font-size: 13px; min-height: 36px;
  }
  .ticket {
    border: 1px solid var(--border); border-radius: 12px; padding: 11px 12px;
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px;
    background: var(--bg);
  }
  .code { font-family: ui-monospace, monospace; font-weight: 700; color: var(--accent); }
  .status-msg { font-size: 12px; padding: 8px 10px; border-radius: 9px; background: var(--accent-soft); }
  .status-err { background: var(--warn-soft); color: var(--warn); }
  .feature-strip { display: flex; flex-wrap: wrap; gap: 6px; }
</style>
</head>
<body>
<div class="shell">
  ${previewBanner}
  <header>
    <div>
      <h1 id="app-title">${safeTitle}</h1>
      <div class="meta">
        <span class="pill pill-live" id="rev-pill">Rev ${config.revision} · ${safeCandidate}</span>
        <span class="pill" id="auth-pill">${config.authMode === "email-account" ? "Auth: Email sign-in" : "Auth: Guest pickup code"}</span>
        <span class="pill" id="stock-pill">${config.soldOutPolicy === "lock-slot" ? "Stock: Strict lock" : "Stock: Waitlist"}</span>
      </div>
    </div>
    <nav aria-label="Application routes">
      <button type="button" class="tab" data-route="/" aria-current="page">${safePrimary}</button>
      <button type="button" class="tab" data-route="/kitchen">${safeSecondary}</button>
      <button type="button" class="tab" data-route="/system">Architecture (${config.architectureNodes.length})</button>
    </nav>
  </header>

  <div id="features-bar" class="feature-strip" ${config.extraFeatures.length === 0 ? 'style="display:none"' : ""}>
    ${config.extraFeatures.map((f) => `<span class="pill pill-live">Applied edit: ${escapeHtml(f)}</span>`).join("")}
  </div>

  <div id="status-banner" class="status-msg" style="display:none" role="status" aria-live="polite"></div>

  <main id="view-storefront" class="grid">
    <section class="card">
      <div class="item-top">
        <h2>${safePrimary}</h2>
        <span class="meta" id="filter-wrap"></span>
      </div>
      <div class="items" id="items-grid"></div>
    </section>
    <aside class="card">
      <h2>Place Pre-Order</h2>
      <p class="meta" style="margin:0">${safeSummary}</p>
      <label class="field">
        <span>${safeSlot}</span>
        <select id="slot-select"></select>
      </label>
      <label class="field">
        <span id="customer-label">${config.authMode === "email-account" ? "Customer email (required)" : "Your name (guest pickup code)"}</span>
        <input id="customer-input" type="${config.authMode === "email-account" ? "email" : "text"}" placeholder="${config.authMode === "email-account" ? "baker@example.com" : "Ada"}" />
      </label>
      <div id="recent-summary" class="meta"></div>
    </aside>
  </main>

  <main id="view-kitchen" class="card" style="display:none">
    <div class="item-top">
      <h2>${safeSecondary}</h2>
      <span class="meta" id="ticket-count">0 active tickets</span>
    </div>
    <div id="tickets-list" style="display:grid;gap:8px"></div>
  </main>

  <main id="view-system" class="card" style="display:none">
    <h2>Live Architecture Nodes Synced From Visualizer</h2>
    <div id="arch-list" class="items"></div>
  </main>
</div>
<script>
(function() {
  const params = new URLSearchParams(location.search);
  const theme = params.get("theme");
  if (theme === "dark" || theme === "light") document.documentElement.dataset.theme = theme;

  const PREVIEW_ONLY = ${previewOnlyCandidate ? "true" : "false"};
  let state = {
    config: ${JSON.stringify(config)},
    items: [],
    orders: [],
  };
  let activeRoute = "/";
  let tagFilter = "all";

  function notifyRoute(path, title) {
    try {
      window.parent.postMessage({ type: "visualizer:route", path, title }, "*");
    } catch {}
  }

  function showStatus(text, isErr) {
    const el = document.getElementById("status-banner");
    el.textContent = text;
    el.className = isErr ? "status-msg status-err" : "status-msg";
    el.style.display = "block";
  }

  function setRoute(route) {
    activeRoute = route;
    document.querySelectorAll(".tab").forEach((btn) => {
      btn.setAttribute("aria-current", btn.dataset.route === route ? "page" : "false");
    });
    document.getElementById("view-storefront").style.display = route === "/" ? "grid" : "none";
    document.getElementById("view-kitchen").style.display = route === "/kitchen" ? "grid" : "none";
    document.getElementById("view-system").style.display = route === "/system" ? "grid" : "none";
    const titles = { "/": state.config.primaryViewLabel, "/kitchen": state.config.secondaryViewLabel, "/system": "Architecture" };
    notifyRoute(route, state.config.title + " — " + (titles[route] || "App"));
  }

  function render() {
    const cfg = state.config;
    document.getElementById("app-title").textContent = cfg.title;
    document.getElementById("rev-pill").textContent = "Rev " + cfg.revision + " · " + cfg.candidateName;
    document.getElementById("auth-pill").textContent = cfg.authMode === "email-account" ? "Auth: Email sign-in" : "Auth: Guest pickup code";
    document.getElementById("stock-pill").textContent = cfg.soldOutPolicy === "lock-slot" ? "Stock: Strict lock" : "Stock: Waitlist";
    document.getElementById("customer-label").textContent = cfg.authMode === "email-account" ? "Customer email (required)" : "Your name (guest pickup code)";
    const input = document.getElementById("customer-input");
    input.type = cfg.authMode === "email-account" ? "email" : "text";
    input.placeholder = cfg.authMode === "email-account" ? "customer@example.com" : "Ada";

    const slotSelect = document.getElementById("slot-select");
    const prevSlot = slotSelect.value;
    slotSelect.innerHTML = cfg.slots.map((s) => '<option value="' + s + '">' + s + '</option>').join("");
    if (prevSlot && cfg.slots.includes(prevSlot)) slotSelect.value = prevSlot;

    const allTags = Array.from(new Set(state.items.flatMap((i) => i.tags || [])));
    const filterWrap = document.getElementById("filter-wrap");
    if (allTags.includes("gluten-free")) {
      filterWrap.innerHTML = '<button type="button" class="btn" id="gf-toggle">' + (tagFilter === "gluten-free" ? "Showing Gluten-free (Show all)" : "Filter: Gluten-free") + '</button>';
      document.getElementById("gf-toggle").onclick = () => {
        tagFilter = tagFilter === "gluten-free" ? "all" : "gluten-free";
        render();
      };
    } else {
      filterWrap.innerHTML = "";
    }

    const visibleItems = tagFilter === "all" ? state.items : state.items.filter((i) => (i.tags || []).includes(tagFilter));
    const grid = document.getElementById("items-grid");
    grid.innerHTML = "";
    for (const item of visibleItems) {
      const card = document.createElement("div");
      card.className = "item";
      const soldOut = item.stock <= 0;
      const locked = soldOut && cfg.soldOutPolicy === "lock-slot";
      card.innerHTML =
        '<div class="item-top"><span class="item-name">' + item.name + '</span><span class="item-price">' + item.price + '</span></div>' +
        '<div class="meta">' + item.category + ' · <strong>' + item.stock + ' left</strong></div>' +
        '<div class="tags">' + (item.tags || []).map((t) => '<span class="tag">' + t + '</span>').join("") + '</div>';
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-primary";
      btn.disabled = locked;
      btn.textContent = soldOut ? (locked ? "Sold out (locked)" : "Join waitlist") : "Reserve 1 for slot";
      btn.onclick = () => placeOrder(item.id);
      card.appendChild(btn);
      grid.appendChild(card);
    }

    document.getElementById("recent-summary").textContent =
      state.orders.length + " live ticket" + (state.orders.length === 1 ? "" : "s") + " in " + cfg.secondaryViewLabel;

    document.getElementById("ticket-count").textContent = state.orders.length + " active tickets";
    const list = document.getElementById("tickets-list");
    list.innerHTML = "";
    if (state.orders.length === 0) {
      list.innerHTML = '<div class="meta">No tickets yet. Reserve an item on ' + cfg.primaryViewLabel + ' to watch it arrive live.</div>';
    } else {
      for (const order of state.orders) {
        const row = document.createElement("div");
        row.className = "ticket";
        row.innerHTML =
          '<div><span class="code">' + order.code + '</span> · <strong>' + order.itemName + '</strong> ×' + order.quantity +
          ' <span class="meta" style="display:inline">(' + order.slot + ' · ' + order.customer + ')</span></div>' +
          '<div style="display:flex;align-items:center;gap:8px"><span class="pill pill-live">' + order.status + '</span></div>';
        const advanceBtn = document.createElement("button");
        advanceBtn.type = "button";
        advanceBtn.className = "btn";
        advanceBtn.textContent = "Advance status";
        advanceBtn.onclick = () => advanceOrder(order.id);
        row.lastElementChild.appendChild(advanceBtn);
        list.appendChild(row);
      }
    }

    const arch = document.getElementById("arch-list");
    arch.innerHTML = (cfg.architectureNodes || []).map((n) =>
      '<div class="item"><div class="item-top"><span class="item-name">' + n.label + '</span><span class="tag">' + n.role + '</span></div><div class="meta">' + (n.sublabel || n.id) + '</div></div>'
    ).join("");
  }

  async function placeOrder(itemId) {
    if (PREVIEW_ONLY) {
      showStatus("Static candidate mock — switch to Live App to submit real orders to server.mjs.", false);
      return;
    }
    const slot = document.getElementById("slot-select").value;
    const rawCustomer = document.getElementById("customer-input").value.trim();
    const body = state.config.authMode === "email-account"
      ? { itemId, slot, email: rawCustomer || "owner@bakery.local", customer: rawCustomer || "owner@bakery.local", quantity: 1 }
      : { itemId, slot, customer: rawCustomer || "Morning Guest", quantity: 1 };
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) {
      showStatus(data.error || "Could not place order", true);
      return;
    }
    state.items = data.items;
    state.orders = data.orders;
    showStatus("Ticket " + data.order.code + " queued for " + data.order.slot + " (" + data.order.itemName + ").", false);
    render();
  }

  async function advanceOrder(orderId) {
    if (PREVIEW_ONLY) return;
    const res = await fetch("/api/orders/" + encodeURIComponent(orderId), {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
    const data = await res.json();
    if (res.ok) {
      state.orders = data.orders;
      showStatus("Ticket " + data.order.code + " moved to " + data.order.status + ".", false);
      render();
    }
  }

  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => setRoute(btn.dataset.route));
  });

  async function hydrate() {
    if (PREVIEW_ONLY) {
      state.items = [
        { id: "m1", name: "Butter Croissant", category: "Viennoiserie", price: "$4.50", stock: 18, tags: ["warm"] },
        { id: "m2", name: "Cardamom Morning Bun", category: "Viennoiserie", price: "$5.25", stock: 12, tags: ["signature"] },
        { id: "m3", name: "Country Sourdough Boule", category: "Loaves", price: "$9.00", stock: 8, tags: ["fermented"] },
      ];
      render();
      return;
    }
    try {
      const res = await fetch("/api/state");
      if (res.ok) {
        const payload = await res.json();
        state = { config: payload.config, items: payload.items, orders: payload.orders };
        render();
      }
    } catch {
      render();
    }
  }

  setRoute("/");
  void hydrate();
})();
</script>
</body>
</html>
`;
}

export class JourneyManager {
  private readonly options: JourneyOptions;
  private state: JourneyState | null = null;
  private boundary: SandboxBoundary | null = null;
  private child: ChildProcess | null = null;
  private seq = 0;

  constructor(options: JourneyOptions = {}) {
    this.options = options;
  }

  current(): JourneyState | null {
    return this.state;
  }

  private siIdentity(): { mode: "live-acp" | "simulated-local"; label: string } {
    const live = this.options.getLiveAgentLabel?.();
    if (live) {
      return { mode: "live-acp", label: `Live SI · ACP (${live})` };
    }
    return { mode: "simulated-local", label: "Simulated SI (local deterministic builder)" };
  }

  private writeSafe(relPath: string, content: string): number {
    if (!this.boundary) throw new Error("Journey sandbox is not initialized");
    const check = this.boundary.checkPath(relPath, { origin: "journey.write", rejectSymlinks: true });
    if (!check.ok) throw new Error(`Sandbox rejected write to ${relPath}: ${check.reason}`);
    mkdirSync(dirname(check.resolvedPath), { recursive: true });
    writeFileSync(check.resolvedPath, content, "utf8");
    return statSync(check.resolvedPath).size;
  }

  readArtifact(name: string): { content: string; contentType: string } | null {
    if (!this.boundary || !this.state) return null;
    const found = this.state.artifacts.find((a) => a.name === name);
    if (!found) return null;
    const check = this.boundary.checkPath(found.path, { origin: "journey.readArtifact", rejectSymlinks: true });
    if (!check.ok) return null;
    try {
      const content = readFileSync(check.resolvedPath, "utf8");
      const contentType = found.name.endsWith(".html")
        ? "text/html; charset=utf-8"
        : found.name.endsWith(".json") || found.name.endsWith(".jsonl")
          ? "application/json; charset=utf-8"
          : "text/plain; charset=utf-8";
      return { content, contentType };
    } catch {
      return null;
    }
  }

  renderCandidatePreview(candidateId: string): string | null {
    if (!this.state) return null;
    const candidate = this.state.candidates.find((c) => c.id === candidateId) ?? this.state.candidates[0];
    if (!candidate) return null;
    const cfg = this.buildAppConfig(this.state, candidate.id);
    return generatedAppHtml(cfg, true);
  }

  private buildAppConfig(state: JourneyState, overrideCandidateId?: string): AppConfig {
    const cid = overrideCandidateId ?? state.activeCandidateId;
    const candidate = state.candidates.find((c) => c.id === cid) ??
      state.candidates[0] ?? {
        id: "editorial-counter",
        name: "Warm Counter Editorial",
        density: "editorial" as const,
        layout: "counter-split" as const,
      };
    const authMode = state.unknowns.find((u) => u.id === "auth-policy")?.resolvedChoice ?? "guest-code";
    const soldOutPolicy = state.unknowns.find((u) => u.id === "sold-out-policy")?.resolvedChoice ?? "waitlist";
    return {
      id: state.id,
      slug: state.domain.slug,
      title: state.domain.title,
      summary: state.domain.summary,
      revision: state.revision,
      candidateId: candidate.id,
      candidateName: candidate.name,
      density: candidate.density,
      layout: candidate.layout,
      authMode,
      soldOutPolicy,
      primaryViewLabel: state.domain.primaryViewLabel,
      secondaryViewLabel: state.domain.secondaryViewLabel,
      slotLabel: state.domain.slotLabel,
      slots: state.domain.slots,
      workflowStates: state.domain.workflowStates,
      extraFeatures: state.domain.extraFeatures,
      architectureNodes: state.architecture.nodes.map((n) => ({
        id: n.id,
        label: n.label,
        sublabel: n.sublabel,
        role: n.role,
      })),
      siMode: state.siMode,
      siLabel: state.siLabel,
      updatedAt: new Date().toISOString(),
    };
  }

  private projectToDisk(state: JourneyState, resetData = false): JourneyArtifactInfo[] {
    const config = this.buildAppConfig(state);
    const pkgJson = JSON.stringify(
      {
        name: `visualizer-app-${state.domain.slug}`,
        version: `0.1.${state.revision}`,
        private: true,
        type: "module",
        scripts: {
          start: "node server.mjs",
          dev: "node server.mjs",
        },
      },
      null,
      2,
    );
    const serverJs = generatedServerSource();
    const indexHtml = generatedAppHtml(config, false);
    const mermaid = projectToMermaid(state.architecture);
    const systemSpecJson = JSON.stringify(state.architecture, null, 2);
    const flowGraphJson = JSON.stringify({ nodes: state.flowNodes, edges: state.flowEdges }, null, 2);
    const candidatesJson = JSON.stringify(
      { activeCandidateId: state.activeCandidateId, candidates: state.candidates },
      null,
      2,
    );
    const decisionsJsonl = state.decisions.map((d) => JSON.stringify(d)).join("\n") + "\n";
    const handoffObj = {
      id: state.id,
      prompt: state.prompt,
      revision: state.revision,
      siMode: state.siMode,
      activeCandidateId: state.activeCandidateId,
      appUrl: state.app.url,
      unknowns: state.unknowns.map((u) => ({ id: u.id, resolvedChoice: u.resolvedChoice ?? null })),
      architectureMermaid: mermaid,
      digest: digestJson({ prompt: state.prompt, rev: state.revision, arch: state.architecture }),
    };
    const handoffJson = JSON.stringify(handoffObj, null, 2);

    const pkgBytes = this.writeSafe("package.json", pkgJson + "\n");
    const srvBytes = this.writeSafe("server.mjs", serverJs);
    this.writeSafe("config.json", JSON.stringify(config, null, 2) + "\n");
    const htmlBytes = this.writeSafe("public/index.html", indexHtml);

    // Preserve live orders across edits while merging newly added catalog items!
    const dataCheck = this.boundary?.checkPath("data.json", { origin: "journey.data", rejectSymlinks: true });
    let existingOrders: unknown[] = [];
    let nextOrderNum = 101;
    let existingItemsById = new Map<string, { stock: number }>();
    if (!resetData && dataCheck?.ok) {
      try {
        const prev = JSON.parse(readFileSync(dataCheck.resolvedPath, "utf8")) as {
          items?: Array<{ id: string; stock: number }>;
          orders?: unknown[];
          nextOrderNum?: number;
        };
        if (Array.isArray(prev.orders)) existingOrders = prev.orders;
        if (typeof prev.nextOrderNum === "number") nextOrderNum = prev.nextOrderNum;
        if (Array.isArray(prev.items)) {
          existingItemsById = new Map(prev.items.map((item) => [item.id, { stock: item.stock }]));
        }
      } catch {
        // rewrite fresh data.json
      }
    }
    const mergedItems = state.domain.items.map((item) => ({
      ...item,
      stock: existingItemsById.get(item.id)?.stock ?? item.stock,
    }));
    this.writeSafe(
      "data.json",
      JSON.stringify({ items: mergedItems, orders: existingOrders, nextOrderNum }, null, 2) + "\n",
    );

    const mmdBytes = this.writeSafe("artifacts/architecture.mmd", mermaid + "\n");
    const sysBytes = this.writeSafe("artifacts/system-spec.json", systemSpecJson + "\n");
    const flowBytes = this.writeSafe("artifacts/flow-graph.json", flowGraphJson + "\n");
    const candBytes = this.writeSafe("artifacts/design-candidates.json", candidatesJson + "\n");
    const decBytes = this.writeSafe("artifacts/decisions.jsonl", decisionsJsonl);
    const handoffBytes = this.writeSafe("artifacts/handoff.json", handoffJson + "\n");

    return [
      {
        name: "server.mjs",
        kind: "code",
        path: "server.mjs",
        bytes: srvBytes,
        description: "Live Node HTTP loopback app & REST API",
      },
      {
        name: "index.html",
        kind: "code",
        path: "public/index.html",
        bytes: htmlBytes,
        description: "Interactive storefront & queue UI",
      },
      {
        name: "package.json",
        kind: "code",
        path: "package.json",
        bytes: pkgBytes,
        description: "Runnable Node package manifest",
      },
      {
        name: "architecture.mmd",
        kind: "diagram",
        path: "artifacts/architecture.mmd",
        bytes: mmdBytes,
        description: "Mermaid architecture projection",
      },
      {
        name: "system-spec.json",
        kind: "diagram",
        path: "artifacts/system-spec.json",
        bytes: sysBytes,
        description: "Archify-Lite system specification",
      },
      {
        name: "flow-graph.json",
        kind: "graph",
        path: "artifacts/flow-graph.json",
        bytes: flowBytes,
        description: "Interconnected SDLC & state flow graph",
      },
      {
        name: "design-candidates.json",
        kind: "diagram",
        path: "artifacts/design-candidates.json",
        bytes: candBytes,
        description: "Candidate design specs & cost choices",
      },
      {
        name: "decisions.jsonl",
        kind: "log",
        path: "artifacts/decisions.jsonl",
        bytes: decBytes,
        description: "Bitemporal decision & revision log",
      },
      {
        name: "handoff.json",
        kind: "handoff",
        path: "artifacts/handoff.json",
        bytes: handoffBytes,
        description: "Deterministic handoff digest & artifacts",
      },
    ];
  }

  private emit(): void {
    if (!this.state) return;
    const surface = buildJourneyA2UiSurface(this.state);
    this.options.onUpdate?.(this.state, surface);
  }

  private recordDecision(
    state: JourneyState,
    entry: {
      actor: "human" | "agent" | "system";
      layer: "rule" | "decision-model" | "si-acp" | "human";
      simulated?: boolean;
      summary: string;
      detail: string;
      coordinate?: DimensionCoordinate;
      reversible?: boolean;
    },
  ): JourneyDecisionRecord {
    const authMode = state.unknowns.find((u) => u.id === "auth-policy")?.resolvedChoice ?? "guest-code";
    const fulfillmentMode = state.unknowns.find((u) => u.id === "sold-out-policy")?.resolvedChoice ?? "waitlist";
    const record: JourneyDecisionRecord = {
      id: `dec-${state.decisions.length + 1}`,
      revision: state.revision,
      at: new Date().toISOString(),
      actor: entry.actor,
      layer: entry.layer,
      ...(entry.simulated ? { simulated: true } : {}),
      summary: entry.summary,
      detail: entry.detail,
      coordinate: entry.coordinate ?? defaultCoordinate(DEFAULT_DIMENSION_AXES),
      reversible: entry.reversible ?? true,
      snapshotDigest: digestJson({
        rev: state.revision,
        candidate: state.activeCandidateId,
        authMode,
        fulfillmentMode,
        extra: state.domain.extraFeatures,
      }),
      config: {
        candidateId: state.activeCandidateId,
        authMode,
        fulfillmentMode,
        extraFeatures: [...state.domain.extraFeatures],
      },
    };
    state.decisions = [record, ...state.decisions];
    return record;
  }

  private refreshDerived(state: JourneyState): void {
    const pendingIrreversible = state.approvals.filter((a) => a.status === "pending").length;
    const flow = buildJourneyFlowGraph(state.domain, state.stage, state.unknowns, state.siMode, pendingIrreversible);
    state.flowNodes = flow.nodes;
    state.flowEdges = flow.edges;
    state.artifacts = this.projectToDisk(state, false);
    state.app.lastUpdatedAt = new Date().toISOString();
    state.nextPreparedView = state.app.status === "running" ? "Live App" : "Design";
  }

  async stopApp(): Promise<void> {
    const proc = this.child;
    this.child = null;
    if (proc && !proc.killed) {
      proc.kill("SIGTERM");
      await new Promise<void>((resolveDone) => {
        const timer = setTimeout(() => {
          try {
            proc.kill("SIGKILL");
          } catch {
            // already exited
          }
          resolveDone();
        }, 1500);
        proc.once("exit", () => {
          clearTimeout(timer);
          resolveDone();
        });
      });
    }
    if (this.state) {
      this.state.app.status = "stopped";
      this.state.app.health = "unknown";
      this.state.app.url = "";
      this.state.app.port = 0;
    }
  }

  private async spawnAndVerify(appRoot: string): Promise<{ url: string; port: number; healthy: boolean }> {
    await this.stopApp();
    return new Promise((resolveStart, rejectStart) => {
      const child = spawn(process.execPath, ["server.mjs"], {
        cwd: appRoot,
        stdio: ["ignore", "pipe", "pipe"],
        env: { PATH: process.env.PATH ?? "" },
      });
      this.child = child;
      let stdout = "";
      let stderr = "";
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        child.kill("SIGTERM");
        rejectStart(new Error(`Generated app did not become ready in time. ${stderr}`));
      }, 10_000);

      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString("utf8");
        const match = stdout.match(/READY (http:\/\/127\.0\.0\.1:(\d+))/);
        if (match && match[1] && !settled) {
          settled = true;
          clearTimeout(timer);
          const url = match[1];
          const port = Number(match[2]);
          void fetch(`${url}/health`)
            .then((r) => r.ok)
            .catch(() => false)
            .then((healthy) => resolveStart({ url, port, healthy }));
        }
      });

      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf8");
      });

      child.once("exit", (code) => {
        if (this.child === child) this.child = null;
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          rejectStart(new Error(`Generated app exited early (${code ?? "signal"}): ${stderr}`));
        }
      });
    });
  }

  async start(prompt: string): Promise<JourneyState> {
    const cleanPrompt = prompt.replace(/\s+/g, " ").trim();
    if (!cleanPrompt) throw new Error("Prompt is required to start a journey.");

    await this.stopApp();
    const id = `j-${++this.seq}-${Date.now().toString(36)}`;
    const si = this.siIdentity();
    const domain = buildDomainSpecFromPrompt(cleanPrompt);
    const candidates = buildCandidateDesigns(domain);
    const activeCandidateId = candidates[0]?.id ?? "editorial-counter";
    const unknowns = buildInitialUnknowns(domain, cleanPrompt);
    const architecture = proposeJourneyArchitecture(domain, unknowns, activeCandidateId);

    const dataDir = this.options.dataDir ?? resolveDataDir(this.options.env);
    const appRoot = resolve(join(dataDir, "journey-apps", `${domain.slug}-${id}`));
    mkdirSync(appRoot, { recursive: true });
    this.boundary = createSandboxBoundary(appRoot, { origin: "journey.workspace" });

    const sandboxRootLabel = `.visualizer/journey-apps/${domain.slug}`;
    const now = new Date().toISOString();
    const initialFlow = buildJourneyFlowGraph(domain, "building", unknowns, si.mode, 0);

    const nextState: JourneyState = {
      id,
      prompt: cleanPrompt,
      stage: "building",
      revision: 1,
      siMode: si.mode,
      siLabel: si.label,
      domain,
      activeCandidateId,
      candidates,
      architecture,
      flowNodes: initialFlow.nodes,
      flowEdges: initialFlow.edges,
      unknowns,
      decisions: [],
      evidence: [
        {
          id: "ev-sandbox",
          check: "Sandbox boundary containment (#216)",
          layer: "L4",
          verdict: "pass",
          detail: `Scoped strictly to ${sandboxRootLabel} with symlink rejection`,
          at: now,
        },
        {
          id: "ev-arch",
          check: "Archify-Lite schema validation",
          layer: "L4",
          verdict: validateArchifyLiteSpec(architecture).ok ? "pass" : "fail",
          detail: `${architecture.nodes.length} nodes, ${architecture.edges.length} edges`,
          at: now,
        },
      ],
      approvals: [],
      artifacts: [],
      app: {
        status: "starting",
        url: "",
        port: 0,
        sandboxRootLabel,
        health: "unknown",
        lastUpdatedAt: now,
      },
      nextPreparedView: "Live App",
    };

    this.recordDecision(nextState, {
      actor: "agent",
      layer: si.mode === "live-acp" ? "si-acp" : "rule",
      simulated: si.mode === "simulated-local",
      summary: `Started "${domain.title}" without upfront questionnaire`,
      detail: `Inferred ${domain.items.length} items, ${candidates.length} candidate designs, and ${unknowns.filter((u) => !u.resolvedChoice).length} non-blocking unknowns.`,
      reversible: true,
    });

    this.state = nextState;
    nextState.artifacts = this.projectToDisk(nextState, true);
    this.emit();

    try {
      const started = await this.spawnAndVerify(appRoot);
      nextState.stage = "running";
      nextState.app = {
        ...nextState.app,
        status: "running",
        url: started.url,
        port: started.port,
        health: started.healthy ? "healthy" : "unhealthy",
        lastUpdatedAt: new Date().toISOString(),
      };
      nextState.evidence.push({
        id: "ev-health",
        check: "Live loopback application GET /health",
        layer: "L5",
        verdict: started.healthy ? "pass" : "fail",
        detail: `${started.url}/health returned 200 OK`,
        at: new Date().toISOString(),
      });
      this.refreshDerived(nextState);
      this.emit();
      return nextState;
    } catch (error) {
      nextState.stage = "failed";
      nextState.app.status = "failed";
      nextState.app.error = error instanceof Error ? error.message : "Failed to start generated app";
      this.emit();
      return nextState;
    }
  }

  resolveUnknown(unknownId: string, choice: string, by: "human" | "agent" = "human"): JourneyState {
    if (!this.state) throw new Error("No active journey");
    const target = this.state.unknowns.find((u) => u.id === unknownId);
    if (!target) throw new Error(`Unknown ${unknownId} not found`);
    const option = target.options.find((o) => o.value === choice);
    if (!option) throw new Error(`Invalid choice ${choice} for ${unknownId}`);

    target.resolvedChoice = option.value;
    target.resolvedBy = by;
    target.resolvedAt = new Date().toISOString();
    this.state.revision += 1;
    this.state.architecture = proposeJourneyArchitecture(
      this.state.domain,
      this.state.unknowns,
      this.state.activeCandidateId,
    );
    this.recordDecision(this.state, {
      actor: by,
      layer: by === "human" ? "human" : "decision-model",
      summary: `Resolved "${option.label}" for ${target.id}`,
      detail: option.effect,
      coordinate: { ...defaultCoordinate(DEFAULT_DIMENSION_AXES), certainty: "known", [target.dimension]: "known" },
      reversible: true,
    });
    this.refreshDerived(this.state);
    this.emit();
    return this.state;
  }

  selectCandidate(candidateId: string): JourneyState {
    if (!this.state) throw new Error("No active journey");
    const candidate = this.state.candidates.find((c) => c.id === candidateId);
    if (!candidate) throw new Error(`Candidate ${candidateId} not found`);
    this.state.activeCandidateId = candidate.id;
    this.state.revision += 1;
    this.state.architecture = proposeJourneyArchitecture(
      this.state.domain,
      this.state.unknowns,
      this.state.activeCandidateId,
    );
    this.recordDecision(this.state, {
      actor: "human",
      layer: "human",
      summary: `Switched live app design to ${candidate.name}`,
      detail: candidate.rationale,
      coordinate: { ...defaultCoordinate(DEFAULT_DIMENSION_AXES), layer: "ui" },
      reversible: true,
    });
    this.refreshDerived(this.state);
    this.emit();
    return this.state;
  }

  mutate(patch: { promptEdit?: string; architecture?: ArchifyLiteSpec }): JourneyState {
    if (!this.state) throw new Error("No active journey");
    const changes: string[] = [];

    if (patch.promptEdit && patch.promptEdit.trim()) {
      const edit = patch.promptEdit.trim();
      const extra = [...this.state.domain.extraFeatures, edit];
      this.state.domain = buildDomainSpecFromPrompt(this.state.prompt, extra);
      changes.push(`Applied prompt edit: "${edit}"`);
    }

    if (patch.architecture && validateArchifyLiteSpec(patch.architecture).ok) {
      this.state.architecture = patch.architecture;
      changes.push(`Updated System architecture (${patch.architecture.nodes.length} nodes)`);
    } else if (changes.length > 0) {
      this.state.architecture = proposeJourneyArchitecture(
        this.state.domain,
        this.state.unknowns,
        this.state.activeCandidateId,
      );
    }

    if (changes.length === 0) return this.state;
    this.state.revision += 1;
    this.recordDecision(this.state, {
      actor: "human",
      layer: "human",
      summary: changes[0] ?? "Updated live project",
      detail: changes.join(" · "),
      reversible: true,
    });
    this.refreshDerived(this.state);
    this.emit();
    return this.state;
  }

  rewindToDecision(decisionId: string): JourneyState {
    if (!this.state) throw new Error("No active journey");
    const target = this.state.decisions.find((d) => d.id === decisionId);
    if (!target) throw new Error(`Decision ${decisionId} not found`);

    this.state.activeCandidateId = target.config.candidateId;
    this.state.domain = buildDomainSpecFromPrompt(this.state.prompt, target.config.extraFeatures);
    for (const u of this.state.unknowns) {
      if (u.id === "auth-policy") u.resolvedChoice = target.config.authMode;
      if (u.id === "sold-out-policy") u.resolvedChoice = target.config.fulfillmentMode;
    }
    this.state.architecture = proposeJourneyArchitecture(
      this.state.domain,
      this.state.unknowns,
      this.state.activeCandidateId,
    );
    this.state.revision += 1;
    this.recordDecision(this.state, {
      actor: "human",
      layer: "human",
      summary: `Rewound project to Rev ${target.revision} (${target.id})`,
      detail: `Restored candidate ${target.config.candidateId}, auth=${target.config.authMode}, edits=${target.config.extraFeatures.length}.`,
      coordinate: { ...defaultCoordinate(DEFAULT_DIMENSION_AXES), time: "past" },
      reversible: true,
    });
    this.refreshDerived(this.state);
    this.emit();
    return this.state;
  }

  requestIrreversibleAction(input: {
    title: string;
    detail: string;
    command: string;
    scope?: "sandbox" | "outside";
  }): JourneyState {
    if (!this.state) throw new Error("No active journey");
    const req: JourneyApprovalRequest = {
      id: `appr-${this.state.approvals.length + 1}`,
      title: input.title,
      detail: input.detail,
      command: input.command,
      risk: "irreversible",
      scope: input.scope ?? "outside",
      status: "pending",
      createdAt: new Date().toISOString(),
    };
    this.state.approvals = [req, ...this.state.approvals];
    this.refreshDerived(this.state);
    this.emit();
    return this.state;
  }

  decideApproval(approvalId: string, allow: boolean): JourneyState {
    if (!this.state) throw new Error("No active journey");
    const req = this.state.approvals.find((a) => a.id === approvalId);
    if (!req) throw new Error(`Approval ${approvalId} not found`);
    req.status = allow ? "approved" : "declined";
    req.decidedAt = new Date().toISOString();
    this.state.revision += 1;
    this.recordDecision(this.state, {
      actor: "human",
      layer: "human",
      summary: `${allow ? "Approved" : "Declined"} irreversible action: ${req.title}`,
      detail: req.command,
      coordinate: { ...defaultCoordinate(DEFAULT_DIMENSION_AXES), risk: "irreversible" },
      reversible: false,
    });
    this.state.evidence.push({
      id: `ev-appr-${req.id}`,
      check: `Irreversible approval: ${req.title}`,
      layer: "L5",
      verdict: allow ? "pass" : "pending",
      detail: allow ? "Signed by human operator" : "Declined by human operator — blocked safely",
      at: new Date().toISOString(),
    });
    this.refreshDerived(this.state);
    this.emit();
    return this.state;
  }

  async dispose(): Promise<void> {
    await this.stopApp();
    this.state = null;
    this.boundary = null;
  }
}
