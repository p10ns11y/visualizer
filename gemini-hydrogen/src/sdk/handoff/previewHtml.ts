import { APP_TYPE_CARDS, extractPromptSignals, QUESTION_TABLE } from '../start/extraction';
import type { AppType, QuestionId, Sheet, VisualizerContext } from '../types';
import { themes, type Theme } from '../view/tokens';

const PREVIEW_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:;";

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeInlineJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Ensures any HTML document (synthesized, user-edited, or WebMCP-provided) carries
 * a strict offline CSP meta tag so sandboxed iframe execution cannot exfiltrate data.
 */
export function ensureSandboxedCsp(html: string): string {
  const cspTag = `<meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}" />`;
  if (/http-equiv=["']Content-Security-Policy["']/i.test(html)) {
    return html;
  }
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head([^>]*)>/i, `<head$1>\n  ${cspTag}`);
  }
  return `<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8" />\n  ${cspTag}\n</head>\n<body>\n${html}\n</body>\n</html>`;
}

function titleCase(word: string): string {
  if (!word) return '';
  return word.length <= 3 ? word.toUpperCase() : word[0].toUpperCase() + word.slice(1);
}

function answerLabel(
  type: AppType,
  qId: QuestionId,
  ctx: Pick<VisualizerContext, 'answers' | 'words' | 'promptText'>,
): string {
  const ans = ctx.answers[qId];
  const word = ctx.words[qId]?.trim();
  if (ans === '__words__' && word) return word;
  const qDef = QUESTION_TABLE[type].find((q) => q.id === qId);
  if (ans && qDef) {
    return qDef.options.find((o) => o.value === ans)?.label ?? ans;
  }
  const hint = extractPromptSignals(ctx.promptText).hints[qId];
  if (hint && qDef) {
    const opt = qDef.options.find((o) => o.value === hint);
    if (opt) return `${opt.label} (inferred)`;
  }
  return 'Unsettled';
}

