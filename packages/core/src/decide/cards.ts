import { decisionIds, type DecisionId } from "../ask/gaps.js";

/**
 * @internal Decision-card catalog: the stable card ids and choice values.
 * Workspace-private, not published. Ids and values are part of the handoff
 * contract, so a rename is a breaking change.
 */
export type CardChoice = { readonly value: string; readonly label: string };

export type CardSpec = {
  readonly id: string;
  readonly question: string;
  readonly choices: readonly CardChoice[];
};

function spec(id: string, question: string, choices: readonly (readonly [string, string])[]): CardSpec {
  return { id, question, choices: choices.map(([value, label]) => ({ value, label })) };
}

export const gapCards = {
  dataSource: spec("dataSource", "Where do the rows come from?", [
    ["files", "Files"],
    ["database", "Database"],
    ["api", "An API"],
  ]),
  auth: spec("auth", "How do people sign in?", [
    ["email-link", "Email link"],
    ["password", "Password"],
    ["social", "Social"],
  ]),
  hosting: spec("hosting", "Where is it served?", [
    ["static-host", "Static host"],
    ["app-platform", "App platform"],
    ["own-server", "Own server"],
  ]),
  distribution: spec("distribution", "How do people install it?", [
    ["app-store", "App store"],
    ["direct-install", "Direct install"],
  ]),
  layout: spec("layout", "How do the pieces sit?", [
    ["grid", "Grid"],
    ["stack", "Stack"],
    ["sidebar", "Sidebar"],
  ]),
  route: spec("route", "Which page opens first?", [
    ["home", "Home"],
    ["first-section", "First section"],
  ]),
} as const satisfies Record<DecisionId, CardSpec>;

const catalog = new Map<string, CardSpec>(decisionIds.map((id) => [id, gapCards[id]] as const));

export function cardSpec(id: string): CardSpec | undefined {
  return catalog.get(id);
}

export function hasChoice(card: string, choice: string): boolean {
  return cardSpec(card)?.choices.some((item) => item.value === choice) ?? false;
}
