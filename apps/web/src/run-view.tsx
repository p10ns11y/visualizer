import type { AppType, SheetItem } from "@p10ns11y/sdk";
import { cn } from "@/lib/utils";
import { templateFor } from "./templates";

const PREVIEW = "grid h-full gap-3 overflow-auto rounded-lg border bg-background p-4 text-sm";
const BLOCK = "rounded-md bg-muted p-3";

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
      <pre data-name="run-code" className="h-full overflow-auto rounded-lg bg-muted p-4 font-mono text-xs leading-5">{type === "website" ? pageSource(labels) : toolSource(labels)}</pre>
    );
  }
  if (type === "website") return <WebsitePreview labels={labels} />;
  return <ToolPreview labels={labels} />;
}

function WebsitePreview({ labels }: { labels: string[] }) {
  const [header = "Header", hero = "Hero", ...sections] = labels;
  return (
    <article className={cn(PREVIEW, "grid-rows-[auto_minmax(6rem,1fr)_auto]")}>
      <header className={BLOCK}>{header}</header>
      <section className={cn(BLOCK, "grid place-items-center text-lg font-semibold")}>{hero}</section>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-3 [&>section]:rounded-md [&>section]:border [&>section]:p-3">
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
    <article className={cn(PREVIEW, "grid-cols-[10rem_1fr]")}>
      <aside className={BLOCK}>{nav}</aside>
      <div className="grid content-start gap-3 [&>section]:rounded-md [&>section]:border [&>section]:p-3">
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
