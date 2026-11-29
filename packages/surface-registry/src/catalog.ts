import type { StandardSchemaV1 } from "@adaptate/core/standard";
import { z } from "zod";
import type { Name } from "./names";

const stringCall = z.strictObject({
  call: z.string(),
  args: z.record(z.string(), z.unknown()).optional(),
  returnType: z.literal("string").optional(),
});

const booleanCall = z.strictObject({
  call: z.string(),
  args: z.record(z.string(), z.unknown()).optional(),
  returnType: z.literal("boolean").optional(),
});

const anyCall = z.strictObject({
  call: z.string(),
  args: z.record(z.string(), z.unknown()).optional(),
  returnType: z.enum(["string", "number", "boolean", "array", "object", "any", "void"]).optional(),
});

const binding = z.strictObject({ path: z.string() });

export const dynamicString = z.union([z.string(), binding, stringCall]);

const dynamicBoolean = z.union([z.boolean(), binding, booleanCall]);

const dynamicValue = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.array(z.unknown()),
  binding,
  anyCall,
]);

const accessibility = z.strictObject({
  label: dynamicString.optional(),
  description: dynamicString.optional(),
});

const checkRule = z.strictObject({
  condition: dynamicBoolean,
  message: z.string(),
});

const childList = z.union([
  z.array(z.string()),
  z.strictObject({
    componentId: z.string(),
    path: z.string(),
  }),
]);

const action = z.union([
  z.strictObject({
    event: z.strictObject({
      name: z.string(),
      context: z.record(z.string(), dynamicValue).optional(),
    }),
  }),
  z.strictObject({
    functionCall: anyCall,
  }),
]);

const common = {
  id: z.string(),
  weight: z.number().optional(),
  accessibility: accessibility.optional(),
};

const textVariant = z.enum(["h1", "h2", "h3", "h4", "h5", "caption", "body"]).default("body");
const buttonVariant = z.enum(["default", "primary", "borderless"]).default("default");
const fieldVariant = z.enum(["longText", "number", "shortText", "obscured"]).default("shortText");
const justify = z
  .enum(["start", "center", "end", "spaceBetween", "spaceAround", "spaceEvenly", "stretch"])
  .default("start");
const align = z.enum(["center", "end", "start", "stretch"]).default("stretch");

export const textSchema = z.strictObject({
  ...common,
  text: dynamicString,
  variant: textVariant,
});

export const buttonSchema = z.strictObject({
  ...common,
  child: z.string(),
  variant: buttonVariant,
  action,
});

export const cardSchema = z.strictObject({
  ...common,
  child: z.string(),
});

export const textFieldSchema = z.strictObject({
  ...common,
  label: dynamicString,
  value: dynamicString.optional(),
  variant: fieldVariant,
  validationRegexp: z.string().optional(),
  checks: z.array(checkRule).optional(),
});

export const columnSchema = z.strictObject({
  ...common,
  children: childList,
  justify,
  align,
});

function asStandard(schema: object): StandardSchemaV1<unknown, unknown> {
  return schema as StandardSchemaV1<unknown, unknown>;
}

export function schemaFor(name: Name): StandardSchemaV1<unknown, unknown> {
  switch (name) {
    case "Text":
      return asStandard(textSchema);
    case "Button":
      return asStandard(buttonSchema);
    case "Card":
      return asStandard(cardSchema);
    case "TextField":
      return asStandard(textFieldSchema);
    case "Column":
      return asStandard(columnSchema);
    default: {
      const unreachable: never = name;
      return unreachable;
    }
  }
}

export const schemas = {
  Text: textSchema,
  Button: buttonSchema,
  Card: cardSchema,
  TextField: textFieldSchema,
  Column: columnSchema,
} as const;

export type TextProps = z.input<typeof textSchema>;
export type ButtonProps = z.input<typeof buttonSchema>;
export type CardProps = z.input<typeof cardSchema>;
export type TextFieldProps = z.input<typeof textFieldSchema>;
export type ColumnProps = z.input<typeof columnSchema>;

export const validProps = {
  Text: { id: "text-1", text: "Hello", variant: "h1" },
  Button: {
    id: "button-1",
    child: "label-1",
    variant: "primary",
    action: { event: { name: "submit" } },
  },
  Card: { id: "card-1", child: "column-1" },
  TextField: { id: "field-1", label: "Name", value: "Ada", variant: "shortText" },
  Column: { id: "column-1", children: ["a", "b"], justify: "start", align: "stretch" },
} satisfies { [K in Name]: z.input<(typeof schemas)[K]> };

export const invalidProps: Record<Name, unknown> = {
  Text: { id: "text-1", text: "Hello", extra: true },
  Button: { id: "button-1", child: "label-1" },
  Card: { id: "card-1" },
  TextField: { id: "field-1" },
  Column: { id: "column-1", children: "a" },
};
