import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { applyAnswer, applyDecide, applyFlow, applyPick, applyWords } from "../packages/sdk/src/apply.ts";
import { boardMachine, sendBoard } from "../packages/sdk/src/machine.ts";
import { emptySnapshot } from "../packages/sdk/src/types.ts";
import { buildBoardGraphExport, diffGraph, formatGraphDiff, serializeGraphExport } from "./liturgy-export-graph.mjs";

const root = resolve(import.meta.dirname, "..");
const require = createRequire(new URL("../packages/sdk/package.json", import.meta.url));
const { machineToJSON } = require("xstate");

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function edgeKey(edge) {
  return `${edge.from}|${edge.event}|${edge.to}`;
}

function isForbidden(flow, typePicked, predicates) {
  for (const pred of predicates ?? []) {
    if (Array.isArray(pred.flow_in) && pred.flow_in.includes(flow) && pred.typePicked === typePicked) {
      return true;
    }
  }
  return false;
}

export function compileIntentOracle(intent) {
  const flowStates = intent.regions.flow.states;
  const assistStates = intent.regions.assist.states;
  const flowTransitions = intent.regions.flow.transitions;
  const assistTransitions = intent.regions.assist.transitions;
  const typeRuleByState = new Map((intent.type_rules ?? []).map((rule) => [rule.state, rule]));
  const predicates = intent.forbidden_predicates ?? [];

  const states = [];
  const forbiddenStates = [];
  for (const flow of flowStates) {
    for (const assist of assistStates) {
      for (const typePicked of [false, true]) {
        const key = `${flow}|${assist}|${typePicked}`;
        if (isForbidden(flow, typePicked, predicates)) {
          forbiddenStates.push(key);
        } else {
          states.push(key);
        }
      }
    }
  }

  const guards = [];
  for (const tr of flowTransitions) {
    if (tr.guard && tr.guard !== "none") {
      guards.push({
        id: tr.guard,
        region: "flow",
        state: tr.from,
        event: tr.event,
        when: "context.typePicked === true",
        allow_target: tr.to,
        deny_target: tr.on_deny ?? tr.from,
      });
    }
  }
  for (const rule of intent.type_rules ?? []) {
    guards.push({
      id: rule.guard,
      region: "flow",
      state: rule.state,
      event: "SET_TYPE",
      when: rule.allow_clear ? "true" : "event.typePicked === true",
      allow_clear: Boolean(rule.allow_clear),
    });
  }

  const transitions = [];
  for (const key of states) {
    const [flow, assist, pickedStr] = key.split("|");
    const picked = pickedStr === "true";

    for (const tr of flowTransitions) {
      if (tr.from !== flow) continue;
      if (tr.guard === "typePicked") {
        const targetFlow = picked ? tr.to : (tr.on_deny ?? tr.from);
        transitions.push({ from: key, event: tr.event, guard: tr.guard, to: `${targetFlow}|${assist}|${picked}` });
      } else {
        transitions.push({ from: key, event: tr.event, guard: tr.guard ?? "none", to: `${tr.to}|${assist}|${picked}` });
      }
    }

    for (const tr of assistTransitions) {
      if (tr.from !== assist) continue;
      transitions.push({ from: key, event: tr.event, guard: tr.guard ?? "none", to: `${flow}|${tr.to}|${picked}` });
    }

    const typeRule = typeRuleByState.get(flow);
    if (typeRule) {
      const clearTarget = typeRule.allow_clear ? false : picked;
      transitions.push({
        from: key,
        event: "SET_TYPE(typePicked=false)",
        guard: typeRule.guard,
        to: `${flow}|${assist}|${clearTarget}`,
      });
      transitions.push({
        from: key,
        event: "SET_TYPE(typePicked=true)",
        guard: typeRule.guard,
        to: `${flow}|${assist}|true`,
      });
    }
  }

  states.sort((a, b) => a.localeCompare(b));
  forbiddenStates.sort((a, b) => a.localeCompare(b));
  transitions.sort(
    (a, b) =>
      a.from.localeCompare(b.from) ||
      a.event.localeCompare(b.event) ||
      a.guard.localeCompare(b.guard) ||
      a.to.localeCompare(b.to),
  );

  return {
    id: intent.id,
    initial: `${intent.initial.flow}|${intent.initial.assist}|${intent.initial.typePicked}`,
    states,
    forbidden_states: forbiddenStates,
    guards,
    transitions,
    invariants: intent.invariants ?? [],
  };
}

