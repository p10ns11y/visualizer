/**
 * Agent activity layer (#227): while a harness works, a light background surface
 * (empty, a small 2D game, or a landscape) with milestone chips on top.
 * No heavy charts. Mocked signals only.
 */
import { useState } from "react";
import { Badge, Button, Segmented, StatusDot } from "@/ui";
import { useSpike } from "./state";

type SurfaceKind = "empty" | "game" | "landscape";

const MILESTONES = [
  { t: "Spec agreed", area: "SI" },
  { t: "Menu mock drawn", area: "UI" },
  { t: "Slot rules checked", area: "engineering" },
];

export function ActivityLayer() {
  const s = useSpike();
  const [kind, setKind] = useState<SurfaceKind>("game");
  const [score, setScore] = useState(0);
  const [pos, setPos] = useState(40);
  const busy = s.working || s.connection === "connected";

  return (
    <div className="grid gap-3">
      <p className="text-xs text-muted-foreground">
        While the harness works, open work is a simple background signal. Milestones sit on top of whatever is running (#227).
      </p>
      <Segmented
        label="Background surface"
        value={kind}
        options={[
          { value: "empty", label: "Empty" },
          { value: "game", label: "2D game" },
          { value: "landscape", label: "Landscape" },
        ]}
        onChange={setKind}
      />
      <div className="relative min-h-52 overflow-hidden rounded-xl border border-border bg-muted/40" aria-label="Activity background">
        {kind === "empty" ? <p className="grid min-h-52 place-items-center text-sm text-muted-foreground">Plain empty screen. Signals stay quiet.</p> : null}
        {kind === "landscape" ? (
          <div className="relative min-h-52 bg-gradient-to-b from-accent to-muted" aria-hidden>
            <span className="absolute bottom-8 left-6 h-16 w-24 rounded-t-full bg-primary/30" />
            <span className="absolute right-8 bottom-6 h-24 w-32 rounded-t-full bg-primary/20" />
            <span className="absolute top-6 right-10 size-8 rounded-full bg-primary/40" />
          </div>
        ) : null}
        {kind === "game" ? (
          <div className="grid min-h-52 content-center gap-3 p-4">
            <p className="text-sm">Catch the crumb. Score {score}</p>
            <div className="relative h-16 rounded-lg border border-border bg-background">
              <button
                type="button"
                className="absolute top-3 size-10 rounded-full bg-primary text-xs text-primary-foreground"
                style={{ left: `${pos}%` }}
                onClick={() => {
                  setScore((n) => n + 1);
                  setPos((p) => (p + 23) % 80);
                }}
                aria-label="Catch the crumb"
              >
                ●
              </button>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setPos((p) => Math.max(0, p - 12))}>
                Left
              </Button>
              <Button size="sm" variant="outline" onClick={() => setPos((p) => Math.min(80, p + 12))}>
                Right
              </Button>
            </div>
          </div>
        ) : null}
        <ul className="absolute top-2 right-2 grid gap-1" aria-label="Harness milestones">
          {MILESTONES.map((m) => (
            <li key={m.t} className="flex items-center gap-1 rounded-md border border-border bg-card/95 px-2 py-1 text-[11px] shadow-sm">
              <StatusDot state={busy ? "busy" : "idle"} label={false} />
              {m.t}
              <Badge variant="outline">{m.area}</Badge>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-xs text-muted-foreground">
        {busy ? "Harness activity is showing as a light signal." : "Idle ambient signal. Nothing is running."} Voice can point at the same milestones. A gamepad is optional later.
      </p>
      <Button size="sm" variant="outline" className="justify-self-start" onClick={() => s.notify("Custom game slot: upload stays local to this spike.")}>
        Use my own game
      </Button>
    </div>
  );
}
