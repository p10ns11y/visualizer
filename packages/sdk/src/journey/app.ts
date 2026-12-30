// [SPIKE][journey] The build step: plan + answers + design -> the files of a real, runnable app.
// Zero dependencies on purpose: Node's own http, fs and test runner. Nothing to install, nothing to pay for,
// so the app runs on any machine with Node and the journey always ends with something live (#270 §5, #36).
// Deterministic: the same inputs give byte-identical files, so a receipt hash means something.
import {
  architecture,
  architectureMermaid,
  flowGraph,
  flowMermaid,
  type Architecture,
  type DesignCandidate,
  type FlowGraph,
} from "./designs";
import { resolvedAnswers, type JourneyAnswers, type JourneyPlan } from "./plan";

export type AppFiles = Record<string, string>;

export type AppConfig = {
  name: string;
  itemNoun: string;
  items: { id: string; name: string; price: number }[];
  slots: boolean;
  owner: boolean;
  slotMinutes: number;
  open: number;
  close: number;
  capacity: number;
  accounts: "none" | "email";
};

export function appConfig(plan: JourneyPlan, answers: JourneyAnswers): AppConfig {
  const r = resolvedAnswers(plan, answers);
  const [open, close] = r.hours.split("-").map(Number);
  return {
    name: plan.appName,
    itemNoun: plan.itemNoun,
    items: plan.items.map((i) => ({ ...i })),
    slots: plan.features.slots,
    owner: plan.features.owner,
    slotMinutes: Number(r.slotMinutes),
    open: open ?? 8,
    close: close ?? 17,
    capacity: 4,
    accounts: r.accounts === "email" ? "email" : "none",
  };
}

/** The event path a customer takes from the first screen to a placed order. */
export function happyPath(flow: FlowGraph): string[] {
  const path: string[] = [];
  const seen = new Set<string>();
  let at = flow.initial;
  const forward = ["ADD", "CHECKOUT", "PICK_SLOT", "PLACE", "OK"];
  while (!seen.has(at)) {
    seen.add(at);
    const edge = forward
      .map((event) => flow.edges.find((e) => e.from === at && e.event === event))
      .find((e) => e !== undefined);
    if (!edge) break;
    path.push(edge.event);
    at = edge.to;
  }
  return path;
}

export function designCss(design: DesignCandidate): string {
  const t = design.tokens;
  return `/* Design: ${design.name}. ${design.mood} */
:root {
  --bg: ${t.bg};
  --surface: ${t.surface};
  --ink: ${t.ink};
  --muted: ${t.muted};
  --accent: ${t.accent};
  --accent-ink: ${t.accentInk};
  --line: ${t.line};
  --radius: ${t.radius};
  --font: ${t.font};
  --display: ${t.display};
}
* { box-sizing: border-box; }
html, body { margin: 0; }
body { background: var(--bg); color: var(--ink); font: 16px/1.5 var(--font); min-height: 100dvh; }
header { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; padding: 1.25rem clamp(1rem, 4vw, 2.5rem); border-bottom: 1px solid var(--line); }
h1 { font-family: var(--display); font-size: clamp(1.4rem, 3vw, 2rem); margin: 0; letter-spacing: -0.01em; }
h2 { font-family: var(--display); font-size: 1.15rem; margin: 0 0 0.75rem; }
a { color: var(--accent); }
main { display: grid; gap: 1.25rem; grid-template-columns: minmax(0, 1.4fr) minmax(16rem, 1fr); padding: 1.25rem clamp(1rem, 4vw, 2.5rem); max-width: 68rem; margin: 0 auto; }
@media (max-width: 44rem) { main { grid-template-columns: minmax(0, 1fr); } }
section { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius); padding: 1rem 1.1rem; }
section[hidden] { display: none; }
.wide { grid-column: 1 / -1; }
ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.5rem; }
li.item { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; padding: 0.6rem 0; border-bottom: 1px dashed var(--line); }
li.item:last-child { border-bottom: 0; }
.price, .muted { color: var(--muted); }
button { font: inherit; border-radius: calc(var(--radius) * 0.7); border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 0.5rem 0.9rem; min-height: 44px; cursor: pointer; }
button.primary { background: var(--accent); color: var(--accent-ink); border-color: transparent; }
button:disabled { opacity: 0.5; cursor: not-allowed; }
button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.slots { display: grid; grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr)); gap: 0.5rem; }
.slots button[aria-pressed="true"] { background: var(--accent); color: var(--accent-ink); }
label { display: grid; gap: 0.25rem; margin-bottom: 0.75rem; }
input { font: inherit; padding: 0.55rem 0.7rem; border-radius: calc(var(--radius) * 0.6); border: 1px solid var(--line); background: var(--bg); color: var(--ink); min-height: 44px; }
.row { display: flex; gap: 0.5rem; flex-wrap: wrap; align-items: center; justify-content: space-between; }
.total { font-weight: 600; }
.error { color: var(--accent); min-height: 1.5em; }
table { width: 100%; border-collapse: collapse; }
th, td { text-align: left; padding: 0.5rem; border-bottom: 1px solid var(--line); vertical-align: top; }
@media (prefers-reduced-motion: no-preference) { section { transition: opacity 0.2s ease; } }
`;
}