function buildBodyByType(
  type: AppType,
  title: string,
  subtitle: string,
  topics: string[],
  nodes: Array<{ id: string; label: string; kind: string }>,
  meta: { who: string; hold: string; reach: string },
): { body: string; script: string } {
  const safeTopics = topics.length > 0 ? topics : [type, 'workflow', 'spec'];
  const seedLabels = nodes.slice(0, 4).map((n) => n.label.split('\n')[0]);

  if (type === 'game') {
    const body = `
    <main class="shell">
      <header class="bar">
        <div>
          <p class="eyebrow">Playable Prototype · ${escapeHtml(meta.who)}</p>
          <h1>${escapeHtml(title)}</h1>
        </div>
        <div class="hud">
          <span>Score <strong id="score">0</strong></span>
          <span>Best <strong id="best">0</strong></span>
          <button id="resetBtn" class="btn primary" type="button">New run</button>
        </div>
      </header>
      <p class="lead">${escapeHtml(subtitle)}</p>
      <div class="stage-wrap">
        <canvas id="playfield" width="640" height="320" aria-label="Interactive game playfield"></canvas>
      </div>
      <div class="controls-row">
        <span class="muted">Use Arrow keys / WASD or tap pads to collect glowing targets.</span>
        <div class="pad">
          <button type="button" class="btn" data-dir="up">Up</button>
          <button type="button" class="btn" data-dir="left">Left</button>
          <button type="button" class="btn" data-dir="down">Down</button>
          <button type="button" class="btn" data-dir="right">Right</button>
        </div>
      </div>
    </main>`;

    const script = `
      const canvas = document.getElementById('playfield');
      const ctx = canvas.getContext('2d');
      const scoreEl = document.getElementById('score');
      const bestEl = document.getElementById('best');
      const styles = getComputedStyle(document.documentElement);
      const teal = styles.getPropertyValue('--teal').trim() || '#0F5C50';
      const ink = styles.getPropertyValue('--ink').trim() || '#1F1B16';
      const paper = styles.getPropertyValue('--inset').trim() || '#EFE7DA';
      const accent = styles.getPropertyValue('--gem-topaz').trim() || '#C47E22';
      let player = { x: 80, y: 160, vx: 0, vy: 0 };
      let target = { x: 420, y: 140 };
      let score = 0, best = 0;
      function placeTarget() {
        target.x = 48 + Math.floor(Math.random() * (canvas.width - 96));
        target.y = 48 + Math.floor(Math.random() * (canvas.height - 96));
      }
      function move(dx, dy) {
        player.x = Math.max(20, Math.min(canvas.width - 20, player.x + dx));
        player.y = Math.max(20, Math.min(canvas.height - 20, player.y + dy));
        if (Math.hypot(player.x - target.x, player.y - target.y) < 30) {
          score += 10;
          if (score > best) best = score;
          scoreEl.textContent = String(score);
          bestEl.textContent = String(best);
          placeTarget();
        }
        draw();
      }
      function draw() {
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = 'rgba(128,128,128,0.18)';
        for (let x = 0; x < canvas.width; x += 40) { ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,canvas.height); ctx.stroke(); }
        for (let y = 0; y < canvas.height; y += 40) { ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(canvas.width,y); ctx.stroke(); }
        ctx.fillStyle = accent;
        ctx.beginPath(); ctx.arc(target.x, target.y, 13, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = teal;
        ctx.beginPath(); ctx.roundRect(player.x - 16, player.y - 16, 32, 32, 8); ctx.fill();
        ctx.fillStyle = ink;
        ctx.font = '12px ui-monospace, monospace';
        ctx.fillText('Reach: ' + ${safeInlineJson(meta.reach)}, 14, canvas.height - 14);
      }
      window.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowUp' || e.key === 'w') move(0, -24);
        if (e.key === 'ArrowDown' || e.key === 's') move(0, 24);
        if (e.key === 'ArrowLeft' || e.key === 'a') move(-24, 0);
        if (e.key === 'ArrowRight' || e.key === 'd') move(24, 0);
      });
      document.querySelectorAll('[data-dir]').forEach((b) => b.addEventListener('click', () => {
        const d = b.getAttribute('data-dir');
        if (d === 'up') move(0, -28);
        if (d === 'down') move(0, 28);
        if (d === 'left') move(-28, 0);
        if (d === 'right') move(28, 0);
      }));
      document.getElementById('resetBtn').addEventListener('click', () => {
        score = 0; scoreEl.textContent = '0'; player = { x: 80, y: 160, vx: 0, vy: 0 }; placeTarget(); draw();
      });
      draw();`;
    return { body, script };
  }

  if (type === 'threejs') {
    const body = `
    <main class="shell">
      <header class="bar">
        <div>
          <p class="eyebrow">3D Spatial Preview · ${escapeHtml(meta.reach)}</p>
          <h1>${escapeHtml(title)}</h1>
        </div>
        <div class="hud">
          <button id="presetOrbit" class="btn primary" type="button">Orbit</button>
          <button id="presetTop" class="btn" type="button">Top</button>
          <button id="toggleSpin" class="btn" type="button">Pause</button>
        </div>
      </header>
      <p class="lead">${escapeHtml(subtitle)}</p>
      <div class="stage-wrap">
        <canvas id="scene3d" width="640" height="320" aria-label="Interactive 3D wireframe scene"></canvas>
      </div>
      <div class="grid-3">
        ${safeTopics
          .slice(0, 3)
          .map(
            (t, i) =>
              `<div class="card"><div class="eyebrow">Node 0${i + 1}</div><strong>${escapeHtml(titleCase(t))}</strong><p class="muted">Projected mesh · ${escapeHtml(meta.hold)}</p></div>`,
          )
          .join('')}
      </div>
    </main>`;

    const script = `
      const canvas = document.getElementById('scene3d');
      const ctx = canvas.getContext('2d');
      const styles = getComputedStyle(document.documentElement);
      const teal = styles.getPropertyValue('--teal').trim() || '#0F5C50';
      const ink = styles.getPropertyValue('--ink').trim() || '#1F1B16';
      const paper = styles.getPropertyValue('--inset').trim() || '#EFE7DA';
      let rotY = 0.6, rotX = 0.45, spinning = true, dragging = false, lx = 0, ly = 0;
      const verts = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];
      const edges = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];
      function project([x,y,z]) {
        const cy = Math.cos(rotY), sy = Math.sin(rotY);
        const cx = Math.cos(rotX), sx = Math.sin(rotX);
        const x1 = x * cy - z * sy;
        const z1 = x * sy + z * cy;
        const y2 = y * cx - z1 * sx;
        const z2 = y * sx + z1 * cx + 3.6;
        const s = 230 / z2;
        return [canvas.width / 2 + x1 * s, canvas.height / 2 + y2 * s];
      }
      function frame() {
        if (spinning && !dragging) rotY += 0.012;
        ctx.fillStyle = paper;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = teal;
        ctx.lineWidth = 2;
        const pts = verts.map(project);
        edges.forEach(([a,b]) => {
          ctx.beginPath(); ctx.moveTo(pts[a][0], pts[a][1]); ctx.lineTo(pts[b][0], pts[b][1]); ctx.stroke();
        });
        ctx.strokeStyle = 'rgba(128,128,128,0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(canvas.width / 2, canvas.height / 2, 165, 58, -0.22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = ink;
        ctx.font = '12px ui-monospace, monospace';
        ctx.fillText('Drag to orbit · yaw ' + rotY.toFixed(2) + ' rad', 14, canvas.height - 14);
        requestAnimationFrame(frame);
      }
      canvas.addEventListener('pointerdown', (e) => { dragging = true; lx = e.clientX; ly = e.clientY; });
      window.addEventListener('pointerup', () => { dragging = false; });
      window.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        rotY += (e.clientX - lx) * 0.01;
        rotX += (e.clientY - ly) * 0.01;
        lx = e.clientX; ly = e.clientY;
      });
      document.getElementById('presetOrbit').addEventListener('click', () => { rotX = 0.45; rotY = 0.6; });
      document.getElementById('presetTop').addEventListener('click', () => { rotX = 1.35; rotY = 0.0; });
      document.getElementById('toggleSpin').addEventListener('click', (e) => {
        spinning = !spinning;
        e.currentTarget.textContent = spinning ? 'Pause' : 'Spin';
      });
      requestAnimationFrame(frame);`;
    return { body, script };
  }

  if (type === 'website') {
    const body = `
    <main class="shell">
      <nav class="bar">
        <strong>${escapeHtml(title)}</strong>
        <div class="hud">
          <span class="muted">${escapeHtml(meta.who)}</span>
          <button id="ctaBtn" class="btn primary" type="button">Request brief</button>
        </div>
      </nav>
      <section class="hero-card">
        <p class="eyebrow">Editorial Website · ${escapeHtml(meta.reach)}</p>
        <h1 class="display">${escapeHtml(title)}</h1>
        <p class="lead">${escapeHtml(subtitle)}</p>
        <div id="ctaFeedback" class="feedback" role="status" aria-live="polite"></div>
      </section>
      <section class="grid-3">
        ${(seedLabels.length > 0 ? seedLabels.slice(0, 3) : safeTopics.slice(0, 3))
          .map(
            (label, i) => `
          <article class="card">
            <p class="eyebrow">Section 0${i + 1}</p>
            <h3>${escapeHtml(label)}</h3>
            <p class="muted">Live editorial block synchronized with your Visualizer App canvas.</p>
          </article>`,
          )
          .join('')}
      </section>
    </main>`;
    const script = `
      const btn = document.getElementById('ctaBtn');
      const fb = document.getElementById('ctaFeedback');
      let count = 0;
      btn.addEventListener('click', () => {
        count += 1;
        fb.textContent = 'CTA verified locally (' + count + ') — storage mode: ' + ${safeInlineJson(meta.hold)};
      });`;
    return { body, script };
  }

  if (type === 'saas') {
    const initialRows = safeTopics.slice(0, 4).map((t, i) => ({
      name: `${titleCase(t)} workspace`,
      owner: i % 2 === 0 ? 'Ops Lead' : 'Team Admin',
      status: i === 0 ? 'Active' : i === 1 ? 'Review' : 'Ready',
    }));
    const body = `
    <main class="shell">
      <header class="bar">
        <div>
          <p class="eyebrow">Multi-Tenant SaaS · ${escapeHtml(meta.who)}</p>
          <h1>${escapeHtml(title)}</h1>
        </div>
        <div class="hud">
          <input id="filterInput" class="input" type="search" placeholder="Filter records..." aria-label="Filter records" />
          <button id="addRowBtn" class="btn primary" type="button">+ New record</button>
        </div>
      </header>
      <p class="lead">${escapeHtml(subtitle)}</p>
      <section class="card">
        <table class="table">
          <thead><tr><th>Workspace Record</th><th>Role</th><th>Status</th><th>Action</th></tr></thead>
          <tbody id="rowsBody"></tbody>
        </table>
      </section>
    </main>`;
    const script = `
      const rows = ${safeInlineJson(initialRows)};
      const tbody = document.getElementById('rowsBody');
      const filterInput = document.getElementById('filterInput');
      function render() {
        const q = (filterInput.value || '').toLowerCase();
        tbody.textContent = '';
        rows.filter(r => r.name.toLowerCase().includes(q) || r.status.toLowerCase().includes(q)).forEach((r, idx) => {
          const tr = document.createElement('tr');
          const td1 = document.createElement('td'); td1.textContent = r.name;
          const td2 = document.createElement('td'); td2.textContent = r.owner;
          const td3 = document.createElement('td'); td3.textContent = r.status;
          const td4 = document.createElement('td');
          const btn = document.createElement('button');
          btn.className = 'btn'; btn.type = 'button';
          btn.textContent = r.status === 'Active' ? 'Archive' : 'Activate';
          btn.addEventListener('click', () => { r.status = r.status === 'Active' ? 'Archived' : 'Active'; render(); });
          td4.appendChild(btn);
          tr.append(td1, td2, td3, td4);
          tbody.appendChild(tr);
        });
      }
      filterInput.addEventListener('input', render);
      document.getElementById('addRowBtn').addEventListener('click', () => {
        rows.unshift({ name: 'New ' + ${safeInlineJson(titleCase(safeTopics[0]))} + ' #' + (rows.length + 1), owner: 'Admin', status: 'Active' });
        render();
      });
      render();`;
    return { body, script };
  }

  if (type === 'mobile') {
    const cards = safeTopics.slice(0, 3).map((t, idx) => ({
      title: `${titleCase(t)} check-in`,
      meta: idx === 0 ? 'Ready offline' : 'Synced locally',
      done: idx === 0,
    }));
    const body = `
    <main class="mobile-frame">
      <header class="bar">
        <div>
          <p class="eyebrow">Mobile Flow · 390px</p>
          <h1>${escapeHtml(title)}</h1>
        </div>
      </header>
      <p class="lead">${escapeHtml(subtitle)}</p>
      <div id="mobileList" class="stack"></div>
      <nav class="tabbar" aria-label="Mobile tabs">
        <button class="btn primary" type="button" id="addMobileItem">+ Quick log</button>
        <span class="muted">${escapeHtml(meta.hold)}</span>
      </nav>
    </main>`;
    const script = `
      const items = ${safeInlineJson(cards)};
      const list = document.getElementById('mobileList');
      function render() {
        list.textContent = '';
        items.forEach((it) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'card touch-card' + (it.done ? ' done' : '');
          const strong = document.createElement('strong'); strong.textContent = it.title;
          const small = document.createElement('span'); small.className = 'muted'; small.textContent = it.done ? 'Completed · tap to toggle' : it.meta;
          btn.append(strong, small);
          btn.addEventListener('click', () => { it.done = !it.done; render(); });
          list.appendChild(btn);
        });
      }
      document.getElementById('addMobileItem').addEventListener('click', () => {
        items.unshift({ title: 'Entry #' + (items.length + 1) + ' · ' + ${safeInlineJson(titleCase(safeTopics[0]))}, meta: 'Saved on device', done: false });
        render();
      });
      render();`;
    return { body, script };
  }

  // Default: interactive webApp workspace
  const seedEntries = safeTopics.slice(0, 4).map((t, i) => ({
    title: `${titleCase(t)} item`,
    tag: i === 0 ? 'Primary' : 'Active',
    done: false,
  }));
  const body = `
  <main class="shell">
    <header class="bar">
      <div>
        <p class="eyebrow">Interactive Web App · ${escapeHtml(meta.who)}</p>
        <h1>${escapeHtml(title)}</h1>
      </div>
      <span class="badge">${escapeHtml(meta.hold)}</span>
    </header>
    <p class="lead">${escapeHtml(subtitle)}</p>
    <form id="entryForm" class="entry-form">
      <input id="entryInput" class="input" type="text" placeholder="Add a ${escapeHtml(safeTopics[0])} entry..." aria-label="New entry" />
      <button class="btn primary" type="submit">Add entry</button>
    </form>
    <div id="entryList" class="stack"></div>
    <footer class="grid-3">
      ${seedLabels
        .slice(0, 3)
        .map(
          (lbl) =>
            `<div class="card"><div class="eyebrow">Canvas Node</div><strong>${escapeHtml(lbl)}</strong></div>`,
        )
        .join('')}
    </footer>
  </main>`;
  const script = `
    const entries = ${safeInlineJson(seedEntries)};
    const list = document.getElementById('entryList');
    const form = document.getElementById('entryForm');
    const input = document.getElementById('entryInput');
    function render() {
      list.textContent = '';
      entries.forEach((item) => {
        const row = document.createElement('div');
        row.className = 'card row-between';
        const left = document.createElement('div');
        const st = document.createElement('strong');
        st.textContent = item.title;
        if (item.done) st.style.textDecoration = 'line-through';
        const tag = document.createElement('div');
        tag.className = 'muted';
        tag.textContent = item.done ? 'Done' : item.tag;
        left.append(st, tag);
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'btn';
        btn.textContent = item.done ? 'Reopen' : 'Complete';
        btn.addEventListener('click', () => { item.done = !item.done; render(); });
        row.append(left, btn);
        list.appendChild(row);
      });
    }
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = input.value.trim();
      if (!val) return;
      entries.unshift({ title: val, tag: 'Added live', done: false });
      input.value = '';
      render();
    });
    render();`;
  return { body, script };
}

