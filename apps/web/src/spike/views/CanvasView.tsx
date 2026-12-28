/**
 * Canvas (#120, #123, #226, #257, #119, #219).
 * Mock strategy: Spec (text, default) → HTML mock (static, in a frame) → Assets (images only for visual assets).
 * Commenting mode (press C) pins notes to named elements; notes persist locally and carry across mock versions.
 * Review Eyes filters notes through one role's lens. The extension bridge drops notes in from the browser.
 */
import { useEffect, useRef, useState } from "react";
import {
  AgentCursor,
  Badge,
  Button,
  CommentPin,
  CommentThread,
  NativeSelect,
  Segmented,
  StatusDot,
  SwitchField,
  type CommentNote,
} from "@/ui";
import { MOCK_ANCHORS, MOCK_HTML, REVIEW_ROLES, SPEC, type ReviewRole } from "../fixtures";
import { useSpike } from "../state";

type Mode = "spec" | "mock" | "assets";

const LENS: Record<ReviewRole, readonly string[]> = {
  Product: ["Does the first screen answer 'what can I order?'", "Is there one obvious next action?"],
  Design: ["Spacing on an 8 px grid", "One accent colour per screen"],
  Accessibility: ["44 px touch targets", "Visible focus ring", "Text contrast 4.5:1"],
  Engineering: ["Every control maps to a data path", "No layout shift on load"],
};

const CURSOR_PATH = [
  { x: 20, y: 12 },
  { x: 55, y: 28 },
  { x: 50, y: 48 },
  { x: 40, y: 66 },
  { x: 78, y: 92 },
];

