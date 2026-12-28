/**
 * Handoff & import (#222, #223).
 * Import: drop or choose a folder, inspect it read-only, pick the preview script; opening never starts a process.
 * Handoff: build the pack, export it, or stage it for the agent (shows as Handoff attached before Connect).
 */
import { useState } from "react";
import { AgentHandoff, Badge, Button, CodeBlock, FileDrop, FileResult, Segmented, StatusDot, Stepper } from "@/ui";
import { HANDOFF_FILES, IMPORT_STEPS } from "../fixtures";
import { useSpike } from "../state";

type Tab = "import" | "handoff";

const FOUND = [
  { label: "package.json", ok: true, note: "name: crumb-app, type: module" },
  { label: "Framework", ok: true, note: "Vite + React" },
  { label: "Lockfile", ok: true, note: "pnpm-lock.yaml" },
  { label: ".env", ok: false, note: "skipped: secrets are never read" },
];

export function HandoffView() {
  const s = useSpike();
  const [tab, setTab] = useState<Tab>("import");
  const [step, setStep] = useState(0);
  const [files, setFiles] = useState<string[]>([]);
  const [script, setScript] = useState<"dev" | "start">("dev");
  const [pack, setPack] = useState<"idle" | "building" | "ready">("idle");
  const [progress, setProgress] = useState(0);

  const pick = (names: string[]) => {
    setFiles(names.length ? names.slice(0, 6) : ["crumb-app/package.json", "crumb-app/src/main.tsx", "crumb-app/index.html"]);
    setStep(1);
    s.touch();
  };

  const build = () => {
    setPack("building");
    setProgress(0);
    [20, 45, 70, 90, 100].forEach((p, i) => s.later(250 * (i + 1), () => setProgress(p)));
    s.later(1400, () => setPack("ready"));
  };

  return (
    <div className="grid gap-4 p-4">
      <Segmented
        label="Handoff or import"
        value={tab}
        onChange={setTab}
        options={[
          { value: "import", label: "Open folder" },
          { value: "handoff", label: "Handoff & export" },
        ]}
      />

      {tab === "import" ? (
        <div className="grid max-w-3xl gap-4">
          <Stepper steps={IMPORT_STEPS} current={step} onStep={(i) => i <= Math.max(step, files.length ? 3 : 0) && setStep(i)} />
          {step === 0 ? (
            <FileDrop directory label="Drop a project folder here" hint="Read-only inspection inside the sandbox. Nothing runs." onFiles={pick} />
          ) : null}
          {step === 0 ? (
            <Button variant="link" className="justify-self-start" onClick={() => pick([])}>
              Use the sample folder instead
            </Button>
          ) : null}
          {step === 1 ? (
            <section className="grid gap-2 rounded-xl border border-border bg-card p-4">
              <h3 className="text-sm font-medium">What we found</h3>
              <ul className="grid gap-1 text-sm">
                {FOUND.map((f) => (
                  <li key={f.label} className="flex items-center gap-2">
                    <StatusDot state={f.ok ? "finished" : "idle"} label={f.ok ? "found" : "skipped"} pulse={false} />
                    <span className="font-medium">{f.label}</span>
                    <span className="text-xs text-muted-foreground">{f.note}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">Files: {files.join(", ")}</p>
              <Button className="justify-self-start" onClick={() => setStep(2)}>
                Next
              </Button>
            </section>
          ) : null}
          {step === 2 ? (
            <section className="grid gap-3 rounded-xl border border-border bg-card p-4">
              <h3 className="text-sm font-medium">Which script shows the preview?</h3>
              <Segmented
                label="Preview script"
                value={script}
                onChange={setScript}
                options={[
                  { value: "dev", label: "pnpm dev" },
                  { value: "start", label: "pnpm start" },
                ]}
              />
              <p className="text-xs text-muted-foreground">It only runs when you press Run in Preview.</p>
              <Button className="justify-self-start" onClick={() => setStep(3)}>
                Next
              </Button>
            </section>
          ) : null}
          {step === 3 ? (
            <section className="grid gap-3 rounded-xl border border-gem-emerald/50 bg-gem-emerald-light/40 p-4">
              <h3 className="text-sm font-medium">Ready</h3>
              <p className="text-sm">The folder is open read-only. Preview will use <code className="font-mono">pnpm {script}</code>.</p>
              <div className="flex gap-2">
                <Button onClick={() => s.setView("preview")}>Go to Preview</Button>
                <Button variant="outline" onClick={() => s.setView("canvas")}>
                  Go to Canvas
                </Button>
              </div>
            </section>
          ) : null}
        </div>
      ) : null}

      {tab === "handoff" ? (
        <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
          <section className="grid content-start gap-3 rounded-xl border border-border bg-card p-4" aria-label="Handoff pack">
            <header className="flex items-center gap-2">
              <h3 className="text-sm font-medium">Handoff pack</h3>
              <Badge variant="outline">SHA-256 checked</Badge>
              <Button size="sm" className="ml-auto" onClick={build} disabled={pack === "building"}>
                {pack === "idle" ? "Build pack" : pack === "building" ? "Building…" : "Rebuild"}
              </Button>
            </header>
            {pack === "idle" ? <p className="text-sm text-muted-foreground">Build the pack to export it or send it to an agent.</p> : null}
            {pack !== "idle" ? (
              <ul className="grid gap-2">
                {HANDOFF_FILES.map((f, i) => (
                  <li key={f.name}>
                    <FileResult
                      name={f.name}
                      meta={f.meta}
                      progress={pack === "ready" ? 100 : Math.max(0, Math.min(100, progress * 1.4 - i * 15))}
                      action={
                        pack === "ready" ? (
                          <Button size="xs" variant="ghost" onClick={() => s.notify(`${f.name} copied to the clipboard.`)}>
                            Copy
                          </Button>
                        ) : null
                      }
                    />
                  </li>
                ))}
              </ul>
            ) : null}
            {pack === "ready" ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => s.notify("handoff.zip saved to Downloads (mocked).")}>
                  Download .zip
                </Button>
                <Button
                  onClick={() => {
                    s.setHandoff(s.connection === "connected" ? "sent" : "staged");
                    if (s.connection === "connected") s.later(900, () => s.setHandoff("accepted"));
                    s.setAgentOpen(true);
                    s.notify(s.connection === "connected" ? "Handoff sent to the session." : "Handoff attached. It goes to the agent once you connect.");
                  }}
                >
                  Start in agent
                </Button>
              </div>
            ) : null}
          </section>
          <aside className="grid content-start gap-3">
            {s.handoff !== "none" ? (
              <AgentHandoff from="Visualizer" to="Agent session" carries={["handoff.md", "spec.md", "trace.json"]} state={s.handoff === "staged" ? "staged" : s.handoff} />
            ) : null}
            <CodeBlock label="Or hand it off by hand" code={"grok build --acp \\\n  --handoff ./handoff/handoff.md \\\n  --cwd ./sandbox/bakery"} />
          </aside>
        </div>
      ) : null}
    </div>
  );
}
