import type { FlowActor } from "@visualizer/core";
import { useLayoutEffect, useRef, useState } from "react";
import { GemMark } from "./gem-mark.js";

export type ActivityLine = {
  id: string;
  actor: FlowActor;
  text: string;
  event: string;
};

export function rememberActivity(
  lines: readonly ActivityLine[],
  line: ActivityLine,
  limit: number,
): ActivityLine[] {
  const next = [...lines, line];
  return next.length > limit ? next.slice(next.length - limit) : next;
}

export function shownActivity(lines: readonly ActivityLine[], count: number): ActivityLine[] {
  return lines.length > count ? lines.slice(lines.length - count) : [...lines];
}

function alignNewest(list: HTMLElement) {
  const last = list.lastElementChild;
  if (!(last instanceof HTMLElement)) return;
  const edge = list.getBoundingClientRect();
  const box = last.getBoundingClientRect();
  const style = getComputedStyle(list);
  const limit =
    edge.right - Number.parseFloat(style.borderRightWidth) - Number.parseFloat(style.paddingRight);
  const past = box.right - limit;
  if (past > 0.5) list.scrollLeft += past;
}

export function LogStrip({ entries }: { entries: readonly ActivityLine[] }) {
  const [open, setOpen] = useState(false);
  const listRef = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    const list = listRef.current;
    if (list === null) return;
    alignNewest(list);
  }, [entries, open]);
  useLayoutEffect(() => {
    const list = listRef.current;
    if (list === null || typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(() => {
      alignNewest(list);
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="log-wrap">
      <h2 id="event-log-heading" className="log-label">
        Event log
      </h2>
      <div className="log-row">
        <ol
          ref={listRef}
          className="log"
          data-log="true"
          data-slot="log-strip"
          data-open={open ? "true" : "false"}
          aria-labelledby="event-log-heading"
        >
          {entries.map((entry) => {
            const actor: FlowActor = entry.actor;
            const gem = actor === "agent" ? "aquamarine" : "garnet";
            const label = actor === "agent" ? "AGENT" : "YOU";
            return (
              <li key={entry.id} data-event={entry.event} data-actor={actor}>
                <span data-gem={gem} aria-hidden="true">
                  <GemMark size={8} />
                </span>
                <span className="log-actor">{label}</span>
                <span className="log-text">{entry.text}</span>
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