export function CanvasView() {
  const s = useSpike();
  const [mode, setMode] = useState<Mode>("spec");
  const [commenting, setCommenting] = useState(false);
  const [version, setVersion] = useState("mock v2");
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ x: number; y: number; anchor: string } | null>(null);
  const [body, setBody] = useState("");
  const [drawing, setDrawing] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [bridge, setBridge] = useState<"off" | "connected">("connected");
  const [library, setLibrary] = useState(false);
  const layer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key.toLowerCase() === "c" && !e.metaKey && !e.ctrlKey) setCommenting((v) => !v);
      if (e.key === "Escape") {
        setOpen(null);
        setDraft(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!drawing) return;
    const t = window.setInterval(() => setCursor((n) => (n + 1) % CURSOR_PATH.length), 900);
    const stop = window.setTimeout(() => setDrawing(false), 5000);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(stop);
    };
  }, [drawing]);

  const visible = s.comments.filter((c) => s.reviewRole === "All" || c.role === s.reviewRole);
  const openNote = s.comments.find((c) => c.id === open) ?? null;

  const place = (clientX: number, clientY: number) => {
    const r = layer.current?.getBoundingClientRect();
    if (!r) return;
    const x = ((clientX - r.left) / r.width) * 100;
    const y = ((clientY - r.top) / r.height) * 100;
    const near = MOCK_ANCHORS.reduce((a, b) => (Math.hypot(b.x - x, b.y - y) < Math.hypot(a.x - x, a.y - y) ? b : a));
    setOpen(null);
    setDraft({ x, y, anchor: near.label });
  };

  const addNote = (note: Omit<CommentNote, "id">) => {
    s.setComments((c) => [...c, { ...note, id: `c${Date.now()}` }]);
    s.touch();
  };

  const cur = CURSOR_PATH[cursor]!;

  return (
    <div className="grid gap-3 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label="Mock kind"
          value={mode}
          onChange={setMode}
          options={[
            { value: "spec", label: "Text spec" },
            { value: "mock", label: "HTML mock" },
            { value: "assets", label: "Assets" },
          ]}
        />
        {mode === "mock" ? (
          <>
            <SwitchField label="Comment mode (C)" checked={commenting} onCheckedChange={setCommenting} />
            <NativeSelect label="Version" value={version} options={["mock v1", "mock v2"]} onChange={setVersion} />
          </>
        ) : null}
        <NativeSelect label="Review eyes" value={s.reviewRole} options={["All", ...REVIEW_ROLES]} onChange={(v) => s.setReviewRole(v as ReviewRole | "All")} />
        <Button variant={library ? "secondary" : "outline"} size="sm" aria-pressed={library} onClick={() => setLibrary((v) => !v)}>
          Component library
        </Button>
        <Button variant="outline" size="sm" className="ml-auto" onClick={() => {
          setMode("mock");
          setDrawing(true);
        }} disabled={drawing}>
          {drawing ? "SI is drawing…" : "Let the SI draw over the mock"}
        </Button>
      </div>


      {library ? (
        <section className="grid gap-2 rounded-xl border border-border bg-card p-3" aria-label="Reusable HTML component library">
          <header className="flex items-center gap-2">
            <h3 className="text-sm font-medium">Reusable HTML parts (#121)</h3>
            <span className="text-xs text-muted-foreground">One semantic part for the mock and the product. Tokens only, light and dark.</span>
          </header>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["Input dock", "Start prompt and the centered bottom input", "form"],
              ["Pills", "Example chips and status pills", "button"],
              ["Type cards", "Choice cards on the start flow", "article"],
              ["Sheet tabs", "Canvas Spec / HTML mock / Assets", "tablist"],
              ["Status lines", "Save state and connection", "status"],
              ["Buttons", "Primary next step and secondary actions", "button"],
            ].map(([name, where, tag]) => (
              <li key={name} className="grid gap-1 rounded-lg border border-border p-2">
                <span className="text-sm font-medium">{name}</span>
                <span className="text-xs text-muted-foreground">{where}</span>
                <code className="font-mono text-[11px]">{"<" + tag + ">"} · 44 px touch · visible focus</code>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">Reduced motion: parts do not animate transform or layout. Contrast 4.5:1 for text and 3:1 for control edges.</p>
        </section>
      ) : null}

      <div className="grid gap-3 xl:grid-cols-[1fr_17rem]">
        {mode === "spec" ? (
          <article className="spike-grid-paper rounded-xl border border-border bg-card p-6">
            <div className="mx-auto max-w-prose rounded-lg bg-card p-4 shadow-sm">
              <p className="type-eyebrow pb-2">spec.md · version 3 · default mock kind</p>
              <pre className="font-sans text-sm leading-6 whitespace-pre-wrap">{SPEC}</pre>
            </div>
          </article>
        ) : null}

        {mode === "mock" ? (
          <div className="spike-grid-paper grid place-items-center rounded-xl border border-border p-4">
            <div className="relative aspect-[9/16] w-full max-w-[22rem] overflow-hidden rounded-2xl border border-border bg-card shadow-[var(--shadow-soft)]">
              <iframe title={`Menu screen, ${version}`} srcDoc={MOCK_HTML} sandbox="allow-scripts" className="absolute inset-0 size-full border-0" />
              <div
                ref={layer}
                role="application"
                aria-label={commenting ? "Comment layer: click or press Enter to pin a note" : "Comment pins"}
                tabIndex={commenting ? 0 : -1}
                onClick={(e) => commenting && place(e.clientX, e.clientY)}
                onKeyDown={(e) => {
                  if (commenting && e.key === "Enter" && layer.current) {
                    const r = layer.current.getBoundingClientRect();
                    place(r.left + r.width / 2, r.top + r.height / 2);
                  }
                }}
                className={commenting ? "absolute inset-0 cursor-crosshair bg-primary/5 outline-none ring-inset focus-visible:ring-3 focus-visible:ring-ring" : "pointer-events-none absolute inset-0"}
              >
                <span className="pointer-events-auto">
                  {visible.map((c, i) => (
                    <CommentPin key={c.id} n={i + 1} note={c} active={open === c.id} onOpen={() => setOpen(c.id)} />
                  ))}
                </span>
                {draft ? (
                  <span className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary ring-4 ring-primary/30" style={{ left: `${draft.x}%`, top: `${draft.y}%` }} />
                ) : null}
              </div>
              {drawing ? <AgentCursor x={cur.x} y={cur.y} name="Builder · Grok" /> : null}
              {drawing ? <AgentCursor x={100 - cur.x} y={cur.y} name="Reviewer · Claude" tone="amethyst" /> : null}
            </div>
          </div>
        ) : null}

        {mode === "assets" ? (
          <section aria-label="Visual assets" className="grid content-start gap-3 rounded-xl border border-border bg-card p-4">
            <p className="text-sm text-muted-foreground">Images are only for real visual assets. Screens stay as text specs and HTML mocks so they stay cheap to change.</p>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                ["Lemon drizzle", "from-gem-citrine-light to-gem-citrine"],
                ["Chocolate fudge", "from-gem-garnet-light to-gem-garnet"],
                ["Raspberry sponge", "from-gem-rosequartz-light to-gem-rosequartz"],
              ].map(([n, g]) => (
                <li key={n} className="grid gap-1">
                  <span className={`aspect-square rounded-lg bg-gradient-to-br ${g}`} role="img" aria-label={`${n} photo placeholder`} />
                  <span className="text-xs">{n}.webp</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <aside className="grid content-start gap-3" aria-label="Comments">
          {draft ? (
            <form
              className="grid gap-2 rounded-xl border border-primary/50 bg-card p-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!body.trim()) return;
                addNote({ x: draft.x, y: draft.y, anchor: draft.anchor, author: "You", role: s.reviewRole === "All" ? "Product" : s.reviewRole, body: body.trim(), version });
                setDraft(null);
                setBody("");
              }}
            >
              <label htmlFor="new-note" className="text-xs text-muted-foreground">
                New note on <code className="font-mono">{draft.anchor}</code>
              </label>
              <textarea
                id="new-note"
                autoFocus
                rows={3}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="rounded-md border border-input bg-background p-2 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              />
              <div className="flex gap-2">
                <Button size="sm" type="submit" disabled={!body.trim()}>
                  Pin note
                </Button>
                <Button size="sm" variant="ghost" type="button" onClick={() => setDraft(null)}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : null}
          {openNote ? (
            <CommentThread
              note={openNote}
              onClose={() => setOpen(null)}
              onResolve={() => {
                s.setComments((c) => c.map((x) => (x.id === openNote.id ? { ...x, resolved: !x.resolved } : x)));
                s.touch();
              }}
              onReply={(text) => {
                s.setComments((c) => c.map((x) => (x.id === openNote.id ? { ...x, replies: [...(x.replies ?? []), { id: `r${Date.now()}`, author: "You", body: text }] } : x)));
                s.touch();
              }}
            />
          ) : null}

          <section className="grid gap-2 rounded-xl border border-border bg-card p-3">
            <header className="flex items-center justify-between">
              <h3 className="type-eyebrow">Notes · {s.reviewRole}</h3>
              <span className="type-mono-num text-xs text-muted-foreground">{visible.length}</span>
            </header>
            {visible.length === 0 ? <p className="text-xs text-muted-foreground">No notes through this lens yet.</p> : null}
            <ol className="grid gap-1">
              {visible.map((c, i) => (
                <li key={c.id}>
                  <Button
                    variant={open === c.id ? "secondary" : "ghost"}
                    className="h-auto w-full justify-start py-1.5 text-left whitespace-normal"
                    onClick={() => {
                      setMode("mock");
                      setOpen(c.id);
                    }}
                  >
                    <span className="type-mono-num w-4">{i + 1}</span>
                    <span className="grid min-w-0">
                      <span className={c.resolved ? "truncate text-muted-foreground line-through" : "truncate"}>{c.body}</span>
                      <span className="text-[11px] font-normal text-muted-foreground">
                        {c.role} · {c.anchor} · {c.version}
                        {c.version !== version && mode === "mock" ? " → carried to " + version : ""}
                      </span>
                    </span>
                  </Button>
                </li>
              ))}
            </ol>
            <p className="text-[11px] text-muted-foreground">Kept in this browser across reloads, anchored to element names so they survive new versions.</p>
          </section>

          {s.reviewRole !== "All" ? (
            <section className="grid gap-1 rounded-xl border border-border bg-card p-3 text-sm" aria-label={`${s.reviewRole} lens`}>
              <h3 className="type-eyebrow">{s.reviewRole} eyes checklist</h3>
              <ul className="grid gap-1 text-xs">
                {LENS[s.reviewRole].map((l) => (
                  <li key={l}>• {l}</li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="grid gap-2 rounded-xl border border-border bg-card p-3" aria-label="Developer Mode extension bridge">
            <header className="flex items-center gap-2">
              <StatusDot state={bridge === "connected" ? "finished" : "idle"} label={false} />
              <h3 className="text-sm font-medium">Browser extension bridge</h3>
              <Badge variant="outline" className="ml-auto">
                Developer Mode
              </Badge>
            </header>
            <p className="text-xs text-muted-foreground">Notes made on the running app in Chrome arrive here with their element selector.</p>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={bridge !== "connected"}
                onClick={() => {
                  addNote({ x: 44, y: 64, anchor: "section.slots", author: "Extension", role: "Design", body: "Slots wrap to two rows at 360 px; keep one row and scroll.", version });
                  s.notify("Note received from the browser extension.");
                  setMode("mock");
                }}
              >
                Receive a note
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setBridge((b) => (b === "connected" ? "off" : "connected"))}>
                {bridge === "connected" ? "Disconnect" : "Connect"}
              </Button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
