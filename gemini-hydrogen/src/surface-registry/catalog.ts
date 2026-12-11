import type { StandardSchemaV1 } from '@adaptate/core/standard';
import { z } from 'zod';
import type { CatalogName } from './names';

const binding = z.strictObject({ path: z.string() });

const stringCall = z.strictObject({
  call: z.string(),
  args: z.record(z.string(), z.unknown()).optional(),
  returnType: z.literal('string').optional(),
});

const booleanCall = z.strictObject({
  call: z.string(),
  args: z.record(z.string(), z.unknown()).optional(),
  returnType: z.literal('boolean').optional(),
});

const anyCall = z.strictObject({
  call: z.string(),
  args: z.record(z.string(), z.unknown()).optional(),
  returnType: z.enum(['string', 'number', 'boolean', 'array', 'object', 'any', 'void']).optional(),
});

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

export const textSchema = z.strictObject({
  ...common,
  text: dynamicString,
  variant: z.enum(['h1', 'h2', 'h3', 'h4', 'h5', 'caption', 'body']).default('body'),
});

export const buttonSchema = z.strictObject({
  ...common,
  child: z.string(),
  variant: z.enum(['default', 'primary', 'borderless']).default('default'),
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
  variant: z.enum(['longText', 'number', 'shortText', 'obscured']).default('shortText'),
  validationRegexp: z.string().optional(),
  checks: z.array(checkRule).optional(),
});

export const columnSchema = z.strictObject({
  ...common,
  children: childList,
  justify: z
    .enum(['start', 'center', 'end', 'spaceBetween', 'spaceAround', 'spaceEvenly', 'stretch'])
    .default('start'),
  align: z.enum(['center', 'end', 'start', 'stretch']).default('stretch'),
});

export const schemas = {
  Text: textSchema,
  Button: buttonSchema,
  Card: cardSchema,
  TextField: textFieldSchema,
  Column: columnSchema,
} as const;

export function schemaFor(name: CatalogName): StandardSchemaV1<unknown, unknown> {
  return schemas[name] as unknown as StandardSchemaV1<unknown, unknown>;
}

export type TextProps = z.infer<typeof textSchema>;
export type ButtonProps = z.infer<typeof buttonSchema>;
export type CardProps = z.infer<typeof cardSchema>;
export type TextFieldProps = z.infer<typeof textFieldSchema>;
export type ColumnProps = z.infer<typeof columnSchema>;

export const catalogJson = {
  version: '0.9.1',
  components: {
    Text: { props: ['id', 'text', 'variant', 'accessibility'] },
    Button: { props: ['id', 'child', 'variant', 'action', 'accessibility'] },
    Card: { props: ['id', 'child', 'accessibility'] },
    TextField: { props: ['id', 'label', 'value', 'variant', 'validationRegexp', 'checks'] },
    Column: { props: ['id', 'children', 'justify', 'align'] },
  },
} as const;
