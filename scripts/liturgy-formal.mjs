import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { applyFlow, applyPick } from "../packages/sdk/src/apply.ts";
import { sendBoard } from "../packages/sdk/src/machine.ts";
import { emptySnapshot } from "../packages/sdk/src/types.ts";

const root = resolve(import.meta.dirname, "..");
const text = readFileSync(resolve(root, "docs/invariants.md"), "utf8");
if (!text.trim()) {
  console.error("docs/invariants.md is empty");
  process.exit(1);
}

const invariants = [...text.matchAll(/\bINV-\d{3}\b/g)].map((match) => match[0]);
const transitions = [...text.matchAll(/\bTR-\d{3}\b/g)].map((match) => match[0]);
const uniqueInv = [...new Set(invariants)];
const uniqueTr = [...new Set(transitions)];

if (uniqueInv.length === 0) {
  console.error("no structured invariant IDs in docs/invariants.md");
  process.exit(1);
}
if (uniqueTr.length === 0) {
  console.error("no structured transition IDs in docs/invariants.md");
  process.exit(1);
}

for (const id of uniqueInv) {
  if (!/^INV-\d{3}$/.test(id)) {
    console.error(`bad invariant id ${id}`);
    process.exit(1);
  }
}

const picked = applyPick(emptySnapshot(), "website", "human").state;
const reviewing = applyFlow(picked, "REVIEW").state;
const handed = applyFlow(reviewing, "HANDOFF").state;

const checks = [
  ["TR-002", applyFlow(picked, "REVIEW").state.flow === "reviewing"],
  ["TR-003", applyFlow(emptySnapshot(), "REVIEW").state.flow === "composing"],
  ["TR-004", applyFlow(reviewing, "EDIT").state.flow === "composing"],
  ["TR-005", applyFlow(reviewing, "HANDOFF").state.flow === "handedOff"],
  ["TR-006", applyFlow(handed, "EDIT").state.flow === "composing"],
  ["TR-007", applyFlow(handed, "RESET").state.flow === "composing"],
  ["TR-008", sendBoard(emptySnapshot(), { type: "ASK_HELP" }).state.assist === "asking"],
];

for (const [id, ok] of checks) {
  if (!uniqueTr.includes(id)) {
    console.error(`formal check ${id} is not declared`);
    process.exit(1);
  }
  if (!ok) {
    console.error(`formal transition ${id} failed`);
    process.exit(1);
  }
}

const asked = sendBoard(emptySnapshot(), { type: "ASK_HELP" }).state;
if (sendBoard(asked, { type: "OPTIONS" }).state.assist !== "options") {
  console.error("formal transition TR-009 failed");
  process.exit(1);
}

console.log(`formal invariants ${uniqueInv.length} transitions ${uniqueTr.length}`);