function serverSource(config: AppConfig): string {
  return `// ${config.name}: zero-dependency Node server. Built by a Visualizer journey.
import { createServer } from "node:http";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const PUBLIC = join(ROOT, "public");

export const CONFIG = ${JSON.stringify(config, null, 2)};

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
};

const pad = (n) => String(n).padStart(2, "0");

export function today(now = new Date()) {
  return \`\${now.getFullYear()}-\${pad(now.getMonth() + 1)}-\${pad(now.getDate())}\`;
}

const LEAD_MINUTES = 15;
const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** Today while a slot is still ahead (with a short lead time), otherwise tomorrow from opening. */
export function pickupDay(now = new Date(), config = CONFIG) {
  const minutes = now.getHours() * 60 + now.getMinutes() + LEAD_MINUTES;
  if (minutes <= config.close * 60 - config.slotMinutes) return { day: today(now), after: minutes, tomorrow: false };
  const next = new Date(now);
  next.setDate(next.getDate() + 1);
  return { day: today(next), after: 0, tomorrow: true };
}

export function openSlots(now = new Date(), config = CONFIG) {
  const { after } = pickupDay(now, config);
  return slotsFor(config).filter((time) => toMinutes(time) >= after);
}

export function slotsFor(config = CONFIG) {
  if (!config.slots) return [];
  const out = [];
  for (let m = config.open * 60; m + config.slotMinutes <= config.close * 60; m += config.slotMinutes) {
    out.push(\`\${pad(Math.floor(m / 60))}:\${pad(m % 60)}\`);
  }
  return out;
}

function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

async function readBody(req, cap = 16 * 1024) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > cap) throw new Error("too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
}

export function validateOrder(input, taken, config = CONFIG, open = slotsFor(config)) {
  const errors = [];
  const lines = Array.isArray(input?.lines) ? input.lines : [];
  if (lines.length === 0) errors.push("Add at least one item.");
  const priced = [];
  for (const line of lines) {
    const item = config.items.find((i) => i.id === line?.id);
    const qty = Number(line?.qty);
    if (!item || !Number.isInteger(qty) || qty < 1 || qty > 20) {
      errors.push("An item in the basket is not on the menu.");
      continue;
    }
    priced.push({ id: item.id, name: item.name, qty, price: item.price });
  }
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  if (name.length < 1 || name.length > 60) errors.push("Add a name for the order.");
  let email;
  if (config.accounts === "email") {
    email = typeof input?.email === "string" ? input.email.trim() : "";
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email)) errors.push("Add an email address.");
  }
  let slot;
  if (config.slots) {
    slot = typeof input?.slot === "string" ? input.slot : "";
    if (!open.includes(slot)) errors.push("Pick a pickup time that is still ahead.");
    else if ((taken.get(slot) ?? 0) >= config.capacity) errors.push("That pickup time is full.");
  }
  if (errors.length > 0) return { ok: false, errors };
  const total = Math.round(priced.reduce((sum, l) => sum + l.qty * l.price, 0) * 100) / 100;
  return { ok: true, order: { name, ...(email ? { email } : {}), ...(slot ? { slot } : {}), lines: priced, total } };
}

export function createApp({ dataFile = process.env.DATA_FILE ?? join(ROOT, "data", "orders.json"), now = () => new Date() } = {}) {
  let chain = Promise.resolve();
  const load = async () => {
    try {
      return JSON.parse(await readFile(dataFile, "utf8"));
    } catch {
      return [];
    }
  };
  const save = async (orders) => {
    await mkdir(dirname(dataFile), { recursive: true });
    await writeFile(dataFile, JSON.stringify(orders, null, 2));
  };
  const takenOn = (orders, day) => {
    const taken = new Map();
    for (const o of orders) if (o.day === day && o.slot) taken.set(o.slot, (taken.get(o.slot) ?? 0) + 1);
    return taken;
  };

  return createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    try {
      if (req.method === "GET" && url.pathname === "/api/catalog") {
        const pickup = pickupDay(now());
        const taken = takenOn(await load(), pickup.day);
        return json(res, 200, {
          name: CONFIG.name,
          itemNoun: CONFIG.itemNoun,
          items: CONFIG.items,
          accounts: CONFIG.accounts,
          day: pickup.day,
          tomorrow: pickup.tomorrow,
          slots: openSlots(now()).map((time) => ({ time, left: CONFIG.capacity - (taken.get(time) ?? 0) })),
        });
      }
      if (req.method === "GET" && url.pathname === "/api/orders") {
        const day = url.searchParams.get("day") ?? pickupDay(now()).day;
        const orders = (await load()).filter((o) => o.day === day);
        return json(res, 200, { day, orders });
      }
      if (req.method === "POST" && url.pathname === "/api/orders") {
        const input = await readBody(req);
        const result = await (chain = chain.then(async () => {
          const orders = await load();
          const pickup = pickupDay(now());
          const checked = validateOrder(input, takenOn(orders, pickup.day), CONFIG, openSlots(now()));
          if (!checked.ok) return checked;
          const order = {
            id: \`o\${Date.now().toString(36)}\${Math.random().toString(36).slice(2, 6)}\`,
            day: pickup.day,
            createdAt: new Date().toISOString(),
            ...checked.order,
          };
          await save([...orders, order]);
          return { ok: true, order };
        }));
        return result.ok ? json(res, 201, { order: result.order }) : json(res, 400, { errors: result.errors });
      }
      if (req.method !== "GET") return json(res, 405, { error: "Method not allowed" });
      const route = url.pathname === "/" ? "/index.html" : url.pathname === "/owner" ? "/owner.html" : url.pathname;
      const file = normalize(join(PUBLIC, route));
      if (!file.startsWith(PUBLIC + sep)) return json(res, 404, { error: "Not found" });
      const body = await readFile(file).catch(() => undefined);
      if (!body) return json(res, 404, { error: "Not found" });
      res.writeHead(200, {
        "content-type": TYPES[extname(file)] ?? "application/octet-stream",
        "cache-control": "no-store",
        "content-security-policy": "default-src 'self'; frame-ancestors http://127.0.0.1:* http://localhost:*",
      });
      res.end(body);
    } catch {
      json(res, 500, { error: "Something went wrong." });
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createApp();
  server.listen(Number(process.env.PORT ?? 0), "127.0.0.1", () => {
    console.log(\`\${CONFIG.name} running at http://127.0.0.1:\${server.address().port}/\`);
  });
}
`;
}

