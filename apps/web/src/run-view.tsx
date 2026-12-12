import type { AppType, SheetItem } from "@p10ns11y/sdk";
import { templateFor } from "./templates";

export function frameLabels(type: AppType, items: SheetItem[]): string[] {
  const drawn = items
    .filter((item) => item.sheet === "app" && item.kind === "text" && item.text && !item.text.startsWith("Tweak"))
    .map((item) => item.text ?? "");
  if (drawn.length > 0) return drawn;
  return templateFor("app", type, items).flatMap((frame) => (frame.label ? [frame.label] : []));
}

export function RunView({ type, labels, face }: { type: "website" | "webApp"; labels: string[]; face: "code" | "preview" }) {
  if (face === "code") {
    return (
      <pre className="run-code">{type === "website" ? pageSource(labels) : toolSource(labels)}</pre>
    );
  }
  if (type === "website") return <WebsitePreview labels={labels} />;
  return <ToolPreview labels={labels} />;
}

function WebsitePreview({ labels }: { labels: string[] }) {
  const [header = "Header", hero = "Hero", ...sections] = labels;
  return (
    <article className="run-preview page">
      <header>{header}</header>
      <section className="run-hero">{hero}</section>
      <div className="run-sections">
        {sections.map((label, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: labels can repeat and the list never reorders.
          <section key={`${label}-${index}`}>{label}</section>
        ))}
      </div>
    </article>
  );
}

function ToolPreview({ labels }: { labels: string[] }) {
  const [nav = "Navigation", ...main] = labels;
  return (
    <article className="run-preview tool">
      <aside>{nav}</aside>
      <div className="run-main">
        {main.map((label, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: labels can repeat and the list never reorders.
          <section key={`${label}-${index}`}>{label}</section>
        ))}
      </div>
    </article>
  );
}

function pageSource(labels: string[]): string {
  const [header = "Header", hero = "Hero", ...sections] = labels;
  const blocks = sections.map((label) => `  <section>${escapeHtml(label)}</section>`).join("\n");
  return `<main>\n  <header>${escapeHtml(header)}</header>\n  <section class="hero">${escapeHtml(hero)}</section>\n${blocks}\n</main>\n`;
}

function toolSource(labels: string[]): string {
  const [nav = "Navigation", ...main] = labels;
  const blocks = main.map((label) => `    <section>${escapeHtml(label)}</section>`).join("\n");
  return `<div class="tool">\n  <nav>${escapeHtml(nav)}</nav>\n  <main>\n${blocks}\n  </main>\n</div>\n`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
