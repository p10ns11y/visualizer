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

export const routingCards: readonly CardSpec[] = [
  spec("bot-design-owner", "Which bot designs new bots? The other stands by and owns nothing.", [
    ["dr-eggbot", "Dr Eggbot"],
    ["dr-eggbot-v2", "Dr Eggbot v2"],
  ]),
  spec("build-ask-path", "How does a non-Pro desk send a build ask to Fleet Desk?", [
    ["direct-to-fleet-cc-cos", "Direct, copy Chief of Staff"],
    ["via-cos", "Via Chief of Staff"],
  ]),
  spec("company-audit-record-writer", "Who writes company scam-audit rows into the Ensembly record?", [
    ["ensembly", "Ensembly"],
    ["kanithanj-desk", "Kanithanj Desk"],
  ]),
  spec("creative-room-lead", "Who posts for the Creative room, since no Director bot exists?", [
    ["chief-of-staff", "Chief of Staff"],
    ["creator", "Creator"],
  ]),
  spec("cross-domain-poster", "Who posts to Peramanathan when an item spans two rooms?", [
    ["chief-of-staff", "Chief of Staff"],
    ["initiating-lead", "Initiating lead"],
  ]),
  spec("plsi-outbound-approval", "How does Peramanathan approve PLSI outbound sends?", [
    ["each", "Each send"],
    ["recipient-list", "Recipient list"],
  ]),
  spec("x-topic-tracking", "Who tracks custom X topics beyond mentions?", [
    ["frontier-desk", "Frontier Desk"],
    ["tibot", "Tibot"],
  ]),
];

const catalog = new Map<string, CardSpec>([
  ...decisionIds.map((id) => [id, gapCards[id]] as const),
  ...routingCards.map((card) => [card.id, card] as const),
]);

export function cardSpec(id: string): CardSpec | undefined {
  return catalog.get(id);
}

export function hasChoice(card: string, choice: string): boolean {
  return cardSpec(card)?.choices.some((item) => item.value === choice) ?? false;
}