function flowSource(flow: FlowGraph): string {
  return `// The order flow as an explicit state machine. The same graph Visualizer draws in its skeletal view.
export const FLOW = ${JSON.stringify(flow, null, 2)};

export function createFlow(onChange) {
  let state = FLOW.initial;
  return {
    get state() {
      return state;
    },
    can(event) {
      return FLOW.edges.some((e) => e.from === state && e.event === event);
    },
    send(event) {
      const edge = FLOW.edges.find((e) => e.from === state && e.event === event);
      if (!edge) return false;
      state = edge.to;
      onChange?.(state, event);
      return true;
    },
  };
}
`;
}

function appSource(config: AppConfig): string {
  return `// ${config.name}: the customer page. Every screen change goes through the flow machine.
import { createFlow } from "./flow.js";

const $ = (sel) => document.querySelector(sel);
const money = (n) => (n === 0 ? "Free" : n.toLocaleString(undefined, { style: "currency", currency: "EUR" }));
const basket = new Map();
let catalog = { items: [], slots: [], accounts: "none" };
let slot = "";

const SHOW = {
  browsing: ["menu", "basket"],
  cart: ["menu", "basket"],
  slot: ["slot", "basket"],
  details: ["details", "basket"],
  placing: ["details", "basket"],
  failed: ["details", "basket"],
  placed: ["done"],
};

const flow = createFlow((state, event) => {
  render();
  // Tell a Visualizer host which state the person is in, so its skeletal view lights the live state.
  if (window.parent !== window) window.parent.postMessage({ type: "visualizer-app-state", state, event }, "*");
});

function render() {
  const visible = SHOW[flow.state] ?? ["menu"];
  for (const section of document.querySelectorAll("main > section")) section.hidden = !visible.includes(section.id);
  const lines = [...basket.entries()].filter(([, qty]) => qty > 0);
  $("#basket-lines").replaceChildren(
    ...(lines.length === 0
      ? [Object.assign(document.createElement("li"), { className: "muted", textContent: "Nothing yet." })]
      : lines.map(([id, qty]) => {
          const item = catalog.items.find((i) => i.id === id);
          const li = document.createElement("li");
          li.className = "row";
          li.textContent = \`\${qty} × \${item?.name ?? id}\`;
          return li;
        })),
  );
  const total = lines.reduce((sum, [id, qty]) => sum + qty * (catalog.items.find((i) => i.id === id)?.price ?? 0), 0);
  $("#total").textContent = total.toLocaleString(undefined, { style: "currency", currency: "EUR" });
  $("#checkout").hidden = !(flow.state === "cart");
  $("#checkout").disabled = lines.length === 0;
  $("#more").hidden = flow.state !== "slot";
  $("#chosen").textContent = slot ? \`Pickup at \${slot}\` : "";
  $("#place").disabled = flow.state === "placing";
}

function renderMenu() {
  $("#items").replaceChildren(
    ...catalog.items.map((item) => {
      const li = document.createElement("li");
      li.className = "item";
      const label = document.createElement("span");
      label.append(item.name, " ", Object.assign(document.createElement("span"), { className: "price", textContent: money(item.price) }));
      const add = Object.assign(document.createElement("button"), { type: "button", textContent: "Add" });
      add.setAttribute("aria-label", \`Add \${item.name}\`);
      add.addEventListener("click", () => {
        basket.set(item.id, (basket.get(item.id) ?? 0) + 1);
        if (flow.state === "browsing") flow.send("ADD");
        else render();
      });
      li.append(label, add);
      return li;
    }),
  );
}

function renderSlots() {
  if ($("#slot-day")) $("#slot-day").textContent = catalog.tomorrow ? "tomorrow" : "today";
  if (catalog.slots.length === 0) {
    $("#slots").replaceChildren(Object.assign(document.createElement("p"), { className: "muted", textContent: "No pickup times left." }));
    return;
  }
  $("#slots").replaceChildren(
    ...catalog.slots.map(({ time, left }) => {
      const b = Object.assign(document.createElement("button"), { type: "button", textContent: \`\${time}\` });
      b.disabled = left <= 0;
      b.title = left > 0 ? \`\${left} left\` : "Full";
      b.setAttribute("aria-pressed", String(time === slot));
      b.addEventListener("click", () => {
        slot = time;
        flow.send("PICK_SLOT");
      });
      return b;
    }),
  );
}

async function place(event) {
  event.preventDefault();
  if (!flow.send("PLACE") && !flow.send("RETRY")) return;
  $("#error").textContent = "";
  const body = {
    name: $("#name").value,
    ...(catalog.accounts === "email" ? { email: $("#email").value } : {}),
    ...(slot ? { slot } : {}),
    lines: [...basket.entries()].filter(([, q]) => q > 0).map(([id, qty]) => ({ id, qty })),
  };
  try {
    const res = await fetch("/api/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const reply = await res.json();
    if (!res.ok) throw new Error((reply.errors ?? ["Could not place the order."]).join(" "));
    $("#done-summary").textContent = \`Order \${reply.order.id} for \${reply.order.name}\${reply.order.slot ? \`, pickup at \${reply.order.slot}\` : ""}. Total \${money(reply.order.total)}.\`;
    flow.send("OK");
  } catch (error) {
    $("#error").textContent = error.message;
    flow.send("ERROR");
  }
}

async function boot() {
  catalog = await (await fetch("/api/catalog")).json();
  renderMenu();
  renderSlots();
  $("#email-row").hidden = catalog.accounts !== "email";
  $("#email").required = catalog.accounts === "email";
  $("#checkout").addEventListener("click", () => flow.send("CHECKOUT"));
  $("#more").addEventListener("click", () => flow.send("MORE") || flow.send("BACK"));
  $("#details-form").addEventListener("submit", place);
  $("#again").addEventListener("click", async () => {
    basket.clear();
    slot = "";
    catalog = await (await fetch("/api/catalog")).json();
    renderSlots();
    flow.send("NEW_ORDER");
  });
  render();
}

boot();
`;
}