function checkDuplicateEvents(machineJson, findings) {
  for (const [regionName, region] of Object.entries(machineJson.states ?? {})) {
    for (const [stateName, node] of Object.entries(region.states ?? {})) {
      for (const [eventName, target] of Object.entries(node.on ?? {})) {
        if (Array.isArray(target) && target.length > 1) {
          findings.add(`duplicate-event ${regionName}.${stateName} ${eventName}`);
        }
      }
    }
  }
}

function checkReachability(machineJson, graph, oracle, findings) {
  const seen = new Set([oracle.initial]);
  const queue = [oracle.initial];
  const outgoing = new Map();
  for (const t of graph.transitions) {
    const list = outgoing.get(t.from) ?? [];
    list.push(t);
    outgoing.set(t.from, list);
  }
  while (queue.length > 0) {
    const current = queue.shift();
    for (const t of outgoing.get(current) ?? []) {
      if (!seen.has(t.to)) {
        seen.add(t.to);
        queue.push(t.to);
      }
    }
  }

  for (const state of graph.states) {
    if (!seen.has(state)) {
      findings.add(`unreachable-state ${state}`);
    }
  }

  const reachedFlow = new Set();
  const reachedAssist = new Set();
  for (const state of seen) {
    const [flow, assist] = state.split("|");
    if (flow) reachedFlow.add(flow);
    if (assist) reachedAssist.add(assist);
  }
  for (const stateName of Object.keys(machineJson.states?.flow?.states ?? {})) {
    if (!reachedFlow.has(stateName)) findings.add(`unreachable-state flow.${stateName}`);
  }
  for (const stateName of Object.keys(machineJson.states?.assist?.states ?? {})) {
    if (!reachedAssist.has(stateName)) findings.add(`unreachable-state assist.${stateName}`);
  }
}

function checkDeadEnds(machineJson, graph, findings) {
  const changing = new Set();
  for (const t of graph.transitions) {
    if (t.from !== t.to) changing.add(t.from);
  }
  for (const state of graph.states) {
    if (!changing.has(state)) {
      findings.add(`dead-end ${state}`);
    }
  }
  for (const [regionName, region] of Object.entries(machineJson.states ?? {})) {
    for (const [stateName, node] of Object.entries(region.states ?? {})) {
      const events = Object.keys(node.on ?? {});
      if (events.length === 0) {
        findings.add(`dead-end ${regionName}.${stateName}`);
      }
    }
  }
}

function checkOracleParity(graph, oracle, findings) {
  const oracleStates = new Set(oracle.states);
  const actualStates = new Set(graph.states);
  const forbidden = new Set(oracle.forbidden_states ?? []);

  for (const s of oracleStates) {
    if (!actualStates.has(s)) findings.add(`missing-state ${s}`);
  }
  for (const s of actualStates) {
    if (!oracleStates.has(s)) findings.add(`extra-state ${s}`);
    if (forbidden.has(s)) findings.add(`forbidden-state ${s}`);
  }

  const oracleByPair = new Map();
  const oracleEdgeKeys = new Set();
  for (const t of oracle.transitions) {
    oracleEdgeKeys.add(edgeKey(t));
    oracleByPair.set(`${t.from}|${t.event}`, t);
  }

  const actualEdgeKeys = new Set();
  for (const t of graph.transitions) {
    actualEdgeKeys.add(edgeKey(t));
  }

  for (const t of oracle.transitions) {
    if (!actualEdgeKeys.has(edgeKey(t))) {
      findings.add(`missing-transition ${t.from} ${t.event} ${t.to}`);
    }
  }

  for (const t of graph.transitions) {
    if (!oracleEdgeKeys.has(edgeKey(t))) {
      const expected = oracleByPair.get(`${t.from}|${t.event}`);
      if (expected) {
        findings.add(`wrong-target ${t.from} ${t.event} ${t.to}`);
      } else {
        findings.add(`extra-transition ${t.from} ${t.event} ${t.to}`);
      }
    }
  }
}

