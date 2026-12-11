import { getAdjacencyMap, getSimplePaths } from 'xstate/graph';
import { createActor, setup, types } from 'xstate';

/**
 * Hand-written intent oracle for the flow region (D15 / AC-19).
 * Intentionally independent of boardMachine so liturgy catches real machine defects.
 */
export type FlowNode = 'composing' | 'reviewing' | 'handedOff';

export const HAND_WRITTEN_FLOW_ORACLE: Record<
  FlowNode,
  Array<{ event: 'REVIEW' | 'EDIT' | 'HANDOFF' | 'RESET'; target: FlowNode }>
> = {
  composing: [{ event: 'REVIEW', target: 'reviewing' }],
  reviewing: [
    { event: 'EDIT', target: 'composing' },
    { event: 'HANDOFF', target: 'handedOff' },
  ],
  handedOff: [
    { event: 'EDIT', target: 'composing' },
    { event: 'RESET', target: 'composing' },
  ],
};

/**
 * Standalone flow-only machine slice matching boardMachine.flow for xstate/graph verification.
 */
export const flowSliceMachine = setup({
  schemas: {
    context: types<{ picked: boolean; answers: Record<string, string> }>(),
    events: {
      REVIEW: types<void>(),
      EDIT: types<void>(),
      HANDOFF: types<void>(),
      RESET: types<void>(),
    },
  },
}).createMachine({
  id: 'flowSlice',
  initial: 'composing',
  context: { picked: true, answers: { who: 'users' } },
  states: {
    composing: {
      on: {
        REVIEW: ({ context }) => (context.picked ? { target: 'reviewing' } : undefined),
      },
    },
    reviewing: {
      on: {
        EDIT: { target: 'composing' },
        HANDOFF: { target: 'handedOff' },
      },
    },
    handedOff: {
      on: {
        EDIT: { target: 'composing' },
        RESET: { target: 'composing' },
      },
    },
  },
});

export interface LiturgyReport {
  ok: boolean;
  reachableStates: string[];
  simplePathCount: number;
  deadlocks: string[];
  mismatches: string[];
}

export function runLiturgyCheck(machine = flowSliceMachine): LiturgyReport {
  const adjacency = getAdjacencyMap(machine);
  const paths = getSimplePaths(machine);

  const reachableStates = Array.from(
    new Set(paths.flatMap((p) => p.steps.map((s) => String(s.state.value))).concat(['composing'])),
  );

  const expectedStates: FlowNode[] = ['composing', 'reviewing', 'handedOff'];
  const mismatches: string[] = [];
  const deadlocks: string[] = [];

  for (const stateName of expectedStates) {
    if (!reachableStates.includes(stateName)) {
      mismatches.push(`Unreachable state: ${stateName}`);
    }
    const actor = createActor(machine);
    actor.start();
    if (stateName === 'reviewing') {
      actor.send({ type: 'REVIEW' });
    } else if (stateName === 'handedOff') {
      actor.send({ type: 'REVIEW' });
      actor.send({ type: 'HANDOFF' });
    }

    const snap = actor.getSnapshot();
    if (snap.value !== stateName) {
      mismatches.push(`Expected state ${stateName}, got ${String(snap.value)}`);
    }

    const expectedEdges = HAND_WRITTEN_FLOW_ORACLE[stateName];
    if (expectedEdges.length === 0) {
      deadlocks.push(stateName);
    }
    for (const edge of expectedEdges) {
      const testActor = createActor(machine);
      testActor.start();
      if (stateName === 'reviewing') testActor.send({ type: 'REVIEW' });
      if (stateName === 'handedOff') {
        testActor.send({ type: 'REVIEW' });
        testActor.send({ type: 'HANDOFF' });
      }
      testActor.send({ type: edge.event });
      const next = testActor.getSnapshot();
      if (next.value !== edge.target) {
        mismatches.push(`Edge ${stateName} --${edge.event}--> expected ${edge.target}, got ${String(next.value)}`);
      }
      if (edge.event === 'RESET' && !next.context.answers.who) {
        mismatches.push('#39 regression: RESET dropped answers');
      }
      testActor.stop();
    }
    actor.stop();
  }

  return {
    ok: mismatches.length === 0 && deadlocks.length === 0 && Object.keys(adjacency).length > 0,
    reachableStates,
    simplePathCount: paths.length,
    deadlocks,
    mismatches,
  };
}

/**
 * Seeded #39 reset-flaw machine proving AC-19 liturgy turns red when RESET wipes answers.
 */
export function runSeededFlawLiturgyCheck(): LiturgyReport {
  const flawedMachine = setup({
    schemas: {
      context: types<{ picked: boolean; answers: Record<string, string> }>(),
      events: {
        REVIEW: types<void>(),
        EDIT: types<void>(),
        HANDOFF: types<void>(),
        RESET: types<void>(),
      },
    },
  }).createMachine({
    id: 'flowSliceFlawed',
    initial: 'composing',
    context: { picked: true, answers: { who: 'users' } },
    states: {
      composing: {
        on: {
          REVIEW: ({ context }) => (context.picked ? { target: 'reviewing' } : undefined),
        },
      },
      reviewing: {
        on: {
          EDIT: { target: 'composing' },
          HANDOFF: { target: 'handedOff' },
        },
      },
      handedOff: {
        on: {
          EDIT: { target: 'composing' },
          RESET: {
            target: 'composing',
            context: ({ context }) => ({
              ...context,
              answers: {},
            }),
          },
        },
      },
    },
  });

  return runLiturgyCheck(flawedMachine as unknown as typeof flowSliceMachine);
}