function indexHtml(config: AppConfig): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${config.name}</title>
    <link rel="stylesheet" href="/styles.css" />
    <script type="module" src="/app.js"></script>
  </head>
  <body>
    <header>
      <h1>${config.name}</h1>
      ${config.owner ? `<a href="/owner">Today's orders</a>` : ""}
    </header>
    <main>
      <section id="menu" aria-labelledby="menu-h">
        <h2 id="menu-h">Pick your ${config.itemNoun}</h2>
        <ul id="items"></ul>
      </section>
      <section id="basket" aria-labelledby="basket-h">
        <h2 id="basket-h">Basket</h2>
        <ul id="basket-lines"></ul>
        <p class="row"><span>Total</span> <span id="total" class="total"></span></p>
        <p class="muted" id="chosen"></p>
        <div class="row">
          <button type="button" id="more">Back</button>
          <button type="button" id="checkout" class="primary" hidden>${config.slots ? "Choose pickup time" : "Checkout"}</button>
        </div>
      </section>
      ${
        config.slots
          ? `<section id="slot" aria-labelledby="slot-h" hidden>
        <h2 id="slot-h">Pickup time <span id="slot-day">today</span></h2>
        <p class="muted">Every ${config.slotMinutes} minutes, ${String(config.open).padStart(2, "0")}:00 to ${String(config.close).padStart(2, "0")}:00.</p>
        <div id="slots" class="slots"></div>
      </section>`
          : `<div id="slots" hidden></div>`
      }
      <section id="details" aria-labelledby="details-h" hidden>
        <h2 id="details-h">Your details</h2>
        <form id="details-form">
          <label>Name <input id="name" name="name" autocomplete="name" required maxlength="60" /></label>
          <label id="email-row" hidden>Email <input id="email" name="email" type="email" autocomplete="email" /></label>
          <p class="error" id="error" role="alert"></p>
          <button type="submit" id="place" class="primary">Place order</button>
        </form>
      </section>
      <section id="done" class="wide" aria-labelledby="done-h" hidden>
        <h2 id="done-h">Thank you</h2>
        <p id="done-summary"></p>
        <button type="button" id="again">New order</button>
      </section>
    </main>
  </body>
