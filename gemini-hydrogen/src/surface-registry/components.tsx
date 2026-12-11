import React from 'react';
import { Button } from '@ui-sdk/react/button';
import { Field, FieldLabel } from '@ui-sdk/react/field';
import { Input } from '@ui-sdk/react/input';
import type { ActorSource } from '../sdk/types';
import type { ButtonProps, CardProps, ColumnProps, TextFieldProps, TextProps } from './catalog';
import { defineRegistry } from './registry';

export type A2uiDataModel = Record<string, unknown>;

export function resolveDynamicValue(val: unknown, dataModel?: A2uiDataModel): unknown {
  if (val && typeof val === 'object' && 'path' in val) {
    const rawPath = String((val as { path: unknown }).path ?? '');
    if (dataModel) {
      if (rawPath in dataModel) return dataModel[rawPath];
      const stripped = rawPath.replace(/^\//, '');
      if (stripped in dataModel) return dataModel[stripped];
    }
    return '';
  }
  return val;
}

export function resolveString(val: unknown, dataModel?: A2uiDataModel): string {
  const resolved = resolveDynamicValue(val, dataModel);
  if (resolved === null || resolved === undefined) return '';
  return String(resolved);
}

export const A2uiText: React.FC<{ props: TextProps; dataModel?: A2uiDataModel }> = ({
  props,
  dataModel,
}) => {
  const text = resolveString(props.text, dataModel);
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
  dataModel?: A2uiDataModel;
  children?: React.ReactNode;
  onAction?: (action: ButtonProps['action'], by?: ActorSource) => void;
}> = ({ props, dataModel, children, onAction }) => {
  const cls =
    props.variant === 'primary'
      ? 'px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--tint)] text-[var(--ink)] border border-[var(--line-ui)] hover:bg-[var(--tint-strong)] transition-colors cursor-pointer'
      : props.variant === 'borderless'
        ? 'px-2 py-1 rounded-md text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)] transition-colors cursor-pointer'
        : 'px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--card)] text-[var(--ink)] border border-[var(--warm-line)] hover:border-[var(--line-ui)] transition-colors cursor-pointer';

  return (
    <Button
      type="button"
      data-lcv={`a2ui-btn-${props.id}`}
      onClick={(_event, details) => onAction?.(props.action, details.source === 'agent' ? 'agent' : 'human')}
      className={cls}
      aria-label={
        props.accessibility?.label ? resolveString(props.accessibility.label, dataModel) : undefined
      }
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
  dataModel?: A2uiDataModel;
  onBindingChange?: (path: string, value: string) => void;
}> = ({ props, dataModel, onBindingChange }) => {
  const label = resolveString(props.label, dataModel);
  const boundPath =
    props.value && typeof props.value === 'object' && 'path' in props.value
      ? String((props.value as { path: unknown }).path)
      : `/${props.id}`;

  const boundVal = resolveString(props.value, dataModel);
  const [localVal, setLocalVal] = React.useState(boundVal);

  React.useEffect(() => {
    setLocalVal(boundVal);
  }, [boundVal]);

  const invalid = React.useMemo(() => {
    if (!props.validationRegexp || !localVal) return false;
    try {
      return !new RegExp(props.validationRegexp).test(localVal);
    } catch {
      return false;
    }
  }, [props.validationRegexp, localVal]);

  return (
    <Field className="block space-y-1">
      <FieldLabel className="text-xs font-medium text-[var(--ink)]">{label}</FieldLabel>
      <Input
        id={`a2ui-field-${props.id}`}
        data-lcv={`a2ui-field-${props.id}`}
        type={
          props.variant === 'number'
            ? 'number'
            : props.variant === 'obscured'
              ? 'password'
              : 'text'
        }
        value={localVal}
        aria-invalid={invalid || undefined}
        onValueChange={(next) => {
          setLocalVal(next);
          onBindingChange?.(boundPath, next);
        }}
        className={`w-full min-h-[36px] rounded-lg border bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--ink)] ${
          invalid ? 'border-[var(--gem-ruby)]' : 'border-[var(--line-ui)]'
        }`}
      />
      {invalid && (
        <span className="text-[11px] text-[var(--gem-ruby)]">Does not match expected format.</span>
      )}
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
