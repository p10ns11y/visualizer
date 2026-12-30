// Admit a json-render spec for one stage slot, then render it to static HTML on the server.
// The browser receives markup only: no json-render, no Zod, and no renderer code ship to the client.
import { evaluateStaticSpec, type ResolvedNode, type Spec, type StaticEvalIssue } from "@json-render/core";
import { renderSpec } from "@json-render/react/server";
import { COMMITTED_STAGE_LAYOUT, STAGE_IDS, isStageId, type Snapshot, type StageId } from "@p10ns11y/sdk";
import { renderToStaticMarkup } from "react-dom/server";
import { z } from "zod";
import { STAGE_SPEC_LIMITS, stageCatalog } from "./catalog";
import { stageComponents } from "./components";

/** The dynamic component each stage may fill, read from every solved row of that stage. */
export const STAGE_SLOT_COMPONENTS: Readonly<Record<StageId, readonly string[]>> = Object.fromEntries(
  STAGE_IDS.map((stage) => [
    stage,
    [
      ...new Set(
        COMMITTED_STAGE_LAYOUT.rows
          .filter((row) => row.stage === stage)
          .flatMap((row) => row.components.filter((c) => c.kind === "dynamic").map((c) => c.id)),
      ),
    ],
  ]),
) as unknown as Record<StageId, readonly string[]>;

export type StageState = {
  board: { type: string; items: number; answered: number; decisions: number; stage: StageId };
};

export function stageStateOf(snapshot: Snapshot, stage: StageId): StageState {
  return {
    board: {
      type: snapshot.type || "not picked",
      items: snapshot.items?.length ?? 0,
      answered: Object.keys(snapshot.answers ?? {}).length,
      decisions: snapshot.decisions?.length ?? 0,
      stage,
    },
  };
}

const Envelope = z.strictObject({
  stage: z.enum(STAGE_IDS),
  component: z.string().min(1).max(32),
  spec: z.unknown().nullable(),
});

export type Admitted =
  | { ok: true; stage: StageId; component: string; spec: Spec | null }
  | { ok: false; issues: string[] };

