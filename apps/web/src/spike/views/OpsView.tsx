/**
 * Runtime & Guardrails (#146, #218, #174, #112, #224, #208, #217, #225).
 * Infra, CI, provenance, distribution and product-direction issues that have no home
 * in the seven product views. Everything here is mocked; nothing reaches CI or a runner.
 */
import { useState } from "react";
import { Badge, Button, LockedAction, Segmented, StatusDot } from "@/ui";
import { useSpike, type OpsSection } from "../state";

const SECTIONS: readonly { value: OpsSection; label: string }[] = [
  { value: "roadmap", label: "Roadmap" },
  { value: "security", label: "Security" },
  { value: "provenance", label: "Provenance" },
  { value: "install", label: "Install" },
  { value: "product", label: "Product" },
  { value: "enhancer", label: "Enhancer" },
];

const WAVES = [
  {
    id: "1",
    title: "Wave 1 · Security and board truth",
    items: [
      { t: "Sandbox the HTML artifact preview", issues: [216, 218] },
      { t: "Keep diagram specs across reload and project switch", issues: [243] },
      { t: "Handoff export carries text, attachments and the active file", issues: [222] },
      { t: "Start screen: ranked type pick, no silent default", issues: [79, 220] },
    ],
  },
  {
    id: "2",
    title: "Wave 2 · Chrome and guardrails",
    items: [
      { t: "Confirm and toast flows over one overlay host", issues: [219] },
      { t: "History and undo for agent edits", issues: [164] },
      { t: "Fail-closed error card when a boundary rejects", issues: [163] },
    ],
  },
  {
    id: "3",
    title: "Wave 3 · Agent loop and voice consent",
    items: [
      { t: "Workspace folder picker for the runner", issues: [223] },
      { t: "Agents draw surfaces onto the live board", issues: [110, 164] },
      { t: "Explicit voice consent before the microphone starts", issues: [193, 218] },
    ],
  },
  {
    id: "4",
    title: "Wave 4 · Distribution and product direction",
    items: [
      { t: "Install per platform, loopback by default", issues: [112] },
      { t: "Open-source core with a crafted paid tier", issues: [208, 217, 224] },
      { t: "Harness enhancer packages", issues: [225] },
    ],
  },
];

const SECURITY = [
  { id: "mic", title: "Microphone privacy", detail: "Mute and a closed dock must match live capture. If the dock is closed, capture is off.", issues: "#218 · #193 · #96" },
  { id: "sandbox", title: "Sandbox by default, the only mode", detail: "The product scopes itself to its own install folder. The boundary cannot be switched off.", issues: "#218 · #216" },
  { id: "outside", title: "Outside access is labeled", detail: "Any crossing is explicit, traceable, and marked outside or injected.", issues: "#218 · #216" },
  { id: "forensic", title: "Forensic trace if a hijack lands", detail: "If a hijack cannot be fully prevented, the trace still shows exactly how it happened.", issues: "#218 · #174" },
];

const PROVENANCE = [
  { field: "Machine", pub: "Opaque hash m:7c1a or class workstation", priv: "Enrolled alias, key record, revocation" },
  { field: "Agent and model", pub: "Role class: plan, build, review", priv: "Session, harness hash, model version" },
  { field: "Location", pub: "Omitted", priv: "Coarse region from runner egress" },
  { field: "Timezone", pub: "Rounded offset bucket or omitted", priv: "Exact zone and clock-skew check" },
  { field: "Input", pub: "Hash of the issue ref, no prompt text", priv: "Trust class and injection scan verdict" },
  { field: "Integrity", pub: "Signature + receipt_id", priv: "Hash-chained receipt" },
];

const THREATS = [
  { t: "Spoofed author or co-author line", pub: "sig-ok" },
  { t: "Stolen token or outside push", pub: "actor-ok" },
  { t: "Unknown machine or timezone jump", pub: "env-ok · review hold" },
  { t: "Clock spoof or replayed receipt", pub: "time-ok" },
  { t: "Swapped agent or wrong model for the role", pub: "agent-ok" },
  { t: "Prompt injection or illegitimate diff", pub: "taint-ok" },
  { t: "Tampered history or deleted log", pub: "chain-ok" },
];

