import { ViewTransition, type ReactNode } from "react";
import "./view-transition-signal.js";

const enter = {
  stageForward: "vt-enter-forward",
  stageDone: "vt-enter-forward",
  stageJump: "vt-enter-fade",
  stageReset: "vt-enter-back",
  default: "none",
} as const;

const exit = {
  stageForward: "vt-exit-forward",
  stageDone: "vt-exit-forward",
  stageJump: "vt-exit-fade",
  stageReset: "vt-exit-back",
  default: "none",
} as const;

function transitionsLive(): boolean {
  return typeof document !== "undefined" && typeof document.startViewTransition === "function";
}

export function HoldChrome({ name, children }: { name: string; children: ReactNode }) {
  if (!transitionsLive()) return children;
  return (
    <ViewTransition name={name} default="none" update="none" share="vt-hold">
      {children}
    </ViewTransition>
  );
}

export function StageBody({ stage, children }: { stage: string; children: ReactNode }) {
  if (!transitionsLive()) return children;
  return (
    <ViewTransition key={stage} default="none" update="none" share="none" enter={enter} exit={exit}>
      {children}
    </ViewTransition>
  );
}

export function FrameChrome({ children }: { children: ReactNode }) {
  if (!transitionsLive()) return children;
  return (
    <ViewTransition
      name="frame"
      default="none"
      share="vt-hold"
      update={{
        previewMorph: "vt-morph",
        previewFirstLife: "vt-first",
        default: "none",
      }}
    >
      {children}
    </ViewTransition>
  );
}

export function PageShare({ name, children }: { name: string; children: ReactNode }) {
  if (!transitionsLive()) return children;
  return (
    <ViewTransition name={name} default="none" share="vt-page" enter="none" exit="none">
      {children}
    </ViewTransition>
  );
}

export function GapMotion({ children }: { children: ReactNode }) {
  if (!transitionsLive()) return children;
  return (
    <ViewTransition default="none" enter="vt-gap-in" exit="vt-gap-out">
      {children}
    </ViewTransition>
  );
}
