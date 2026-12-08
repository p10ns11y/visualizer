import { BoilerplateSchema, boilerplateTokenGroups, type Boilerplate, type BoilerplatePart } from "../edit/boilerplate.js";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeCss(value: string): string {
  if (/[<>{}@;]/.test(value)) throw new Error("token value cannot be written into a style block");
  return value;
}

function indent(lines: readonly string[], depth: number): string[] {
  const pad = "  ".repeat(depth);
  return lines.map((line) => `${pad}${line}`);
}

function tokenLines(data: Boilerplate): string[] {
  const lines: string[] = [];
  for (const name of boilerplateTokenGroups) {
    for (const token of data.tokens[name]) lines.push(`        ${token.name}: ${escapeCss(token.value)};`);
  }
  return lines;
}

const layoutCss = [
  "    *, *::before, *::after { box-sizing: border-box; }",
  "    body {",
  "      margin: 0;",
  "      min-height: 100vh;",
  "      display: grid;",
  "      grid-template-rows: auto auto 1fr;",
  "      background: var(--paper);",
  "      color: var(--ink);",
  "      font-family: var(--font-ui);",
  "      font-size: var(--size-ui);",
  "      font-weight: var(--weight-regular);",
  "    }",
  "    header { padding: var(--space-4) var(--space-6); background: var(--card); border-bottom: 1px solid var(--warm-line); }",
  "    h1 { margin: 0; font-family: var(--font-display); font-size: var(--size-display); font-weight: var(--weight-semibold); }",
  "    nav { padding: var(--space-2) var(--space-6); background: var(--card); border-bottom: 1px solid var(--warm-line); }",
  "    main { display: grid; align-content: start; gap: var(--space-4); padding: var(--space-6); }",
  "    section { padding: var(--space-5); background: var(--card); border: 1px solid var(--warm-line); border-radius: var(--r-card); }",
  "    h2 { margin: 0 0 var(--space-2); font-size: var(--size-ui); font-weight: var(--weight-semibold); }",
  "    .empty { margin: 0; color: var(--muted); }",
  "    .field { display: grid; gap: var(--space-1); max-width: 24rem; }",
  "    label { font-weight: var(--weight-semibold); }",
  "    input {",
  "      padding: var(--space-2) var(--space-3);",
  "      font: inherit;",
  "      color: var(--ink);",
  "      background: var(--inset);",
  "      border: 1px solid var(--line-ui);",
  "      border-radius: var(--r-card);",
  "    }",
  "    button {",
  "      justify-self: start;",
  "      padding: var(--space-2) var(--space-5);",
  "      font: inherit;",
  "      font-weight: var(--weight-semibold);",
  "      color: var(--on-teal);",
  "      background: var(--teal);",
  "      border: 0;",
  "      border-radius: var(--r-chip);",
  "    }",
  "    button:hover { background: var(--teal-hover); }",
  "    input:focus-visible, button:focus-visible { outline: 2px solid var(--teal); outline-offset: 2px; }",
];

function renderPart(part: Exclude<BoilerplatePart, { kind: "main" }>): string[] {
  switch (part.kind) {
    case "header":
      return [`<header id="${part.id}">`, `  <h1>${escapeHtml(part.label)}</h1>`, "</header>"];
    case "nav":
      return [
        `<nav id="${part.id}" aria-label="${escapeHtml(part.label)}">`,
        `  <span class="empty">${escapeHtml(part.label)}</span>`,
        "</nav>",
      ];
    case "list":
      return [
        `<section id="${part.id}" aria-labelledby="${part.id}-label">`,
        `  <h2 id="${part.id}-label">${escapeHtml(part.label)}</h2>`,
        `  <p class="empty">${escapeHtml(part.empty)}</p>`,
        "</section>",
      ];
    case "input":
      return [
        '<div class="field">',
        `  <label for="${part.id}">${escapeHtml(part.label)}</label>`,
        `  <input id="${part.id}" name="${part.id}" type="text" />`,
        "</div>",
      ];
    case "action":
      return [`<button id="${part.id}" type="button">${escapeHtml(part.label)}</button>`];
    default: {
      const unreachable: never = part;
      return unreachable;
    }
  }
}

export function skeletonHtml(data: Boilerplate): string {
  const checked = BoilerplateSchema.parse(data);
  const top: string[] = [];
  const content: string[] = [];
  let mainId = "";
  let mainLabel = "";
  for (const part of checked.parts) {
    if (part.kind === "main") {
      mainId = part.id;
      mainLabel = part.label;
      continue;
    }
    const inMain = part.kind === "list" || part.kind === "input" || part.kind === "action";
    (inMain ? content : top).push(...renderPart(part));
  }
  const lines = [
    "<!doctype html>",
    '<html lang="en">',
    "  <head>",
    '    <meta charset="utf-8" />',
    '    <meta name="viewport" content="width=device-width, initial-scale=1" />',
    "    <title>Boilerplate</title>",
    "    <style>",
    "      :root {",
    ...tokenLines(checked),
    "      }",
    ...layoutCss,
    "    </style>",
    "  </head>",
    "  <body>",
    ...indent(top, 2),
    `    <main id="${mainId}" aria-label="${escapeHtml(mainLabel)}">`,
    ...indent(content, 3),
    "    </main>",
    "  </body>",
    "</html>",
    "",
  ];
  return lines.join("\n");
}