const PLATFORMS = [
  { p: "macOS desktop", how: "Desktop shell bundling the runner, or install from the browser", gate: "Signing needs a yes" },
  { p: "Linux desktop", how: "Desktop shell, browser install, or start from source", gate: "Local package" },
  { p: "Windows desktop", how: "Desktop shell or browser install", gate: "Code signing needs a yes" },
  { p: "Tablet", how: "Add to home screen from the browser", gate: "Free" },
  { p: "Phone", how: "Add to home screen, compact role", gate: "Free" },
  { p: "Store listing", how: "Only if a store listing is wanted", gate: "Needs a yes" },
];

const MODES = [
  { id: "inside", label: "Inside bots", detail: "Native inside a bot or partner session, not a separate editor." },
  { id: "outside", label: "Outside", detail: "A light companion beside the tools already in use." },
  { id: "hub", label: "Standalone hub", detail: "One app that connects to every other available harness and tool." },
];

const PACKS = [
  { id: "design", name: "Design plate", detail: "Templates, colour plates and layout skills for screen work." },
  { id: "local", name: "Local models", detail: "Lightweight open-weight models that keep going when SI is unavailable." },
  { id: "review", name: "Review skills", detail: "Proven review skills bundled as one loadable package." },
];

export function OpsView() {
  const s = useSpike();
  const [wave, setWave] = useState("1");
  const [side, setSide] = useState<"public" | "private">("public");
  const [lan, setLan] = useState(false);
  const [mode, setMode] = useState("hub");
  const [siDown, setSiDown] = useState(false);
  const [packName, setPackName] = useState<"Laminate" | "Sheath">("Laminate");
  const [loaded, setLoaded] = useState<string | null>("design");
  const [mic, setMic] = useState<"closed" | "open" | "muted">("closed");

  const currentWave = WAVES.find((w) => w.id === wave) ?? WAVES[0]!;

  return (
    <div className="grid gap-4 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented label="Runtime and guardrails" value={s.opsSection} options={SECTIONS} onChange={s.setOpsSection} />
        <Badge variant="outline">mocked · spike</Badge>
      </div>

      {s.opsSection === "roadmap" ? (
        <section className="grid gap-3" aria-label="Triaged roadmap">
          <header className="grid gap-1">
            <h2 className="type-display text-xl">Triaged roadmap (#146)</h2>
            <p className="text-sm text-muted-foreground">Waves 1 to 4 after live review. Pick a wave to see which issues it sequences.</p>
          </header>
          <div className="flex flex-wrap gap-2">
            {WAVES.map((w) => (
              <Button key={w.id} size="sm" variant={wave === w.id ? "secondary" : "outline"} onClick={() => setWave(w.id)} aria-pressed={wave === w.id}>
                Wave {w.id}
              </Button>
            ))}
          </div>
          <ol className="grid gap-2">
            {currentWave.items.map((item) => (
              <li key={item.t} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card p-3 text-sm">
                <span className="min-w-0 flex-1">{item.t}</span>
                {item.issues.map((n) => (
                  <Badge key={n} variant="outline">
                    #{n}
                  </Badge>
                ))}
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted-foreground">{currentWave.title}. Product direction (#224) sits beside the waves; it is not itself a build step.</p>
        </section>
      ) : null}

      {s.opsSection === "security" ? (
        <section className="grid gap-3" aria-label="Security and privacy baseline">
          <header className="grid gap-1">
            <h2 className="type-display text-xl">Security and privacy baseline (#218)</h2>
            <p className="text-sm text-muted-foreground">Milestone Group 1. Children already in the shell: sandbox boundary #216.</p>
          </header>
          <div className="grid gap-2 md:grid-cols-2">
            {SECURITY.map((row) => (
              <article key={row.id} className="grid gap-1 rounded-xl border border-border bg-card p-3">
                <h3 className="text-sm font-medium">{row.title}</h3>
                <p className="text-xs text-muted-foreground">{row.detail}</p>
                <p className="text-[11px] text-muted-foreground">{row.issues}</p>
              </article>
            ))}
          </div>
          <div className="grid gap-2 rounded-xl border border-border bg-card p-3">
            <h3 className="type-eyebrow">Microphone matches the dock</h3>
            <div className="flex flex-wrap gap-2">
              {(["closed", "open", "muted"] as const).map((m) => (
                <Button key={m} size="sm" variant={mic === m ? "secondary" : "outline"} onClick={() => setMic(m)} aria-pressed={mic === m}>
                  {m === "closed" ? "Dock closed" : m === "open" ? "Listening" : "Muted"}
                </Button>
              ))}
            </div>
            <p className="flex items-center gap-2 text-sm">
              <StatusDot state={mic === "open" ? "busy" : "finished"} label={false} />
              {mic === "open" ? "Capture is live, and the dock says so." : "Capture is off. Mute and a closed dock agree."}
            </p>
          </div>
          <LockedAction label="Sandbox boundary" reason="Non-disableable. See Sandbox for labeled crossings." />
          <Button variant="outline" size="sm" className="justify-self-start" onClick={() => s.setView("sandbox")}>
            Open Sandbox (#216)
          </Button>
        </section>
      ) : null}

      {s.opsSection === "provenance" ? (
        <section className="grid gap-3" aria-label="Commit provenance">
          <header className="grid gap-1">
            <h2 className="type-display text-xl">Split provenance (#174)</h2>
            <p className="text-sm text-muted-foreground">
              Public git and public CI keep redacted signed receipts only. The private runner keeps the mapping and returns a verdict plus an opaque receipt id.
            </p>
          </header>
          <Segmented
            label="Provenance side"
            value={side}
            options={[
              { value: "public", label: "Public receipt" },
              { value: "private", label: "Private verdict" },
            ]}
            onChange={setSide}
          />
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/60 text-xs text-muted-foreground">
                <tr>
                  <th className="p-2 font-medium">Field</th>
                  <th className="p-2 font-medium">{side === "public" ? "Public surface" : "Private runner"}</th>
                </tr>
              </thead>
              <tbody>
                {PROVENANCE.map((row) => (
                  <tr key={row.field} className="border-t border-border">
                    <td className="p-2 font-medium">{row.field}</td>
                    <td className="p-2 text-muted-foreground">{side === "public" ? row.pub : row.priv}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="grid gap-1">
            {THREATS.map((t) => (
              <li key={t.t} className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                <StatusDot state="finished" label={false} />
                <span className="flex-1">{t.t}</span>
                <code className="font-mono text-xs text-muted-foreground">{side === "public" ? t.pub : "checked privately"}</code>
              </li>
            ))}
          </ul>
          <p className="rounded-lg border border-border bg-card p-3 text-sm">
            Public CI sees <strong>PASS</strong> and receipt <code className="font-mono">rcpt_9f2a</code>. No host, user, path, address or prompt text is shown.
            Location mismatches are review holds, not accusations, unless the key or actor is also invalid.
          </p>
        </section>
      ) : null}

      {s.opsSection === "install" ? (
        <section className="grid gap-3" aria-label="Distribution and installation">
          <header className="grid gap-1">
            <h2 className="type-display text-xl">Distribution and installation (#112)</h2>
            <p className="text-sm text-muted-foreground">Browser install first on every device. The runner stays on the desktop and listens on loopback only.</p>
          </header>
          <ul className="grid gap-2">
            {PLATFORMS.map((row) => (
              <li key={row.p} className="grid gap-0.5 rounded-xl border border-border bg-card p-3 sm:grid-cols-[10rem_1fr_auto] sm:items-center">
                <span className="text-sm font-medium">{row.p}</span>
                <span className="text-xs text-muted-foreground">{row.how}</span>
                <Badge variant="outline">{row.gate}</Badge>
              </li>
            ))}
          </ul>
          <div className="grid gap-2 rounded-xl border border-border bg-card p-3">
            <h3 className="type-eyebrow">Tablet and phone network access</h3>
            <p className="text-xs text-muted-foreground">Off by default. Turning it on is an outside crossing and needs a yes before it is built. A paired device uses a short code; unpaired devices are refused.</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant={lan ? "secondary" : "outline"} onClick={() => setLan(false)} aria-pressed={!lan}>
                Loopback only
              </Button>
              <Button
                size="sm"
                variant={lan ? "secondary" : "outline"}
                onClick={() => {
                  setLan(true);
                  s.notify("Network pairing stays a proposal. It needs a yes, and it is an outside crossing.");
                }}
                aria-pressed={lan}
              >
                Propose paired network
              </Button>
            </div>
            <p className="text-sm">{lan ? "Proposed: paired devices only, over TLS or a private network. Not enabled." : "Default: loopback only. Tablets and phones are clients, not agent hosts."}</p>
          </div>
        </section>
      ) : null}

      {s.opsSection === "product" ? (
        <section className="grid gap-3" aria-label="Product and commercialization">
          <header className="grid gap-1">
            <h2 className="type-display text-xl">Product direction (#224)</h2>
            <p className="text-sm text-muted-foreground">Milestone Group 7. Open-core model (#208, #217) and three-mode parity (#217).</p>
          </header>
          <div className="grid gap-2 md:grid-cols-2">
            <article className="grid gap-1 rounded-xl border border-border bg-card p-3">
              <h3 className="text-sm font-medium">Open-source core (#208)</h3>
              <p className="text-xs text-muted-foreground">The full workflow runs locally. No mid-flow paywall, no license key, no usage meter that stops the work.</p>
              <Badge variant="secondary" className="justify-self-start">Complete end to end</Badge>
            </article>
            <article className="grid gap-1 rounded-xl border border-border bg-card p-3">
              <h3 className="text-sm font-medium">Crafted paid tier (#208 · #217)</h3>
              <p className="text-xs text-muted-foreground">Same core, plus crafted presentation, cloud sync and optional conveniences. Never required to finish work.</p>
              <Badge variant="outline" className="justify-self-start">Optional</Badge>
            </article>
          </div>
          <div className="grid gap-2">
            <h3 className="type-eyebrow">Three modes (#217)</h3>
            <div className="flex flex-wrap gap-2">
              {MODES.map((m) => (
                <Button key={m.id} size="sm" variant={mode === m.id ? "secondary" : "outline"} onClick={() => setMode(m.id)} aria-pressed={mode === m.id}>
                  {m.label}
                </Button>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">{MODES.find((m) => m.id === mode)?.detail}</p>
          </div>
          <div className="grid gap-2 rounded-xl border border-border bg-card p-3">
            <h3 className="type-eyebrow">SI-first, SI-optional</h3>
            <Button size="sm" variant="outline" className="justify-self-start" onClick={() => setSiDown((v) => !v)} aria-pressed={siDown}>
              {siDown ? "SI is available" : "SI is unavailable"}
            </Button>
            <p className="text-sm">{siDown ? "Offline bridge: templates, colour plates, additional non-SI models and local models keep projects moving." : "SI is first-class. Work does not depend on it when capacity drops."}</p>
          </div>
          <p className="text-xs text-muted-foreground">A community discussion of this model is planned, not posted.</p>
        </section>
      ) : null}

      {s.opsSection === "enhancer" ? (
        <section className="grid gap-3" aria-label="Harness enhancer framework">
          <header className="grid gap-1">
            <h2 className="type-display text-xl">Harness enhancer (#225)</h2>
            <p className="text-sm text-muted-foreground">A thin layer between SI and the person. The name is undecided. Load one package instead of piling every skill into the harness.</p>
          </header>
          <div className="flex flex-wrap gap-2">
            {(["Laminate", "Sheath"] as const).map((n) => (
              <Button key={n} size="sm" variant={packName === n ? "secondary" : "outline"} onClick={() => setPackName(n)} aria-pressed={packName === n}>
                {n}
              </Button>
            ))}
            <Badge variant="outline">name undecided</Badge>
          </div>
          <ul className="grid gap-2 md:grid-cols-3">
            {PACKS.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => setLoaded(p.id)}
                  aria-pressed={loaded === p.id}
                  className={loaded === p.id ? "grid h-full w-full gap-1 rounded-xl border-2 border-primary/50 bg-accent/40 p-3 text-left" : "grid h-full w-full gap-1 rounded-xl border border-border bg-card p-3 text-left"}
                >
                  <span className="text-sm font-medium">{p.name}</span>
                  <span className="text-xs text-muted-foreground">{p.detail}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="text-sm">
            Loaded {packName} package: <strong>{PACKS.find((p) => p.id === loaded)?.name ?? "none"}</strong>. The same prompt gets the package's templates and skills, including when SI is unavailable (#217).
          </p>
        </section>
      ) : null}
    </div>
  );
}
