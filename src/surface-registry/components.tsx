import React from 'react';
import { Button } from '@ui-sdk/react/button';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Input } from '@ui-sdk/react/input';
import type { ActorSource } from '../sdk/types';
import type { ButtonProps, CardProps, ColumnProps, TextFieldProps, TextProps } from './catalog';
import { defineRegistry } from './registry';

function resolveString(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'path' in val) {
    return String((val as { path: unknown }).path ?? '');
  }
  return '';
}

export const A2uiText: React.FC<{ props: TextProps }> = ({ props }) => {
  const text = resolveString(props.text);
  const variantClass =
    props.variant === 'h1' || props.variant === 'h2'
      ? 'font-display text-base font-semibold text-[var(--ink)]'
      : props.variant === 'h3' || props.variant === 'h4'
        ? 'text-sm font-semibold text-[var(--ink)]'
        : props.variant === 'caption'
          ? 'text-xs text-[var(--muted)]'
          : 'text-sm text-[var(--ink)] leading-relaxed';

  return <p className={variantClass}>{text}</p>;
};

export const A2uiButton: React.FC<{
  props: ButtonProps;
  children?: React.ReactNode;
  onAction?: (action: ButtonProps['action'], by?: ActorSource) => void;
}> = ({ props, children, onAction }) => {
  const cls =
    props.variant === 'primary'
      ? 'px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--tint)] text-[var(--ink)] border border-[var(--line-ui)] hover:bg-[var(--tint-strong)] transition-colors cursor-pointer'
      : props.variant === 'borderless'
        ? 'px-2 py-1 rounded-md text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)] transition-colors cursor-pointer'
        : 'px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--card)] text-[var(--ink)] border border-[var(--warm-line)] hover:border-[var(--line-ui)] transition-colors cursor-pointer';

  return (
    <Button
      type="button"
      onClick={(_event, details) => onAction?.(props.action, details.source === 'agent' ? 'agent' : 'human')}
      className={cls}
      aria-label={props.accessibility?.label ? resolveString(props.accessibility.label) : undefined}
    >
      {children}
    </Button>
  );
};

export const A2uiCard: React.FC<{ props: CardProps; children?: React.ReactNode }> = ({ children }) => (
  <div className="rounded-xl border border-[var(--gem-aquamarine)] bg-[var(--gem-aquamarine-light)] p-3">
    {children}
  </div>
);

export const A2uiTextField: React.FC<{
  props: TextFieldProps;
  onValueChange?: (id: string, value: string) => void;
}> = ({ props, onValueChange }) => {
  const label = resolveString(props.label);
  const [val, setVal] = React.useState(resolveString(props.value));
  return (
    <Field className="block space-y-1">
      <FieldLabel className="text-xs font-medium text-[var(--muted)]">{label}</FieldLabel>
      <Input
        type={props.variant === 'number' ? 'number' : 'text'}
        value={val}
        onValueChange={(next) => {
          setVal(next);
          onValueChange?.(props.id, next);
        }}
        className="w-full rounded-lg border border-[var(--line-ui)] bg-[var(--card)] px-2.5 py-1.5 text-sm text-[var(--ink)]"
      />
    </Field>
  );
};

export const A2uiColumn: React.FC<{ props: ColumnProps; children?: React.ReactNode }> = ({
  props,
  children,
}) => {
  const alignCls =
    props.align === 'center'
      ? 'items-center'
      : props.align === 'end'
        ? 'items-end'
        : props.align === 'start'
          ? 'items-start'
          : 'items-stretch';
  return <div className={`flex flex-col gap-2 ${alignCls}`}>{children}</div>;
};

export const defaultA2uiRegistry = defineRegistry({
  Text: A2uiText,
  Button: A2uiButton,
  Card: A2uiCard,
  TextField: A2uiTextField,
  Column: A2uiColumn,
});
