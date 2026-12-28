/**
 * Start (#79, #119, #220): one question first; options only when asked for (progressive disclosure).
 * After Start the prompt stays pinned and editable, and the SI proposes exactly one next step.
 */
import { useState } from "react";
import {
  AutofillField,
  Badge,
  Button,
  ClarifyChoice,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  GhostPromptInput,
  MagnetChips,
  OnboardingChecklist,
  StatusDot,
  ThinkingState,
} from "@/ui";
import { EXAMPLES, GHOST_SUGGESTIONS } from "../fixtures";
import { GlossaryHint } from "../GlossaryHint";
import { useSpike } from "../state";

const ALTERNATIVES = [
  { id: "mock", label: "Draw the menu screen as an HTML mock", hint: "See it before any code" },
  { id: "model", label: "Agree the cake data model", hint: "Sizes, messages, slots" },
  { id: "import", label: "Start from my existing folder", hint: "Open folder and import" },
];

export function StartView() {
  const s = useSpike();
  const [more, setMore] = useState({ name: "", audience: "", platform: "" });
  const [checks, setChecks] = useState([
    { id: "prompt", label: "Say what you want to make", done: false },
    { id: "harness", label: "Connect a harness", done: false },
    { id: "mock", label: "See the first mock", done: false },
    { id: "comment", label: "Pin one comment", done: false },
    { id: "preview", label: "Run the preview", done: false },
  ]);
  const [thinking, setThinking] = useState(false);
  const [alt, setAlt] = useState<string | null>(null);
  const [askOther, setAskOther] = useState(false);
  const [info, setInfo] = useState<null | "security" | "sync" | "install">(null);

  const start = () => {
    s.setStarted(true);
    setThinking(true);
    setChecks((c) => c.map((x) => (x.id === "prompt" ? { ...x, done: true } : x)));
    s.later(1300, () => setThinking(false));
    s.touch();
  };

  const derived: Record<string, boolean> = {
    ...checks.reduce<Record<string, boolean>>((m, c) => ({ ...m, [c.id]: c.done }), {}),
    harness: s.connection === "connected",
    preview: s.previewRunning,
  };

  if (!s.started) {
    return (
      <div className="mx-auto grid w-full max-w-2xl gap-6 px-4 pt-[10vh]">
        <div className="grid gap-2 text-center">
          <p className="type-eyebrow">New project</p>
          <h2 className="type-display text-4xl">What do you want to make?</h2>
          <p className="text-sm text-muted-foreground">Say it in your own words. Nothing runs until you press Start.</p>
        </div>
        <GhostPromptInput
          label="What do you want to make?"
          value={s.prompt}
          onChange={s.setPrompt}
          suggestions={GHOST_SUGGESTIONS}
          onSubmit={start}
          placeholder="A bakery order web app…"
        />
        <MagnetChips chips={EXAMPLES} onPick={(c) => s.setPrompt(c)} />
        <details className="group rounded-xl border border-border bg-card/60 px-4 py-3">
          <summary className="cursor-pointer list-none text-sm text-muted-foreground group-open:text-foreground">
            <span aria-hidden className="mr-1 inline-block transition-transform group-open:rotate-90">
              ›
            </span>
            More options <span className="text-xs">(optional, the SI can fill these)</span>
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <AutofillField label="App name" value={more.name} suggestion="Crumb & Co." onChange={(v) => setMore((m) => ({ ...m, name: v }))} />
            <AutofillField label="Who uses it" value={more.audience} suggestion="Customers on phones" onChange={(v) => setMore((m) => ({ ...m, audience: v }))} />
            <AutofillField label="Runs on" value={more.platform} suggestion="Web, phone first" onChange={(v) => setMore((m) => ({ ...m, platform: v }))} />
          </div>
        </details>
        <div className="grid gap-2 sm:grid-cols-2">
          <Empty className="rounded-xl border border-dashed border-border p-4">
            <EmptyHeader>
              <EmptyTitle className="text-sm">No past projects yet</EmptyTitle>
              <EmptyDescription className="text-xs">Your projects show up here, grouped by state.</EmptyDescription>
            </EmptyHeader>
          </Empty>
          <div className="grid content-center gap-2 rounded-xl border border-border p-4 text-sm">
            <p className="font-medium">Already have code?</p>
            <Button variant="outline" onClick={() => s.setView("handoff")}>
              Open a folder
            </Button>
          </div>
        </div>

        <p className="text-center text-sm text-muted-foreground">
          Visualizer reads screen files from a <GlossaryHint term="folder" /> on disk. This browser is only a window onto that folder. Nothing is installed globally, and there are no hidden paths.
        </p>
        <p className="text-center text-xs text-muted-foreground">
          Words on this screen, such as <GlossaryHint term="harness" />, <GlossaryHint term="board" /> and <GlossaryHint term="template" />, show a plain-English hint on focus or tap. Escape closes it.
        </p>
        <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <StatusDot state="finished" label={false} pulse={false} /> Build parity: <code className="font-mono">pnpm start</code> and{" "}
          <code className="font-mono">pnpm dev</code> serve the same screens
        </p>

        <div className="flex items-center justify-end gap-1 pt-2">
          {(
            [
              ["security", "Security"],
              ["sync", "Syncing"],
              ["install", "Install"],
            ] as const
          ).map(([id, label]) => (
            <Button key={id} variant="ghost" size="icon-sm" aria-label={label + " info"} aria-expanded={info === id} onClick={() => setInfo(info === id ? null : id)}>
              i
            </Button>
          ))}
          <Button variant="outline" size="sm" onClick={() => s.notify("Settings stays at the bottom-right of the start page.")}>
            Settings
          </Button>
        </div>
        {info ? (
          <div role="dialog" aria-label={info + " note"} className="rounded-xl border border-border bg-card p-3 text-sm shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <p>
                {info === "security"
                  ? "Screen files stay in the folder you chose. The browser window does not copy them anywhere else."
                  : info === "sync"
                    ? "Syncing is optional. The folder on disk is the source, and the window follows it."
                    : "There is no global install. Open the folder, and this window shows the screens inside it."}
              </p>
              <Button variant="ghost" size="sm" onClick={() => setInfo(null)}>
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mx-auto grid w-full max-w-4xl gap-4 px-4 py-6 lg:grid-cols-[1fr_16rem]">
      <div className="grid content-start gap-4">
        <section aria-label="Your prompt" className="grid gap-2 rounded-xl border border-border bg-card p-4">
          <header className="flex items-center gap-2">
            <span className="type-eyebrow">Your prompt</span>
            <Badge variant="secondary">kept</Badge>
          </header>
          <label htmlFor="pinned-prompt" className="sr-only">
            Your prompt
          </label>
          <textarea
            id="pinned-prompt"
            value={s.prompt}
            onChange={(e) => {
              s.setPrompt(e.target.value);
              s.touch();
            }}
            rows={2}
            className="type-display w-full resize-none bg-transparent text-xl leading-snug outline-none"
          />
          {more.name || more.audience || more.platform ? (
            <p className="text-xs text-muted-foreground">{[more.name, more.audience, more.platform].filter(Boolean).join(" · ")}</p>
          ) : null}
        </section>

        <ThinkingState busy={thinking} seconds={1} steps={["Read your prompt", "Checked there is no folder yet", "Picked the smallest useful next step"]} />

        {!thinking ? (
          <section aria-label="One next step" className="grid gap-3 rounded-xl border-2 border-primary/40 bg-accent/40 p-4">
            <span className="type-eyebrow">One next step</span>
            <h3 className="type-display text-2xl">Write the order journey as a short text spec</h3>
            <p className="text-sm text-muted-foreground">
              A plain-language spec is cheap to change. Once you agree it, the SI draws a static HTML mock on the canvas. Images are only used for real visual
              assets, like cake photos.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="lg"
                onClick={() => {
                  setChecks((c) => c.map((x) => (x.id === "mock" ? { ...x, done: true } : x)));
                  s.setView("canvas");
                }}
              >
                Do it
              </Button>
              <Button size="lg" variant="outline" onClick={() => setAskOther((v) => !v)} aria-expanded={askOther}>
                Something else
              </Button>
            </div>
            {askOther ? (
              <ClarifyChoice
                question="What should happen first instead?"
                options={ALTERNATIVES}
                picked={alt}
                onPick={(id) => {
                  setAlt(id);
                  if (id === "import") s.setView("handoff");
                  if (id === "mock") s.setView("canvas");
                  if (id === "model") s.setView("flow");
                }}
              />
            ) : null}
          </section>
        ) : null}
      </div>
      <aside className="grid content-start gap-3">
        <OnboardingChecklist
          title="Getting going"
          items={checks.map((c) => ({ ...c, done: derived[c.id] ?? c.done }))}
          onToggle={(id) => {
            if (id === "harness") s.setAgentOpen(true);
            else if (id === "preview") s.setView("preview");
            else if (id === "comment") s.setView("canvas");
            setChecks((c) => c.map((x) => (x.id === id ? { ...x, done: !x.done } : x)));
          }}
        />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            s.setStarted(false);
            s.setPrompt("");
          }}
        >
          Start over
        </Button>
      </aside>
    </div>
  );
}
