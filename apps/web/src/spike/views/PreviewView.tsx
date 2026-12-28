/**
 * Preview (#198, #258, #96): the running app inside a CSS device frame with a live badge and an
 * interaction counter, so it never reads as a static picture. The dev script only runs on an explicit
 * click. The layout prover checks 320–1280 px and can send findings to the canvas as notes.
 */
import { useEffect, useRef, useState } from "react";
import {
  Badge,
  Button,
  DeviceFrame,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  JsonInspector,
  LiveActivity,
  Segmented,
  StatusDot,
  type Device,
  type StatusDotState,
} from "@/ui";
import { MOCK_HTML } from "../fixtures";
import { useSpike } from "../state";

type Proof = { width: number; role: string; state: StatusDotState; note: string };

const PROOFS: readonly Proof[] = [
  { width: 320, role: "phone-narrow", state: "failed", note: "section.slots overflows by 12 px" },
  { width: 390, role: "phone", state: "finished", note: "all boxes contained" },
  { width: 768, role: "tablet", state: "finished", note: "all boxes contained" },
  { width: 1280, role: "desktop", state: "finished", note: "CTA visible above the fold" },
];

export function PreviewView() {
  const s = useSpike();
  const [device, setDevice] = useState<Device>("phone");
  const [boot, setBoot] = useState<"off" | "starting" | "on">(s.previewRunning ? "on" : "off");
  const [hits, setHits] = useState(0);
  const [key, setKey] = useState(0);
  const [prover, setProver] = useState<"idle" | "running" | "done">("idle");
  const [sent, setSent] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const f = frame.current;
    if (!f || boot !== "on") return;
    const attach = () => {
      try {
        f.contentDocument?.addEventListener("click", () => setHits((n) => n + 1));
      } catch {
        /* cross-origin in a real runner; counter stays at 0 */
      }
    };
    f.addEventListener("load", attach);
    return () => f.removeEventListener("load", attach);
  }, [boot, key]);

  const run = () => {
    setBoot("starting");
    s.later(1200, () => {
      setBoot("on");
      s.setPreviewRunning(true);
    });
  };

  const prove = () => {
    setProver("running");
    setSent(false);
    s.later(1400, () => setProver("done"));
  };

  return (
    <div className="grid gap-4 p-4 xl:grid-cols-[1fr_20rem]">
      <section className="grid gap-3" aria-label="Running app">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented
            label="Device"
            value={device}
            onChange={setDevice}
            options={[
              { value: "phone", label: "Phone" },
              { value: "tablet", label: "Tablet" },
              { value: "laptop", label: "Laptop" },
            ]}
          />
          <LiveActivity state={boot === "on" ? "finished" : boot === "starting" ? "busy" : "idle"}>
            {boot === "on" ? `pnpm dev · sandbox · ${hits} interactions` : boot === "starting" ? "Starting pnpm dev in the sandbox…" : "Not running"}
          </LiveActivity>
          {boot === "on" ? (
            <span className="ml-auto flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setKey((k) => k + 1)}>
                Reload
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setBoot("off");
                  s.setPreviewRunning(false);
                }}
              >
                Stop
              </Button>
            </span>
          ) : null}
        </div>
        <div className="grid h-[34rem] place-items-center rounded-xl border border-border bg-muted/40 p-4">
          {boot === "on" ? (
            <DeviceFrame device={device} url="http://localhost:5173/" live>
              <iframe ref={frame} key={key} title="Bakery app preview" srcDoc={MOCK_HTML} sandbox="allow-scripts allow-same-origin" className="size-full border-0" />
            </DeviceFrame>
          ) : (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>Preview is not running</EmptyTitle>
                <EmptyDescription>Opening a folder never starts a process. Run the dev script when you are ready.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button onClick={run} disabled={boot === "starting"}>
                  {boot === "starting" ? "Starting…" : "Run dev script"}
                </Button>
              </EmptyContent>
            </Empty>
          )}
        </div>
      </section>

      <aside className="grid content-start gap-3" aria-label="Layout prover">
        <section className="grid gap-2 rounded-xl border border-border bg-card p-3">
          <header className="flex items-center gap-2">
            <h3 className="text-sm font-medium">Layout prover</h3>
            <Badge variant="outline" className="ml-auto">
              CI gate
            </Badge>
          </header>
          <p className="text-xs text-muted-foreground">RoleContract locks from the geometry kernel at four widths. The same run gates CI.</p>
          <Button size="sm" onClick={prove} disabled={prover === "running"}>
            {prover === "running" ? "Proving…" : prover === "done" ? "Prove again" : "Run layout prover"}
          </Button>
          {prover === "done" ? (
            <>
              <ul className="grid gap-1 text-xs">
                {PROOFS.map((p) => (
                  <li key={p.width} className="grid grid-cols-[auto_3rem_1fr] items-center gap-2">
                    <StatusDot state={p.state} label={p.state === "failed" ? "Fails" : "Passes"} pulse={false} />
                    <span className="type-mono-num">{p.width}px</span>
                    <span className="text-muted-foreground">{p.note}</span>
                  </li>
                ))}
              </ul>
              <JsonInspector label="Prover output" value={{ run: "local", commit: "HEAD", locks: PROOFS.map((p) => ({ width: p.width, role: p.role, ok: p.state !== "failed" })) }} />
              <Button
                size="sm"
                variant="outline"
                disabled={sent}
                onClick={() => {
                  s.setComments((c) => [
                    ...c,
                    { id: `c${Date.now()}`, x: 44, y: 64, anchor: "section.slots", author: "Layout prover", role: "Engineering", body: "Overflows by 12 px at 320 px.", version: "mock v2" },
                  ]);
                  setSent(true);
                  s.notify("Sent to Visualizer: 1 note pinned on section.slots.");
                }}
              >
                {sent ? "Sent to Visualizer" : "Send to Visualizer"}
              </Button>
            </>
          ) : null}
        </section>
        <section className="grid gap-1 rounded-xl border border-border bg-card p-3 text-xs text-muted-foreground">
          <h3 className="text-sm font-medium text-foreground">Surfaces</h3>
          <p>Desktop: deep work with canvas and agent. Tablet: pen and voice first. Mobile: a calm companion for the latest session.</p>
          <Button size="sm" variant="ghost" onClick={() => s.setSurface("tablet")}>
            Try the tablet surface
          </Button>
        </section>
      </aside>
    </div>
  );
}
