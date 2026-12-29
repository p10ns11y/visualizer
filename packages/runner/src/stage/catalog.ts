// The json-render catalog for stage slots. Every component name is an `@/ui` export, and every prop is a short,
// bounded string or an enum. There are no events, actions, URLs, HTML strings, class names, or style props:
// a spec can choose which catalog parts appear and what plain text they show, and nothing else.
import { defineCatalog } from "@json-render/core";
import { schema } from "@json-render/react/schema";
import { z } from "zod";

const short = (max: number) => z.string().min(1).max(max);

export const stageCatalog = defineCatalog(schema, {
  components: {
    Card: {
      props: z.strictObject({ title: short(80), description: short(240).nullable() }),
      slots: ["default"],
      description: "The slot root. Each child is one reveal step, shown in order.",
    },
    Alert: {
      props: z.strictObject({ title: short(80), description: short(240).nullable() }),
      description: "One next step or one warning for the person.",
    },
    Badge: {
      props: z.strictObject({ label: short(40), variant: z.enum(["default", "secondary", "outline"]) }),
      description: "A short status word.",
    },
    MetricReadout: {
      props: z.strictObject({ label: short(40), value: z.union([short(40), z.number().int().min(0).max(1_000_000)]) }),
      description: "A label with one number or short value.",
    },
    StatusPill: {
      props: z.strictObject({ label: short(40), tone: z.enum(["idle", "live", "warn"]) }),
      description: "A pill that says what is happening now.",
    },
    Separator: {
      props: z.strictObject({}),
      description: "A thin divider between steps.",
    },
  },
  actions: {},
});

export type StageCatalog = typeof stageCatalog;

export const STAGE_COMPONENT_NAMES = stageCatalog.componentNames;

// Bounds on what one spec may cost to evaluate and render.
export const STAGE_SPEC_LIMITS = { bytes: 16_384, maxNodes: 40, maxDepth: 4, maxValues: 400 } as const;
