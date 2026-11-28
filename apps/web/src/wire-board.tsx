import {
  createChange,
  createMove,
  css,
  definePrimitive,
  live,
  type ChangeDetails,
  type MoveDraft,
  type MovePoint,
  type MoveReason,
} from "@ui-sdk/core";
import { createParts } from "@ui-sdk/react/primitive";
import { placeStep } from "@visualizer/core";
import { cancelSettle } from "./motion/settle.js";

type BoardState = {
  positions: Record<string, MovePoint>;
  selected: string;
  moving: MoveDraft | null;
};

type BoardOptions = {
  positions?: Record<string, MovePoint>;
  selected?: string;
  titles?: Record<string, string>;
  onPositionsChange?: (
    positions: Record<string, MovePoint>,
    details: ChangeDetails<MoveReason>,
  ) => void;
  onSelectedChange?: (selected: string, details: ChangeDetails<"select">) => void;
  onOpen?: (id: string, title: string) => void;
};

const boardBounds = { minX: 0, minY: 0, maxX: 280, maxY: 220 };

const wireBoard = definePrimitive({
  name: "wire-board",
  options: {
    positions: "value",
    selected: "string",
    titles: "value",
    onPositionsChange: "callback",
    onSelectedChange: "callback",
    onOpen: "callback",
  },
  state: (options: BoardOptions): BoardState => ({
    positions: options.positions ?? {},
    selected: options.selected ?? "",
    moving: null,
  }),
  controlled: ["positions", "selected"],
  sync: (options: BoardOptions) => ({
    positions: options.positions ?? {},
    selected: options.selected ?? "",
  }),
  live: ["moving"],
  api: (context) => {
    const change = createChange(context);
    const move = createMove<BoardState>(context, {
      key: "positions",
      draft: "moving",
      set: (value, details) => change("positions", value, details),
      step: () => placeStep,
      bounds: () => boardBounds,
      label: (key) => context.options().titles?.[key],
    });
    let down: { key: string; x: number; y: number } | null = null;
    return {
      move,
      select(id: string) {
        if (id === "") return;
        change("selected", id, { reason: "select" });
      },
      nudge(id: string) {
        if (id === "") return;
        move.moveBy([id], placeStep, 0, { reason: "imperative" });
      },
      open(id: string) {
        const title = context.options().titles?.[id];
        if (!title) return;
        context.options().onOpen?.(id, title);
      },
      pointerDown(event: PointerEvent, key: string, el: HTMLElement) {
        cancelSettle(el);
        down = { key, x: event.clientX, y: event.clientY };
        change("selected", key, { reason: "select" });
        move.pointerdown(event, key, el);
      },
      click(event: MouseEvent, key: string) {
        if (!down || down.key !== key) return;
        const dx = Math.abs(event.clientX - down.x);
        const dy = Math.abs(event.clientY - down.y);
        down = null;
        if (dx >= 3 || dy >= 3) return;
        const title = context.options().titles?.[key];
        if (!title) return;
        context.options().onOpen?.(key, title);
      },
    };
  },
  agent: { actions: ["nudge", "open", "select"] },
  slots: (slot) => ({
    root: slot({
      attrs: () => ({ role: "group", "aria-label": "Wireframe" }),
    }),
    node: slot<{ value: string }>({
      props: { value: "string" },
      attrs: (state, part) => {
        const at = state.positions[part.key] ?? { x: 0, y: 0 };
        return {
          tabindex: "0",
          role: "button",
          "aria-pressed": state.selected === part.key ? "true" : "false",
          "data-element": part.key,
          "data-selected": state.selected === part.key ? "true" : "false",
          "data-x": String(at.x),
          "data-y": String(at.y),
          style: css({
            position: "absolute",
            left: `${at.x}px`,
            top: `${at.y}px`,
            "touch-action": "none",
          }),
        };
      },
      live: live((state, part) => ({
        "data-dragging": part.api.move.dragging(state, part.key) ? "" : undefined,
        style: part.api.move.style(state, part.key),
      })),
      on: {
        keydown: (event, part) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            part.api.select(part.key);
            part.api.open(part.key);
            return;
          }
          if (part.api.move.keydown(event, part.key)) part.api.select(part.key);
        },
        pointerdown: (event, part) => {
          if (!part.el) return;
          part.api.pointerDown(event, part.key, part.el);
        },
        click: (event, part) => part.api.click(event, part.key),
      },
    }),
  }),
});

const wireBoardParts = createParts(wireBoard, { root: "div", node: "div" });

export const WireBoard = wireBoardParts.Root;
export const WireNode = wireBoardParts.Node;
