import { logLine, type FlowLogEntry } from "@visualizer/core";
import { GemMark } from "./gem-mark.js";

export function LogStrip({ entries }: { entries: readonly FlowLogEntry[] }) {
  return (
    <div className="log-wrap">
      <h2 id="event-log-heading" className="log-label">
        Event log
      </h2>
      <ol className="log" data-log="true" data-slot="log-strip" aria-labelledby="event-log-heading">
        {entries.map((entry) => {
          const line = logLine(entry);
          return (
            <li key={entry.id} data-event={entry.type} data-actor="you" aria-label={`YOU ${line}`}><span data-gem="garnet" aria-hidden="true"><GemMark size={8} /></span>{line}</li>
          );
        })}
      </ol>
    </div>
  );
}
