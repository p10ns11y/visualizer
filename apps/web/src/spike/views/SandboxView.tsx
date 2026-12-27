/**
 * Sandbox (#216): the boundary is always on. The toggle is visibly locked with its reason, every
 * outside crossing carries a label, a decision and who made it, and revoking all access needs a hold.
 */
import { Badge, Button, HoldButton, JsonInspector, LockedAction, PermissionRequest, StatusDot } from "@/ui";
import { useSpike } from "../state";

export function SandboxView() {
  const s = useSpike();
  const waiting = s.crossings.filter((c) => c.state === "waiting");
  return (
    <div className="grid gap-4 p-4 xl:grid-cols-[1fr_20rem]">
      <div className="grid content-start gap-4">
        <section className="flex flex-wrap items-center gap-3 rounded-xl border-2 border-gem-emerald/50 bg-gem-emerald-light/50 p-4" aria-label="Boundary">
          <StatusDot state="finished" label="Sandbox on" pulse={false} className="size-3" />
          <div className="grid flex-1 gap-0.5">
            <h2 className="font-medium">The sandbox is on</h2>
            <p className="text-sm text-muted-foreground">Agents read and write only inside ./sandbox/bakery. Everything else is an outside crossing.</p>
          </div>
          <LockedAction label="Turn off sandbox" reason="The boundary cannot be turned off. Allow single crossings instead; each one is labelled and traced." />
        </section>

        {waiting.map((x) => (
          <PermissionRequest
            key={x.id}
            tool={x.kind === "network" ? "fetch" : x.kind === "file" ? "fs.read" : "spawn"}
            target={x.target}
            reason={`Labelled crossing “${x.label}”, requested by Builder · Grok 4.7.`}
            onAllow={(scope) => s.decideCrossing(x.id, "allowed", `You · ${scope}`)}
            onDeny={() => s.decideCrossing(x.id, "denied", "You")}
          />
        ))}

        <section className="grid gap-2 rounded-xl border border-border bg-card p-3" aria-label="Crossings">
          <h3 className="text-sm font-medium">Outside crossings</h3>
          <ul className="grid gap-1">
            {s.crossings.map((x) => (
              <li key={x.id} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted/60">
                <StatusDot state={x.state === "allowed" ? "finished" : x.state === "denied" ? "failed" : "blocked"} label={x.state} />
                <span className="grid min-w-0">
                  <span className="truncate text-sm">
                    <strong className="type-strong">{x.label}</strong> <span className="text-muted-foreground">→ {x.target}</span>
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    {x.kind} · {x.state} · {x.by}
                  </span>
                </span>
                <span className="flex gap-1">
                  <Badge variant="outline">{x.kind}</Badge>
                  <Button size="xs" variant="ghost" onClick={() => s.setView("trace")}>
                    Trace
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <aside className="grid content-start gap-3">
        <section className="grid gap-2 rounded-xl border border-border bg-card p-3">
          <h3 className="text-sm font-medium">Revoke all outside access</h3>
          <p className="text-xs text-muted-foreground">Ends every allowed crossing for this session. Running agents keep working inside the sandbox.</p>
          <HoldButton
            doneLabel="All access revoked"
            onComplete={() => {
              s.setCrossings((xs) => xs.map((x) => (x.state === "allowed" ? { ...x, state: "denied", by: "You · revoked" } : x)));
              s.notify("All outside crossings revoked. Logged to the trace.");
            }}
          >
            Hold to revoke all
          </HoldButton>
        </section>
        <JsonInspector
          label="Boundary policy"
          value={{
            root: "./sandbox/bakery",
            disableable: false,
            default: "deny",
            crossings: s.crossings.map((x) => ({ label: x.label, target: x.target, state: x.state })),
          }}
        />
      </aside>
    </div>
  );
}