/** Every check a spec passes before the server will render it. Order matters: cheapest and widest first. */
export function admitStageSpec(raw: unknown, state?: StageState): Admitted {
  const envelope = Envelope.safeParse(raw);
  if (!envelope.success)
    return { ok: false, issues: envelope.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`) };
  const { stage, component, spec } = envelope.data;
  if (!STAGE_SLOT_COMPONENTS[stage].includes(component)) {
    return { ok: false, issues: [`${component} is not a dynamic slot of ${stage}`] };
  }
  if (spec === null) return { ok: true, stage, component, spec: null };
  const bytes = Buffer.byteLength(JSON.stringify(spec));
  if (bytes > STAGE_SPEC_LIMITS.bytes)
    return { ok: false, issues: [`spec is ${bytes} bytes, over ${STAGE_SPEC_LIMITS.bytes}`] };
  const shaped = stageCatalog.validate(spec);
  if (!shaped.success || !shaped.data) {
    return {
      ok: false,
      issues: (shaped.error?.issues ?? []).slice(0, 8).map((i) => `${i.path.join(".")}: ${i.message}`),
    };
  }
  const typed = shaped.data as Spec;
  if (typed.elements[typed.root]?.type !== "Card") return { ok: false, issues: ["the root element must be a Card"] };
  const evaluated = evaluateStaticSpec(typed, { ...evalOptions(state ?? sampleState(stage)) });
  if (evaluated.status === "fatal")
    return { ok: false, issues: [`${evaluated.issue.code}: ${evaluated.issue.message}`] };
  if (evaluated.warnings.length > 0)
    return { ok: false, issues: evaluated.warnings.map((w) => `${w.code}: ${w.message}`) };
  // status "ok" still carries per-element failures as error nodes inside the tree; refuse all of them.
  const failed = errorNodes(evaluated.root);
  if (failed.length > 0)
    return { ok: false, issues: failed.map((i) => `${i.code}: ${i.message} at ${i.path ?? i.elementKey ?? "?"}`) };
  return { ok: true, stage, component, spec: typed };
}

function errorNodes(node: ResolvedNode | null | undefined): StaticEvalIssue[] {
  if (!node) return [];
  if (node.status === "error") return [node.issue];
  const kids = [...(node.children ?? []), ...Object.values(node.slots ?? {}).flat()];
  return kids.flatMap(errorNodes);
}

function evalOptions(state: StageState) {
  return {
    catalog: stageCatalog,
    state,
    clientFeatures: "error" as const,
    maxNodes: STAGE_SPEC_LIMITS.maxNodes,
    maxDepth: STAGE_SPEC_LIMITS.maxDepth,
    maxValues: STAGE_SPEC_LIMITS.maxValues,
    hasComponent: (type: string) => Object.hasOwn(stageComponents, type),
  };
}

function sampleState(stage: StageId): StageState {
  return { board: { type: "website", items: 0, answered: 0, decisions: 0, stage } };
}

export function renderStageHtml(spec: Spec, state: StageState): string {
  const { hasComponent: _ignored, ...options } = evalOptions(state);
  return renderToStaticMarkup(renderSpec(spec, { ...options, components: stageComponents }));
}

/** The spec a slot shows until an agent replaces it. Built from board facts through `$state`, never from free text. */
export function defaultStageSpec(stage: StageId, component: string): Spec {
  const metrics = {
    items: { type: "MetricReadout", props: { label: "On the board", value: { $state: "/board/items" } }, children: [] },
    answered: {
      type: "MetricReadout",
      props: { label: "Answered", value: { $state: "/board/answered" } },
      children: [],
    },
    decisions: {
      type: "MetricReadout",
      props: { label: "Decided", value: { $state: "/board/decisions" } },
      children: [],
    },
  };
  if (component === "handoff") {
    return {
      root: "card",
      elements: {
        card: {
          type: "Card",
          props: { title: "Handed off", description: "The agent has the board. You can still edit." },
          children: ["pill", "items", "decisions", "next"],
        },
        pill: { type: "StatusPill", props: { label: "With the agent", tone: "live" }, children: [] },
        ...metrics,
        next: {
          type: "Alert",
          props: {
            title: "Edit takes the board back",
            description: "Choose Edit to make a change before the agent finishes.",
          },
          children: [],
        },
      },
    } as Spec;
  }
  const reviewing = stage === "reviewing";
  return {
    root: "card",
    elements: {
      card: {
        type: "Card",
        props: {
          title: reviewing ? "Review" : "Before review",
          description: reviewing ? "Check each part, then hand off." : "Add what you want, then choose Review.",
        },
        children: ["badge", "items", "answered", "rule", "next"],
      },
      badge: { type: "Badge", props: { label: { $state: "/board/type" }, variant: "secondary" }, children: [] },
      ...metrics,
      rule: { type: "Separator", props: {}, children: [] },
      next: {
        type: "Alert",
        props: reviewing
          ? { title: "Hand off when it reads right", description: "The agent gets the board and your answers." }
          : { title: "Review is the next step", description: "Review shows what the agent will get." },
        children: [],
      },
    },
  } as Spec;
}

/** In-memory agent specs per stage slot, plus a version every subscriber can watch. */
export class StageSpecStore {
  #specs = new Map<string, Spec>();
  #version = 0;
  #listeners = new Set<(version: number) => void>();

  get version(): number {
    return this.#version;
  }

  get(stage: StageId, component: string): { spec: Spec; source: "agent" | "default" } {
    const spec = this.#specs.get(`${stage}|${component}`);
    return spec ? { spec, source: "agent" } : { spec: defaultStageSpec(stage, component), source: "default" };
  }

  set(stage: StageId, component: string, spec: Spec | null): number {
    const key = `${stage}|${component}`;
    if (spec) this.#specs.set(key, spec);
    else this.#specs.delete(key);
    this.#version += 1;
    for (const listener of this.#listeners) listener(this.#version);
    return this.#version;
  }

  subscribe(listener: (version: number) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}

export type StageRender = {
  stage: StageId;
  component: string;
  source: "agent" | "default";
  version: number;
  html: string;
  renderMs: number;
};

export function renderStageSlot(
  store: StageSpecStore,
  snapshot: Snapshot,
  stage: unknown,
  component: unknown,
): StageRender | { error: string } {
  if (!isStageId(stage)) return { error: "stage must be composing, reviewing, or handedOff" };
  if (typeof component !== "string" || !STAGE_SLOT_COMPONENTS[stage].includes(component)) {
    return { error: `component must be one of ${STAGE_SLOT_COMPONENTS[stage].join(", ")}` };
  }
  const started = performance.now();
  const { spec, source } = store.get(stage, component);
  const html = renderStageHtml(spec, stageStateOf(snapshot, stage));
  return {
    stage,
    component,
    source,
    version: store.version,
    html,
    renderMs: +(performance.now() - started).toFixed(2),
  };
}

export function stageCatalogPayload() {
  return {
    components: stageCatalog.componentNames,
    slots: STAGE_SLOT_COMPONENTS,
    limits: STAGE_SPEC_LIMITS,
    rules: [
      "Emit one JSON object: { stage, component, spec }. spec is a json-render flat spec { root, elements } or null to restore the default.",
      "The root element must be a Card. Each Card child is one reveal step, shown in order.",
      'Props are plain text or enums. Read board facts with { "$state": "/board/items" } (also /board/answered, /board/decisions, /board/type, /board/stage).',
      "No events, actions, bindings, URLs, HTML, class names or styles; specs that use them are refused.",
    ],
    jsonSchema: stageCatalog.jsonSchema(),
  };
}
