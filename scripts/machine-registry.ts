import { acpProcessMachine } from "../packages/runner/src/acpProcessMachine.ts";
import { coordinatorMachine } from "../packages/runner/src/coordinatorMachine.ts";
import { journeyMachine } from "../packages/runner/src/journey/journeyMachine.ts";
import { boardMachine } from "../packages/sdk/src/machine.ts";
import { boardSessionMachine } from "../apps/web/src/features/board/boardSessionMachine.ts";
import { diagramCanvasMachine } from "../apps/web/src/features/board/diagramCanvasMachine.ts";
import { webMcpAskMachine } from "../apps/web/src/features/board/webMcpAskMachine.ts";
import { workspaceUiMachine } from "../apps/web/src/features/board/workspaceUiMachine.ts";
import { historyLoaderMachine } from "../apps/web/src/archive/history/historyLoaderMachine.ts";
import { runnerPanelMachine } from "../apps/web/src/features/runner/runnerPanelMachine.ts";
import { harnessConnectionMachine } from "../apps/web/src/features/runner/harnessConnectionMachine.ts";
import { voiceDockMachine } from "../apps/web/src/features/voice/voiceDockMachine.ts";
import { workspaceStoreMachine } from "../apps/web/src/features/board/workspaceStoreMachine.ts";
import { designFaceMachine } from "../apps/web/src/features/board/designFaceMachine.ts";
import { openFolderMachine } from "../apps/web/src/flows/openFolderMachine.ts";
import { folderPreviewMachine } from "../apps/web/src/features/folder/folderPreviewMachine.ts";
import { handoffStageMachine } from "../apps/web/src/features/runner/handoffStageMachine.ts";
import { travelMachine } from "../apps/web/src/features/journey/journeyTravelMachine.ts";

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
    id: "journey",
    config: journeyMachine,
    rulesPath: "packages/runner/src/journey/journeyMachine.rules.json",
    testPath: "packages/runner/src/journey/journeyMachine.test.ts",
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
    rulesPath: "apps/web/src/archive/history/historyLoaderMachine.rules.json",
    testPath: "apps/web/src/archive/history/historyLoaderMachine.test.ts",
  },
  {
    id: "runnerPanel",
    config: runnerPanelMachine,
    rulesPath: "apps/web/src/features/runner/runnerPanelMachine.rules.json",
    testPath: "apps/web/src/features/runner/runnerPanelMachine.test.ts",
  },
  {
    id: "harnessConnection",
    config: harnessConnectionMachine,
    rulesPath: "apps/web/src/features/runner/harnessConnectionMachine.rules.json",
    testPath: "apps/web/src/features/runner/harnessConnectionMachine.test.ts",
  },
  {
    id: "webMcpAsk",
    config: webMcpAskMachine,
    rulesPath: "apps/web/src/features/board/webMcpAskMachine.rules.json",
    testPath: "apps/web/src/features/board/webMcpAskMachine.test.ts",
  },
  {
    id: "workspaceUi",
    config: workspaceUiMachine,
    rulesPath: "apps/web/src/features/board/workspaceUiMachine.rules.json",
    testPath: "apps/web/src/features/board/workspaceUiMachine.test.ts",
  },
  {
    id: "diagramCanvas",
    config: diagramCanvasMachine,
    rulesPath: "apps/web/src/features/board/diagramCanvasMachine.rules.json",
    testPath: "apps/web/src/features/board/diagramCanvasMachine.test.ts",
  },
  {
    id: "voiceDock",
    config: voiceDockMachine,
    rulesPath: "apps/web/src/features/voice/voiceDockMachine.rules.json",
    testPath: "apps/web/src/features/voice/voiceDockMachine.test.ts",
  },
  {
    id: "workspaceStore",
    config: workspaceStoreMachine,
    rulesPath: "apps/web/src/features/board/workspaceStoreMachine.rules.json",
    testPath: "apps/web/src/features/board/workspaceStoreMachine.test.ts",
  },
  {
    id: "designFace",
    config: designFaceMachine,
    rulesPath: "apps/web/src/features/board/designFaceMachine.rules.json",
    testPath: "apps/web/src/features/board/designFaceMachine.test.ts",
  },
  {
    id: "openFolder",
    config: openFolderMachine,
    rulesPath: "apps/web/src/flows/openFolderMachine.rules.json",
    testPath: "apps/web/src/flows/openFolderMachine.test.ts",
  },
  {
    id: "folderPreview",
    config: folderPreviewMachine,
    rulesPath: "apps/web/src/features/folder/folderPreviewMachine.rules.json",
    testPath: "apps/web/src/features/folder/folderPreviewMachine.test.ts",
  },
  {
    id: "handoffStage",
    config: handoffStageMachine,
    rulesPath: "apps/web/src/features/runner/handoffStageMachine.rules.json",
    testPath: "apps/web/src/features/runner/handoffStageMachine.test.ts",
  },
  {
    id: "journeyTravel",
    config: travelMachine,
    rulesPath: "apps/web/src/features/journey/journeyTravelMachine.rules.json",
    testPath: "apps/web/src/features/journey/journeyTravelMachine.test.ts",
  },
];
