/**
 * The one centered bottom input (#193): type or talk, Send or Stop, never a second composer.
 * On the tablet surface the mic opens the hands-off call overlay (#96).
 */
import { useEffect, useState } from "react";
import { Button, CallOverlay, Textarea } from "@/ui";
import { useSpike } from "./state";

const HEARD = ["Make the pickup slots", "Make the pickup slots bigger", "Make the pickup slots bigger for thumbs, and keep the order button visible"];

export function VoiceDock() {
  const s = useSpike();
  const [heard, setHeard] = useState(0);
  const [muted, setMuted] = useState(false);
  const listening = s.voice === "listening";

  useEffect(() => {
    if (s.voice === "idle") return;
    setHeard(0);
    const t = window.setInterval(() => setHeard((n) => Math.min(HEARD.length - 1, n + 1)), 1100);
    return () => window.clearInterval(t);
  }, [s.voice]);

  const submit = () => {
    const text = s.draft.trim();
    if (!text) return;
    if (s.send(text)) s.setDraft("");
  };

  const mic = () => {
    if (s.surface === "tablet") {
      s.setVoice("call");
      return;
    }
    if (listening) {
      s.setDraft(HEARD[heard] ?? "");
      s.setVoice("idle");
    } else s.setVoice("listening");
  };

  return (
    <>
      <form
        aria-label="Prompt dock"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="absolute bottom-4 left-1/2 z-20 flex w-[min(40rem,calc(100%-2rem))] -translate-x-1/2 items-end gap-2 rounded-3xl border border-border bg-card p-2 shadow-[var(--shadow-soft)]"
      >
        <Button
          type="button"
          size="icon-lg"
          variant={listening ? "default" : "ghost"}
          className="rounded-full"
          onClick={mic}
          aria-pressed={listening}
          aria-label={listening ? "Stop listening and use the words" : s.surface === "tablet" ? "Start hands-off voice" : "Talk"}
        >
          {listening ? (
            <span className="inline-flex h-4 items-end gap-0.5" aria-hidden>
              {[0, 1, 2, 3].map((b) => (
                <span key={b} className="kn-bar w-0.5 rounded-full bg-current" style={{ animationDelay: `${b * 90}ms` }} />
              ))}
            </span>
          ) : (
            <span aria-hidden>🎙</span>
          )}
        </Button>
        <label htmlFor="dock-input" className="sr-only">
          Tell the agent what to do next
        </label>
        <Textarea
          id="dock-input"
          rows={1}
          value={listening ? (HEARD[heard] ?? "") : s.draft}
          readOnly={listening}
          onChange={(e) => s.setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder={s.connection === "connected" ? "Tell the agent the next step…" : "Connect a harness, then tell it the next step…"}
          className="max-h-32 min-h-10 flex-1 resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
        {s.working ? (
          <Button type="button" size="lg" variant="destructive" className="rounded-full" onClick={s.stop}>
            Stop
          </Button>
        ) : (
          <Button type="submit" size="lg" className="rounded-full" disabled={!s.draft.trim() || listening}>
            Send
          </Button>
        )}
      </form>
      <CallOverlay
        open={s.voice === "call"}
        muted={muted}
        who={s.connection === "connected" ? "Agent session" : "Visualizer"}
        transcript={HEARD[heard] ?? ""}
        onMute={() => setMuted((m) => !m)}
        onEnd={() => {
          s.setDraft(HEARD[heard] ?? "");
          s.setVoice("idle");
          s.notify("Voice ended. What you said is in the dock, ready to send.");
        }}
      />
    </>
  );
}