</html>
`;
}

function ownerHtml(config: AppConfig): string {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Today's orders · ${config.name}</title>
    <link rel="stylesheet" href="/styles.css" />
    <script type="module" src="/owner.js"></script>
  </head>
  <body>
    <header>
      <h1>Today's orders</h1>
      <a href="/">Customer page</a>
    </header>
    <main>
      <section class="wide" aria-labelledby="orders-h">
        <h2 id="orders-h"><span id="count">0</span> orders for <span id="day"></span></h2>
        <table>
          <thead><tr>${config.slots ? "<th>Pickup</th>" : ""}<th>Name</th>${config.accounts === "email" ? "<th>Email</th>" : ""}<th>Items</th><th>Total</th></tr></thead>
          <tbody id="orders"></tbody>
        </table>
      </section>
    </main>
  </body>
</html>
`;
}

function ownerSource(config: AppConfig): string {
  return `// Today's orders for the counter. Refreshes every five seconds.
const money = (n) => (n === 0 ? "Free" : n.toLocaleString(undefined, { style: "currency", currency: "EUR" }));
const SLOTS = ${config.slots};
const EMAIL = ${config.accounts === "email"};

async function refresh() {
  const { day, orders } = await (await fetch("/api/orders")).json();
  document.querySelector("#day").textContent = day;
  document.querySelector("#count").textContent = String(orders.length);
  const sorted = [...orders].sort((a, b) => String(a.slot ?? a.createdAt).localeCompare(String(b.slot ?? b.createdAt)));
  document.querySelector("#orders").replaceChildren(
    ...sorted.map((o) => {
      const tr = document.createElement("tr");
      const cells = [
        ...(SLOTS ? [o.slot ?? ""] : []),
        o.name,
        ...(EMAIL ? [o.email ?? ""] : []),
        o.lines.map((l) => \`\${l.qty} × \${l.name}\`).join(", "),
        money(o.total),
      ];
      for (const text of cells) tr.append(Object.assign(document.createElement("td"), { textContent: text }));
      return tr;
    }),
  );
}

refresh();
setInterval(refresh, 5000);
`;
}

