import type { AppType, SheetItem } from "@p10ns11y/sdk";
import { templateFor } from "@/features/board/catalog";

const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function frameLabels(type: AppType, items: SheetItem[]): string[] {
  const drawn = items
    .filter((i) => i.sheet === "app" && i.kind === "text" && i.text && !i.text.startsWith("Tweak"))
    .map((i) => i.text ?? "");
  return drawn.length ? drawn : templateFor("app", type, items).flatMap((f) => (f.label ? [f.label] : []));
}

export function RunView({
  type,
  labels,
  face,
}: {
  type: "website" | "webApp";
  labels: string[];
  face: "code" | "preview";
}) {
  if (face === "code") {
    const code =
      type === "website"
        ? (() => {
            const [h = "Header", hero = "Hero", ...rest] = labels;
            return `<main>\n  <header>${esc(h)}</header>\n  <section class="hero">${esc(hero)}</section>\n${rest.map((l) => `  <section>${esc(l)}</section>`).join("\n")}\n</main>\n`;
          })()
        : (() => {
            const [nav = "Navigation", ...rest] = labels;
            return `<div class="tool">\n  <nav>${esc(nav)}</nav>\n  <main>\n${rest.map((l) => `    <section>${esc(l)}</section>`).join("\n")}\n  </main>\n</div>\n`;
          })();
    return (
      <pre data-name="run-code" className="h-full overflow-auto rounded-lg bg-muted p-4 font-mono text-xs leading-5">
        {code}
      </pre>
    );
  }
  const seen = new Map<string, number>();
  const keyOf = (l: string) => {
    const n = seen.get(l) ?? 0;
    seen.set(l, n + 1);
    return `${l}-${n}`;
  };
  if (type === "website") {
    const [header = "Header", hero = "Hero", ...sections] = labels;
    return (
      <article className="run-page-grid grid h-full gap-3 overflow-auto rounded-lg border bg-background p-4 text-sm">
        <header className="rounded-md bg-muted p-3">{header}</header>
        <section className="grid place-items-center rounded-md bg-muted p-3 text-lg font-semibold">{hero}</section>
        <div className="run-cards-grid grid gap-3">
          {sections.map((l) => (
            <section key={keyOf(l)} className="rounded-md border p-3">
              {l}
            </section>
          ))}
        </div>
      </article>
    );
  }
  const [nav = "Navigation", ...main] = labels;
  return (
    <article className="run-tool-grid grid h-full gap-3 overflow-auto rounded-lg border bg-background p-4 text-sm">
      <aside className="rounded-md bg-muted p-3">{nav}</aside>
      <div className="grid content-start gap-3">
        {main.map((l) => (
          <section key={keyOf(l)} className="rounded-md border p-3">
            {l}
          </section>
        ))}
      </div>
    </article>
  );
}