function checkGuards(graph, oracle, findings) {
  for (const guard of oracle.guards ?? []) {
    if (guard.id === "typePicked" && guard.event === "REVIEW") {
      for (const t of graph.transitions) {
        const [flow, , picked] = t.from.split("|");
        const [toFlow] = t.to.split("|");
        if (flow === guard.state && t.event === "REVIEW") {
          if (picked === "false" && toFlow === guard.allow_target) {
            findings.add(`dropped-guard ${guard.id} ${t.from} ${t.event} ${t.to}`);
          }
          if (picked === "true" && toFlow !== guard.allow_target) {
            findings.add(`guard-mismatch ${guard.id} ${t.from} ${t.event} ${t.to}`);
          }
        }
      }
    }
    if (guard.id === "mayWriteType:noClear" && guard.event === "SET_TYPE") {
      for (const t of graph.transitions) {
        const [flow, , picked] = t.from.split("|");
        const [, , toPicked] = t.to.split("|");
        if (
          flow === guard.state &&
          t.event === "SET_TYPE(typePicked=false)" &&
          picked === "true" &&
          toPicked === "false"
        ) {
          findings.add(`dropped-guard ${guard.id} ${t.from} ${t.event} ${t.to}`);
        }
      }
    }
  }
}

function checkBehavioralInvariants(flowRunner, findings) {
  const empty = emptySnapshot();
  if (empty.flow !== "composing" || empty.assist !== "idle" || empty.type !== undefined) {
    findings.add("invariant-violation INV-001 empty-snapshot");
  }

  const unpickedReview = flowRunner(empty, "REVIEW").state;
  if (unpickedReview.flow !== "composing") {
    findings.add("dropped-guard typePicked INV-002 unpicked-review");
  }

  let board = applyPick(empty, "saas", "human").state;
  board = applyWords(board, "who", "builders").state;
  board = applyAnswer(board, "who", "team", "human").state;
  board = applyAnswer(board, "hold", "records", "human").state;
  board = applyDecide(board, "auth", "email", "human").state;

  const earlyHandoff = flowRunner(board, "HANDOFF").state;
  if (earlyHandoff.flow !== "composing") {
    findings.add("invariant-violation INV-003 handoff-from-composing");
  }
  const earlyReset = flowRunner(board, "RESET").state;
  if (earlyReset.flow !== "composing") {
    findings.add("invariant-violation INV-004 reset-from-composing");
  }

  const reviewing = flowRunner(board, "REVIEW").state;
  if (reviewing.flow !== "reviewing") {
    findings.add("invariant-violation INV-002 picked-review");
  }
  const clearInReview = sendBoard(reviewing, { type: "SET_TYPE", typePicked: false });
  if (clearInReview.taken || clearInReview.state.flow !== "reviewing") {
    findings.add("dropped-guard mayWriteType:noClear INV-005 reviewing");
  }
  const resetInReview = flowRunner(reviewing, "RESET").state;
  if (resetInReview.flow !== "reviewing") {
    findings.add("invariant-violation INV-004 reset-from-reviewing");
  }

  const handed = flowRunner(reviewing, "HANDOFF").state;
  if (handed.flow !== "handedOff") {
    findings.add("invariant-violation INV-003 handoff-from-reviewing");
  }
  const clearInHanded = sendBoard(handed, { type: "SET_TYPE", typePicked: false });
  if (clearInHanded.taken || clearInHanded.state.flow !== "handedOff") {
    findings.add("dropped-guard mayWriteType:noClear INV-005 handedOff");
  }

  const reset = flowRunner(handed, "RESET").state;
  if (reset.flow !== "composing") {
    findings.add("invariant-violation INV-004 reset-target");
  }
  if (
    reset.type !== handed.type ||
    JSON.stringify(reset.answers) !== JSON.stringify(handed.answers) ||
    JSON.stringify(reset.words) !== JSON.stringify(handed.words) ||
    JSON.stringify(reset.decisions) !== JSON.stringify(handed.decisions)
  ) {
    findings.add("reset-drops-choices INV-004 #39");
  }

  const asked = sendBoard(empty, { type: "ASK_HELP" }).state;
  const dismissed = sendBoard(asked, { type: "DISMISS" }).state;
  if (asked.assist !== "asking" || dismissed.assist !== "idle") {
    findings.add("invariant-violation INV-013 assist-ask-dismiss");
  }
}

