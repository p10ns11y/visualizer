import { logLine, type FlowActor, type FlowLogEntry } from "@visualizer/core";
import { useState } from "react";
import { GemMark } from "./gem-mark.js";

export function LogStrip({ entries }: { entries: readonly FlowLogEntry[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="log-wrap">
      <h2 id="event-log-heading" className="log-label">
        Event log
      </h2>
      <div className="log-row">
        <ol
          className="log"
          data-log="true"
          data-slot="log-strip"
          data-open={open ? "true" : "false"}
          aria-labelledby="event-log-heading"
        >
          {entries.map((entry) => {
            const line = logLine(entry);
            const actor: FlowActor = entry.actor ?? "human";
            const gem = actor === "agent" ? "aquamarine" : "garnet";
            const label = actor === "agent" ? "AGENT" : "YOU";
            return (
              <li key={entry.id} data-event={entry.type} data-actor={actor === "agent" ? "agent" : "you"}>
                <span data-gem={gem} aria-hidden="true">
                  <GemMark size={8} />
                </span>
                <span className="log-actor">{label}</span>
                <span className="log-text">{line}</span>
              </li>
            );
          })}
        </ol>
        <button
          type="button"
          className="log-earlier"
          hidden={entries.length < 2}
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
        >
          Earlier
        </button>
      </div>
    </div>
  );
}