function flowTest(flow: FlowGraph): string {
  const path = happyPath(flow);
  return `import assert from "node:assert/strict";
import test from "node:test";
import { FLOW, createFlow } from "../public/flow.js";

test("a customer reaches a placed order through the flow machine", () => {
  const flow = createFlow();
  for (const event of ${JSON.stringify(path)}) assert.ok(flow.send(event), event);
  assert.equal(flow.state, "placed");
});

test("events that are not in the graph change nothing", () => {
  const flow = createFlow();
  assert.equal(flow.send("PLACE"), false);
  assert.equal(flow.state, FLOW.initial);
});

test("a failed order can be retried", () => {
  const flow = createFlow();
  for (const event of ${JSON.stringify(path.slice(0, -1))}) flow.send(event);
  assert.ok(flow.send("ERROR"));
  assert.ok(flow.send("RETRY"));
  assert.equal(flow.state, "placing");
});
`;
}

function apiTest(config: AppConfig): string {
  const order = {
    name: "Test Customer",
    ...(config.accounts === "email" ? { email: "customer@example.com" } : {}),
    lines: [{ id: config.items[0]?.id ?? "i1", qty: 2 }],
  };
  return `import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { CONFIG, createApp, slotsFor } from "../server.mjs";

async function withServer(run) {
  // A fixed early morning, before any opening hour the app allows (07:00 at the earliest) plus the lead time,
  // so every slot is ahead and the test gives the same answer at any hour.
  const server = createApp({ dataFile: join(mkdtempSync(join(tmpdir(), "orders-")), "orders.json"), now: () => new Date(2026, 0, 5, 5, 0) });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = \`http://127.0.0.1:\${server.address().port}\`;
  try {
    await run(base);
  } finally {
    server.close();
  }
}

test("the catalog lists the menu${config.slots ? " and today's pickup slots" : ""}", () =>
  withServer(async (base) => {
    const catalog = await (await fetch(\`\${base}/api/catalog\`)).json();
    assert.equal(catalog.items.length, CONFIG.items.length);
    assert.equal(catalog.slots.length, slotsFor().length);
  }));

test("a valid order is saved and shows in today's orders", () =>
  withServer(async (base) => {
    const order = { ...${JSON.stringify(order)}${config.slots ? ", slot: slotsFor()[0]" : ""} };
    const res = await fetch(\`\${base}/api/orders\`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(order) });
    assert.equal(res.status, 201);
    const { orders } = await (await fetch(\`\${base}/api/orders\`)).json();
    assert.equal(orders.length, 1);
    assert.equal(orders[0].name, "Test Customer");
  }));

test("an order without a name is refused with a reason", () =>
  withServer(async (base) => {
    const res = await fetch(\`\${base}/api/orders\`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lines: [] }) });
    assert.equal(res.status, 400);
    const { errors } = await res.json();
    assert.ok(errors.length > 0);
  }));

test("the customer page is served", () =>
  withServer(async (base) => {
    const res = await fetch(\`\${base}/\`);
    assert.equal(res.status, 200);
    assert.match(await res.text(), /<h1>/);
  }));
`;
}