function checkSnapshotParity(graph, snapshot, findings) {
  if (!snapshot) return;
  const delta = diffGraph(snapshot, graph);
  if (!delta.changed) return;
  const summary = formatGraphDiff(delta).join(", ");
  findings.add(`snapshot-drift ${summary || "metadata-changed"} (run pnpm run liturgy:snapshot)`);
}

export function checkLiturgy({ machineJson, graph, oracle, snapshot = null, flowRunner = applyFlow }) {
  const findingsSet = new Set();
  checkDuplicateEvents(machineJson, findingsSet);
  checkReachability(machineJson, graph, oracle, findingsSet);
  checkDeadEnds(machineJson, graph, findingsSet);
  checkOracleParity(graph, oracle, findingsSet);
  checkGuards(graph, oracle, findingsSet);
  checkSnapshotParity(graph, snapshot, findingsSet);
  checkBehavioralInvariants(flowRunner, findingsSet);
  const findings = [...findingsSet].sort((a, b) => a.localeCompare(b));
  return {
    id: oracle.id,
    states: graph.states.length,
    transitions: graph.transitions.length,
    guards: oracle.guards.length,
    invariants: oracle.invariants.length,
    findings,
  };
}

function buildSeededFaults(baseMachineJson, baseGraph) {
  return [
    {
      name: "reset-drops-choices",
      expectPrefix: "reset-drops-choices",
      run(oracle) {
        const buggyFlow = (state, event) => {
          const result = applyFlow(state, event);
          if (event === "RESET" && state.flow === "handedOff") {
            return { state: { ...result.state, answers: {}, type: undefined } };
          }
          return result;
        };
        return checkLiturgy({
          machineJson: clone(baseMachineJson),
          graph: clone(baseGraph),
          oracle,
          flowRunner: buggyFlow,
        });
      },
    },
    {
      name: "drop-transition",
      expectPrefix: "missing-transition",
      run(oracle) {
        const machineJson = clone(baseMachineJson);
        delete machineJson.states.flow.states.reviewing.on.HANDOFF;
        const graph = clone(baseGraph);
        graph.transitions = graph.transitions.filter(
          (t) => !(t.from === "reviewing|idle|true" && t.event === "HANDOFF"),
        );
        return checkLiturgy({ machineJson, graph, oracle });
      },
    },
    {
      name: "unreachable-state",
      expectPrefix: "unreachable-state",
      run(oracle) {
        const machineJson = clone(baseMachineJson);
        machineJson.states.flow.states.orphan = { on: { EDIT: { target: "composing" } } };
        return checkLiturgy({ machineJson, graph: clone(baseGraph), oracle });
      },
    },
    {
      name: "dead-end",
      expectPrefix: "dead-end",
      run(oracle) {
        const machineJson = clone(baseMachineJson);
        machineJson.states.flow.states.handedOff.on = {};
        const graph = clone(baseGraph);
        graph.transitions = graph.transitions.filter((t) => t.from !== "handedOff|idle|true");
        return checkLiturgy({ machineJson, graph, oracle });
      },
    },
    {
      name: "duplicate-event",
      expectPrefix: "duplicate-event",
      run(oracle) {
        const machineJson = clone(baseMachineJson);
        machineJson.states.flow.states.reviewing.on.EDIT = [{ target: "composing" }, { target: "handedOff" }];
        return checkLiturgy({ machineJson, graph: clone(baseGraph), oracle });
      },
    },
    {
      name: "wrong-target",
      expectPrefix: "wrong-target",
      run(oracle) {
        const graph = clone(baseGraph);
        for (const t of graph.transitions) {
          if (t.from === "composing|idle|true" && t.event === "REVIEW") {
            t.to = "handedOff|idle|true";
          }
        }
        return checkLiturgy({ machineJson: clone(baseMachineJson), graph, oracle });
      },
    },
    {
      name: "dropped-guard",
      expectPrefix: "dropped-guard",
      run(oracle) {
        const graph = clone(baseGraph);
        for (const t of graph.transitions) {
          if (t.from === "composing|idle|false" && t.event === "REVIEW") {
            t.to = "reviewing|idle|false";
          }
        }
        graph.states = [...new Set([...graph.states, "reviewing|idle|false"])].sort();
        return checkLiturgy({ machineJson: clone(baseMachineJson), graph, oracle });
      },
    },
    {
      name: "snapshot-drift",
      expectPrefix: "snapshot-drift",
      run(oracle, snapshot) {
        const drifted = clone(snapshot);
        drifted.transitions = drifted.transitions.slice(1);
        return checkLiturgy({
          machineJson: clone(baseMachineJson),
          graph: clone(baseGraph),
          oracle,
          snapshot: drifted,
        });
      },
    },
  ];
}

