"use client";

import { useState, type ReactNode } from "react";
import { definePrimitive } from "@ui-sdk/core";
import { Button as StockButton } from "@ui-sdk/react/button";
import { Field, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { createParts } from "@ui-sdk/react/primitive";
import type { CardProps, ColumnProps, TextFieldProps, TextProps } from "./catalog";

type TextValue = TextProps["text"];
type FieldVariant = NonNullable<TextFieldProps["variant"]>;
type FeelState = { hover?: string; press?: string; focus?: string; change?: string };

function showText(value: TextValue): string {
  if (typeof value === "string") return value;
  if ("path" in value) return value.path;
  return value.call;
}

function inputType(variant: FieldVariant): "text" | "number" | "password" {
  switch (variant) {
    case "longText":
    case "shortText":
      return "text";
    case "number":
      return "number";
    case "obscured":
      return "password";
    default: {
      const unreachable: never = variant;
      return unreachable;
    }
  }
}

function weightAttr(weight: number | undefined): string | undefined {
  return weight === undefined ? undefined : String(weight);
}

function feelState(options: FeelState) {
  return {
    hover: options.hover ?? "",
    press: options.press ?? "",
    focus: options.focus ?? "",
    change: options.change ?? "",
  };
}

function feelAttrs(state: FeelState) {
  return {
    "data-hover": state.hover === "on" ? "" : undefined,
    "data-press": state.press === "on" ? "" : undefined,
    "data-focus": state.focus === "on" ? "" : undefined,
    "data-change": state.change === "on" ? "" : undefined,
  };
}

function useFeel() {
  const [hover, setHover] = useState("");
  const [press, setPress] = useState("");
  const [focus, setFocus] = useState("");
  const [change, setChange] = useState("");
  return {
    hover,
    press,
    focus,
    change,
    bind: {
      onPointerEnter: () => setHover("on"),
      onPointerLeave: () => {
        setHover("");
        setPress("");
      },
      onPointerDown: () => setPress("on"),
      onPointerUp: () => setPress(""),
      onFocus: () => setFocus("on"),
      onBlur: () => setFocus(""),
      onClick: () => setChange("on"),
    },
    markChange: () => setChange("on"),
  };
}

function feelProps(feel: ReturnType<typeof useFeel>) {
  return {
    hover: feel.hover,
    press: feel.press,
    focus: feel.focus,
    change: feel.change,
    ...feel.bind,
  };
}

const feelOptions = {
  hover: "string",
  press: "string",
  focus: "string",
  change: "string",
} as const;

const textPart = definePrimitive({
  name: "text",
  options: { catalogId: "string", variant: "string", weight: "string", ...feelOptions },
  state: (options: { catalogId?: string; variant?: string; weight?: string } & FeelState) => ({
    catalogId: options.catalogId ?? "",
    variant: options.variant ?? "body",
    weight: options.weight ?? "",
    ...feelState(options),
  }),
  sync: (options: { catalogId?: string; variant?: string; weight?: string } & FeelState) => ({
    catalogId: options.catalogId ?? "",
    variant: options.variant ?? "body",
    weight: options.weight ?? "",
    ...feelState(options),
  }),
  api: () => ({}),
  agent: { actions: [] },
  slots: (slot) => ({
    root: slot({
      attrs: (state) => ({
        "data-id": state.catalogId,
        "data-variant": state.variant,
        "data-weight": state.weight === "" ? undefined : state.weight,
        ...feelAttrs(state),
      }),
    }),
  }),
});

const textParts = createParts(textPart, { root: "p" });

export function Text(props: TextProps) {
  const feel = useFeel();
  const variant = props.variant ?? "body";
  return (
    <textParts.Root
      catalogId={props.id}
      variant={variant}
      weight={weightAttr(props.weight) ?? ""}
      {...feelProps(feel)}
    >
      {showText(props.text)}
    </textParts.Root>
  );
}

const cardPart = definePrimitive({
  name: "card",
  options: { catalogId: "string", child: "string", weight: "string", ...feelOptions },
  state: (options: { catalogId?: string; child?: string; weight?: string } & FeelState) => ({
    catalogId: options.catalogId ?? "",
    child: options.child ?? "",
    weight: options.weight ?? "",
    ...feelState(options),
  }),
  sync: (options: { catalogId?: string; child?: string; weight?: string } & FeelState) => ({
    catalogId: options.catalogId ?? "",
    child: options.child ?? "",
    weight: options.weight ?? "",
    ...feelState(options),
  }),
  api: () => ({}),
  agent: { actions: [] },
  slots: (slot) => ({
    root: slot({
      attrs: (state) => ({
        "data-id": state.catalogId,
        "data-child": state.child,
        "data-weight": state.weight === "" ? undefined : state.weight,
        ...feelAttrs(state),
      }),
    }),
  }),
});

const cardParts = createParts(cardPart, { root: "div" });

export function Card(props: CardProps) {
  const feel = useFeel();
  return (
    <cardParts.Root
      catalogId={props.id}
      child={props.child}
      weight={weightAttr(props.weight) ?? ""}
      {...feelProps(feel)}
    />
  );
}

const columnPart = definePrimitive({
  name: "column",
  options: {
    catalogId: "string",
    justify: "string",
    align: "string",
    count: "string",
    template: "string",
    path: "string",
    weight: "string",
    ...feelOptions,
  },
  state: (options: {
    catalogId?: string;
    justify?: string;
    align?: string;
    count?: string;
    template?: string;
    path?: string;
    weight?: string;
  } & FeelState) => ({
    catalogId: options.catalogId ?? "",
    justify: options.justify ?? "start",
    align: options.align ?? "stretch",
    count: options.count ?? "0",
    template: options.template ?? "",
    path: options.path ?? "",
    weight: options.weight ?? "",
    ...feelState(options),
  }),
  sync: (options: {
    catalogId?: string;
    justify?: string;
    align?: string;
    count?: string;
    template?: string;
    path?: string;
    weight?: string;
  } & FeelState) => ({
    catalogId: options.catalogId ?? "",
    justify: options.justify ?? "start",
    align: options.align ?? "stretch",
    count: options.count ?? "0",
    template: options.template ?? "",
    path: options.path ?? "",
    weight: options.weight ?? "",
    ...feelState(options),
  }),
  api: () => ({}),
  agent: { actions: [] },
  slots: (slot) => ({
    root: slot({
      attrs: (state) => ({
        "data-id": state.catalogId,
        "data-justify": state.justify,
        "data-align": state.align,
        "data-count": state.count,
        "data-template": state.template === "" ? undefined : state.template,
        "data-path": state.path === "" ? undefined : state.path,
        "data-weight": state.weight === "" ? undefined : state.weight,
        ...feelAttrs(state),
      }),
    }),
  }),
});

const columnParts = createParts(columnPart, { root: "div" });

export function Column(props: ColumnProps) {
  const feel = useFeel();
  const nodes = props.children;
  const listed = Array.isArray(nodes);
  return (
    <columnParts.Root
      catalogId={props.id}
      justify={props.justify ?? "start"}
      align={props.align ?? "stretch"}
      count={listed ? String(nodes.length) : "1"}
      template={listed ? "" : nodes.componentId}
      path={listed ? "" : nodes.path}
      weight={weightAttr(props.weight) ?? ""}
      {...feelProps(feel)}
    />
  );
}

export function Button({ children }: { children?: ReactNode }) {
  const feel = useFeel();
  return (
    <StockButton
      {...feel.bind}
      data-hover={feel.hover === "on" ? "" : undefined}
      data-press={feel.press === "on" ? "" : undefined}
      data-focus={feel.focus === "on" ? "" : undefined}
      data-change={feel.change === "on" ? "" : undefined}
    >
      {children}
    </StockButton>
  );
}

export function TextField(props: TextFieldProps) {
  const variant = props.variant ?? "shortText";
  const value = typeof props.value === "string" ? props.value : undefined;
  const field = useFeel();
  const input = useFeel();
  return (
    <Field
      data-id={props.id}
      data-variant={variant}
      data-weight={weightAttr(props.weight)}
      {...field.bind}
      data-hover={field.hover === "on" ? "" : undefined}
      data-press={field.press === "on" ? "" : undefined}
      data-focus={field.focus === "on" ? "" : undefined}
      data-change={field.change === "on" ? "" : undefined}
    >
      <FieldLabel>{showText(props.label)}</FieldLabel>
      <Input
        type={inputType(variant)}
        defaultValue={value}
        pattern={props.validationRegexp}
        data-variant={variant}
        {...input.bind}
        onChange={input.markChange}
        onValueChange={input.markChange}
        data-hover={input.hover === "on" ? "" : undefined}
        data-press={input.press === "on" ? "" : undefined}
        data-focus={input.focus === "on" ? "" : undefined}
        data-change={input.change === "on" ? "" : undefined}
      />
    </Field>
  );
}