function readme(plan: JourneyPlan, config: AppConfig, design: DesignCandidate): string {
  return `# ${config.name}

Built by a Visualizer journey from one prompt:

> ${plan.prompt}

## Run

\`\`\`bash
npm run dev     # node server.mjs, prints the address
npm test        # node --test
\`\`\`

No dependencies. Orders are saved to \`data/orders.json\`.

## What it does

- Customers pick ${config.itemNoun}${config.slots ? `, choose a pickup time (every ${config.slotMinutes} minutes, ${config.open}:00 to ${config.close}:00)` : ""}, and place an order${config.accounts === "email" ? " with their email" : " with their name"}.
${config.owner ? "- The counter sees today's orders at `/owner`.\n" : ""}- Design: ${design.name}.

See \`docs/architecture.md\`, \`docs/flow.md\` and \`docs/decisions.md\`.
`;
}

/** Every file of the app. `docs/decisions.md` is written by the runner, which owns the decision log. */
export function generateApp(
  plan: JourneyPlan,
  answers: JourneyAnswers,
  design: DesignCandidate,
  /** SI's architecture and flow labels, when it made them; the docs and flow.js then show SI's version. */
  made: { architecture?: Architecture; flow?: FlowGraph } = {},
): AppFiles {
  const config = appConfig(plan, answers);
  const flow = made.flow ?? flowGraph(plan, config.accounts);
  const arch = made.architecture ?? architecture(plan);
  const files: AppFiles = {
    "package.json": `${JSON.stringify(
      {
        name: plan.slug,
        private: true,
        type: "module",
        scripts: {
          dev: "node server.mjs",
          start: "node server.mjs",
          test: "node --test test/flow.test.mjs test/api.test.mjs",
        },
        engines: { node: ">=20" },
      },
      null,
      2,
    )}\n`,
    "server.mjs": serverSource(config),
    "public/index.html": indexHtml(config),
    "public/styles.css": designCss(design),
    "public/flow.js": flowSource(flow),
    "public/app.js": appSource(config),
    "test/flow.test.mjs": flowTest(flow),
    "test/api.test.mjs": apiTest(config),
    "docs/architecture.md": `# Architecture\n\n\`\`\`mermaid\n${architectureMermaid(arch)}\`\`\`\n`,
    "docs/flow.md": `# Order flow\n\n\`\`\`mermaid\n${flowMermaid(flow)}\`\`\`\n`,
    "README.md": readme(plan, config, design),
    ".gitignore": "data/\nnode_modules/\n",
  };
  if (config.owner) {
    files["public/owner.html"] = ownerHtml(config);
    files["public/owner.js"] = ownerSource(config);
  }
  return files;
}

/** Which files differ between two builds: the receipt for "an edit changed the real work". */
export function changedFiles(before: AppFiles, after: AppFiles): string[] {
  const names = new Set([...Object.keys(before), ...Object.keys(after)]);
  return [...names].filter((n) => before[n] !== after[n]).sort();
}