/**
 * Deterministically synthesizes a live, runnable, zero-fetch HTML prototype
 * from the active Visualizer state (prompt, pickedType, answers, words, and App sheet).
 */
export function buildInteractivePreviewHtml(
  ctx: Pick<VisualizerContext, 'pickedType' | 'promptText' | 'answers' | 'words' | 'sheets'>,
  resolvedTheme: Theme = 'light',
): string {
  const type: AppType = ctx.pickedType ?? 'webApp';
  const palette = themes[resolvedTheme];
  const cardMeta = APP_TYPE_CARDS.find((c) => c.id === type) ?? APP_TYPE_CARDS[1];
  const signals = extractPromptSignals(ctx.promptText);
  const topics = signals.topics;

  const title =
    topics.length > 0
      ? `${topics.slice(0, 3).map(titleCase).join(' ')} ${cardMeta.label}`
      : `${cardMeta.label} Workspace`;

  const subtitle =
    ctx.promptText.trim() ||
    `${cardMeta.summary} Synthesized deterministically from your canvas and answers.`;

  const appSheet: Sheet | undefined =
    ctx.sheets.find((s) => s.kind === 'app') ?? ctx.sheets[0];
  const nodes = (appSheet?.items ?? [])
    .filter((i) => i.kind !== 'arrow' && i.id !== 'app-insight')
    .map((i) => ({ id: i.id, label: i.label, kind: i.kind }));

  const meta = {
    who: answerLabel(type, 'who', ctx),
    hold: answerLabel(type, 'hold', ctx),
    reach: answerLabel(type, 'reach', ctx),
  };

  const { body, script } = buildBodyByType(type, title, subtitle, topics, nodes, meta);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root {
      --paper: ${palette['--paper']};
      --card: ${palette['--card']};
      --inset: ${palette['--inset']};
      --tint: ${palette['--tint']};
      --ink: ${palette['--ink']};
      --muted: ${palette['--muted']};
      --teal: ${palette['--teal']};
      --on-teal: ${palette['--on-teal']};
      --line: ${palette['--warm-line']};
      --line-ui: ${palette['--line-ui']};
      --gem-topaz: ${palette['--gem-topaz']};
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px;
      background: var(--paper);
      color: var(--ink);
      font-family: Inter, system-ui, -apple-system, sans-serif;
      line-height: 1.5;
    }
    .shell { max-width: 820px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
    .mobile-frame { max-width: 380px; margin: 0 auto; background: var(--card); border: 1px solid var(--line-ui); border-radius: 24px; padding: 18px; display: flex; flex-direction: column; gap: 14px; }
    .bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
    .hud { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
    h1 { margin: 2px 0 0; font-size: 1.35rem; font-weight: 600; letter-spacing: -0.02em; }
    .display { font-size: 1.9rem; font-family: Georgia, serif; font-weight: 400; }
    h3 { margin: 4px 0; font-size: 0.95rem; }
    .eyebrow { margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); font-family: ui-monospace, monospace; }
    .lead { margin: 0; font-size: 0.9rem; color: var(--muted); }
    .muted { font-size: 0.8rem; color: var(--muted); }
    .card, .hero-card { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 14px 16px; }
    .hero-card { padding: 24px; border-color: var(--line-ui); }
    .grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
    .stack { display: flex; flex-direction: column; gap: 8px; }
    .row-between { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .touch-card { text-align: left; min-height: 54px; display: flex; flex-direction: column; gap: 2px; cursor: pointer; color: var(--ink); }
    .touch-card.done { background: var(--tint); border-color: var(--teal); }
    .entry-form { display: flex; gap: 8px; }
    .input { flex: 1; min-height: 40px; padding: 0 12px; border-radius: 12px; border: 1px solid var(--line-ui); background: var(--card); color: var(--ink); font-size: 0.875rem; }
    .btn { min-height: 36px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--line-ui); background: var(--card); color: var(--ink); font-size: 0.8rem; font-weight: 500; cursor: pointer; }
    .btn.primary { background: var(--teal); color: var(--on-teal); border-color: var(--teal); }
    .badge { padding: 4px 10px; border-radius: 999px; border: 1px solid var(--line-ui); background: var(--tint); font-size: 0.75rem; font-family: ui-monospace, monospace; }
    .stage-wrap { border-radius: 16px; overflow: hidden; border: 1px solid var(--line-ui); background: var(--inset); }
    canvas { display: block; width: 100%; height: auto; }
    .controls-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
    .pad { display: flex; gap: 6px; }
    .table { width: 100%; border-collapse: collapse; font-size: 0.85rem; }
    .table th, .table td { text-align: left; padding: 8px 6px; border-bottom: 1px solid var(--line); }
    .tabbar { display: flex; align-items: center; justify-content: space-between; padding-top: 8px; border-top: 1px solid var(--line); }
    .feedback { margin-top: 10px; font-size: 0.8rem; color: var(--teal); font-family: ui-monospace, monospace; }
  </style>
</head>
<body>
  ${body}
  <script>
    (function () {
      ${script}
    })();
  </script>
</body>
</html>
`;
}
