import type { Decisions } from "@visualizer/core";
import { createContext, useContext, type ReactNode } from "react";

/**
 * @internal What a decision card needs from the screen: the records, and the
 * three things a person can do to one. Workspace-private, not published.
 */
export type DecisionsApi = {
  records: Decisions;
  /** False when the pick was refused (an agent over a human's choice, or an unknown choice). */
  choose: (card: string, choice: string) => boolean;
  note: (card: string, text: string) => void;
  confirm: (card: string) => void;
};

const DecisionsContext = createContext<DecisionsApi | null>(null);

export function DecisionsProvider({ value, children }: { value: DecisionsApi; children: ReactNode }) {
  return <DecisionsContext.Provider value={value}>{children}</DecisionsContext.Provider>;
}

export function useDecisions(): DecisionsApi {
  const api = useContext(DecisionsContext);
  if (api === null) throw new Error("useDecisions needs a DecisionsProvider");
  return api;
}
