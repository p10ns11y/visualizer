import { acpProcessMachine } from "../packages/runner/src/acpProcessMachine.ts";
import { coordinatorMachine } from "../packages/runner/src/coordinatorMachine.ts";
import { boardMachine } from "../packages/sdk/src/machine.ts";
import { boardSessionMachine } from "../apps/web/src/features/board/boardSessionMachine.ts";
import { webMcpAskMachine } from "../apps/web/src/features/board/webMcpAskMachine.ts";
import { historyLoaderMachine } from "../apps/web/src/features/history/historyLoaderMachine.ts";
import { runnerPanelMachine } from "../apps/web/src/features/runner/runnerPanelMachine.ts";

export type MachineRegistration = {
  id: string;
  config: unknown;
  rulesPath: string;
  testPath: string;
};

export const machineRegistry: MachineRegistration[] = [
  {
    id: "board",
    config: boardMachine,
    rulesPath: "packages/sdk/src/board.rules.json",
    testPath: "packages/sdk/src/board.mbt.test.ts",
  },
  {
    id: "boardSession",
    config: boardSessionMachine,
    rulesPath: "apps/web/src/features/board/boardSessionMachine.rules.json",
    testPath: "apps/web/src/features/board/boardSessionMachine.test.ts",
  },
  {
    id: "coordinator",
    config: coordinatorMachine,
    rulesPath: "packages/runner/src/coordinatorMachine.rules.json",
    testPath: "packages/runner/src/coordinatorMachine.test.ts",
  },
  {
    id: "acpProcess",
    config: acpProcessMachine,
    rulesPath: "packages/runner/src/acpProcessMachine.rules.json",
    testPath: "packages/runner/src/acpProcessMachine.test.ts",
  },
  {
    id: "historyLoader",
    config: historyLoaderMachine,
    rulesPath: "apps/web/src/features/history/historyLoaderMachine.rules.json",
    testPath: "apps/web/src/features/history/historyLoaderMachine.test.ts",
  },
  {
    id: "runnerPanel",
    config: runnerPanelMachine,
    rulesPath: "apps/web/src/features/runner/runnerPanelMachine.rules.json",
    testPath: "apps/web/src/features/runner/runnerPanelMachine.test.ts",
  },
  {
    id: "webMcpAsk",
    config: webMcpAskMachine,
    rulesPath: "apps/web/src/features/board/webMcpAskMachine.rules.json",
    testPath: "apps/web/src/features/board/webMcpAskMachine.test.ts",
  },
];
