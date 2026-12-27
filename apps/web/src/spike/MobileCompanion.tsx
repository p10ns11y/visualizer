/**
 * Mobile = calm single latest-session companion (#96): what happened, the one thing that needs you,
 * and a voice-first dock to continue. No canvas, no drawers.
 */
import { AgentPlan, ApprovalPrompt, Button, LiveActivity, SaveState } from "@/ui";
import { PLAN } from "./fixtures";
import { useSpike } from "./state";
import { VoiceDock } from "./VoiceDock";

export function MobileCompanion() {
  const s = useSpike();
  const waiting = s.crossings.find((c) => c.state === "waiting");
  return (
    <main className="relative mx-auto flex h-full min-h-0 w-full max-w-md flex-col" aria-label="Latest session">
      <div className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto p-4 pb-28">
        <p className="type-eyebrow">Latest session</p>
        <h1 className="type-display text-2xl">Bakery order web app</h1>
        <LiveActivity state={s.connection === "connected" ? "busy" : "idle"}>
          {s.connection === "connected" ? "Builder is drafting the cake data model" : "Paused. Pick up where you left off."}
        </LiveActivity>
        <SaveState value={s.save} at={s.savedAt} />
        {waiting ? (
          <ApprovalPrompt
            title={`Allow “${waiting.label}”?`}
            detail={`Outside crossing to ${waiting.target}`}
            approveLabel="Allow once"
            onApprove={() => s.decideCrossing(waiting.id, "allowed", "You · once (mobile)")}
            onDeny={() => s.decideCrossing(waiting.id, "denied", "You (mobile)")}
          />
        ) : (
          <p className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">Nothing needs you right now.</p>
        )}
        <AgentPlan steps={PLAN} title="Where it is" />
        <Button variant="outline" onClick={() => s.setSurface("desktop")}>
          Continue on desktop
        </Button>
      </div>
      <VoiceDock />
    </main>
  );
}
