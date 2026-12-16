import type { RoutePlan } from "@p10ns11y/sdk";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return char;
    }
  });
}

export function pageTitle(prompt: string): string {
  const line = prompt.trim().split("\n")[0]?.replace(/\s+/g, " ") ?? "";
  return line || "This run";
}

export function pageHtml(title: string, plan: RoutePlan, signed: boolean): string {
  const items = plan.decisions.map((doc) => `<li>${escapeHtml(doc.path)}</li>`).join("");
  const foot = signed ? "A person signed this run." : "This run is still unsigned.";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><link rel="stylesheet" href="/fonts/faces.css"><style>
    :root {
      --font-display: "Newsreader Variable", "Iowan Old Style", Palatino, "Palatino Linotype", Georgia, serif;
      --font-ui: "Inter Variable", "Segoe UI", sans-serif;
      --font-mono: "JetBrains Mono Variable", ui-monospace, monospace;
      --paper: #f3ede4;
      --ink: #1f1b16;
      --muted: #5e574c;
      --line: #e3d9c9;
      --sign: #e2eee7;
    }
    html, body { margin: 0; background: var(--paper); color: var(--ink); }
    body {
      min-height: 100%;
      display: flex;
      flex-direction: column;
      font-family: var(--font-ui);
      font-size: 0.9375rem;
      line-height: 1.3;
      font-weight: 400;
    }
    header { padding: 1.5rem 1.75rem 0.75rem; }
    header p {
      margin: 0 0 0.5rem;
      font-family: var(--font-mono);
      font-size: 0.75rem;
      font-weight: 500;
      letter-spacing: 0.04em;
      line-height: 1.4;
      text-transform: uppercase;
      color: var(--muted);
    }
    h1 {
      margin: 0;
      font-family: var(--font-display);
      font-weight: 500;
      font-size: 1.5rem;
      line-height: 1.05;
    }
    main {
      display: grid;
      grid-template-columns: 11rem minmax(0, 1fr);
      gap: 1.5rem;
      padding: 0.5rem 1.75rem 1.25rem;
    }
    aside p { margin: 0 0 0.5rem; font-size: 0.875rem; line-height: 1.3; }
    article h2 {
      margin: 0 0 0.75rem;
      font-family: var(--font-display);
      font-weight: 500;
      font-size: 1.25rem;
      line-height: 1.15;
    }
    ul { margin: 0; padding-left: 1.25rem; }
    li {
      margin: 0.35rem 0;
      font-family: var(--font-mono);
      font-size: 0.75rem;
      line-height: 1.4;
    }
    footer { margin-top: auto; padding: 1rem 1.75rem 1.5rem; background: var(--sign); border-top: 1px solid var(--line); }
    footer p { margin: 0; font-size: 0.875rem; line-height: 1.3; }
  </style></head><body><header><p>Visualizer</p><h1>${escapeHtml(title)}</h1></header><main><aside><p>Planning</p><p>Skill selection</p><p>Coding</p><p>Verification</p><p>Done</p></aside><article><h2>Decisions that changed</h2><ul>${items}</ul></article></main><footer><p>${foot}</p></footer></body></html>`;
}