const intent = JSON.parse(readFileSync(resolve(root, "docs/liturgy/board-intent.json"), "utf8"));
const oracle = compileIntentOracle(intent);
const snapshot = JSON.parse(readFileSync(resolve(root, "docs/liturgy/board-graph.snapshot.json"), "utf8"));
const machineJson = machineToJSON(boardMachine);
const graphA = buildBoardGraphExport();
const graphB = buildBoardGraphExport();
const serializedA = serializeGraphExport(graphA);
const serializedB = serializeGraphExport(graphB);

const reportA = checkLiturgy({ machineJson, graph: graphA, oracle, snapshot });
const reportB = checkLiturgy({ machineJson, graph: graphB, oracle, snapshot });
const reportTextA = `${JSON.stringify(reportA)}\n`;
const reportTextB = `${JSON.stringify(reportB)}\n`;

const deterministic = serializedA === serializedB && reportTextA === reportTextB;
const faults = buildSeededFaults(machineJson, graphA);
const faultResults = faults.map((fault) => {
  const res = fault.run(oracle, snapshot);
  const caught = res.findings.some((finding) => finding.startsWith(fault.expectPrefix));
  return { name: fault.name, expectPrefix: fault.expectPrefix, caught, findings: res.findings };
});

const failed = [];
if (reportA.findings.length > 0) {
  failed.push(`live check reported ${reportA.findings.length} finding(s): ${reportA.findings.join("; ")}`);
}
if (!deterministic) {
  failed.push("determinism check failed: repeated runs differed");
}
for (const fr of faultResults) {
  if (!fr.caught) {
    failed.push(`seeded fault '${fr.name}' was NOT caught with prefix '${fr.expectPrefix}'`);
  }
}

console.log(
  `liturgy oracle=${oracle.id} states=${reportA.states} transitions=${reportA.transitions} guards=${reportA.guards} invariants=${reportA.invariants} findings=${reportA.findings.length} deterministic=${deterministic} graph_bytes=${serializedA.length}`,
);
for (const fr of faultResults) {
  console.log(`liturgy fault ${fr.name} caught=${fr.caught} expect=${fr.expectPrefix} hits=${fr.findings.length}`);
}

if (failed.length > 0) {
  for (const line of failed) console.error(line);
  process.exit(1);
}
console.log(`liturgy passed (${faultResults.length}/${faultResults.length} seeded faults caught, 0 findings on main)`);
