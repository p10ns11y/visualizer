import * as S from "@p10ns11y/sdk";
import { useEffect, useRef, useState, type RefObject } from "react";
import * as C from "@/features/board/catalog";
import { withExampleKey } from "@/features/board/exampleBind";
import type { BoardState } from "@/features/board";
import { findWorkedExampleProject } from "@/lib/boardPersistence";
import { getJourneySnapshot, mutateJourney, startJourney } from "@/lib/journeyClient";
import type { Project } from "@/lib/storage";

const noEx = (s: S.Snapshot): S.Snapshot => ({ ...s, items: s.items.filter((i) => !i.id.startsWith("ex-")) });

export type StartScreenFlow = {
  capabilities: S.SurfaceCapabilities;
  latestSession: Project | undefined;
  typesRef: RefObject<HTMLElement | null>;
  awaitingPick: boolean;
  advanceIdea: (text: string) => void;
  pickTemplate: (type: S.AppType, by: S.Actor) => void;
  pickBoilerplate: (name: string) => void;
  pickWorkedExample: (type: S.AppType) => void;
};

export function useStartScreenFlow(board: BoardState, role: S.DeviceRole): StartScreenFlow {
  const { state, commit, setStatus } = board;
  const typesRef = useRef<HTMLElement>(null);
  const [awaitingPick, setAwaitingPick] = useState(() => !state.type && Boolean(state.text.trim()));
  const capabilities = S.capabilitiesFor({
    role,
    width: typeof window === "undefined" ? undefined : window.innerWidth,
  });
  const latestSession = [...board.projects].sort((a, b) => b.updatedAt - a.updatedAt)[0];

  const focusType = (text: string) => {
    const label = S.TYPE_LABEL[S.orderedTypes(text)[0] ?? "website"];
    const cards = [...(typesRef.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];
    (cards.find((n) => n.textContent?.includes(label)) ?? cards[0])?.focus();
  };

  useEffect(() => {
    if (!awaitingPick) return;
    const frame = requestAnimationFrame(() => {
      typesRef.current?.querySelector<HTMLElement>("h2")?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [awaitingPick]);

  function enterSystemDiagram(nextState: S.Snapshot, promptText: string, appType: S.AppType) {
    const spec = S.proposeDiagramFromPrompt(promptText, appType);
    board.setDiagramSpec("system", spec);
    board.setCanvasMode("system", "view");
    commit({ state: { ...withExampleKey(nextState), activeSheet: "system" } });
  }

  function advanceIdea(text: string) {
    const trimmed = text.replace(/\s+/g, " ").trim();
    if (state.type) {
      if (trimmed) {
        commit(S.applyPrompt(state, text));
        if (getJourneySnapshot().journey) {
          void mutateJourney({ promptEdit: trimmed }).then((updated) => {
            if (updated) {
              board.setDiagramSpec("system", updated.architecture);
              board.setStatus(`Applied edit to live app (Rev ${updated.revision}).`);
            }
          });
        }
      }
      document.querySelector<HTMLElement>(".sidebar .choice, .sidebar .actions .primary")?.focus();
      return;
    }
    if (!trimmed) {
      const cards = [...(typesRef.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];
      if (cards.length > 0) return focusType("");
      document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Describe the idea"]')?.focus();
      return;
    }
    const known = C.exampleMatchingPrompt(trimmed);
    const prompted = S.applyPrompt(state, text);
    if (known) {
      if (!capabilities.canEnterWorkspace) {
        commit(prompted);
        setStatus("Saved on this device. Open on desktop to enter the workspace.");
        return;
      }
      const applied = C.applyWorkedExample(prompted.state, known.type);
      if (applied.error) return commit(applied);
      const keyed = withExampleKey(applied.state);
      const existing = findWorkedExampleProject(board.projects, keyed);
      if (existing) {
        board.openProject(existing);
        return;
      }
      return enterSystemDiagram(keyed, known.idea, known.type);
    }
    // Vision 270: start immediately from one prompt with zero upfront questionnaire.
    const plan = S.predictBoardAnswers(prompted.state);
    const inferredType: S.AppType = S.isAppType(plan.type.choice) ? plan.type.choice : "webApp";
    const picked = S.applyPick(prompted.state, inferredType, "human");
    const domain = S.buildDomainSpecFromPrompt(trimmed);
    const unknowns = S.buildInitialUnknowns(domain, trimmed);
    const arch = S.proposeJourneyArchitecture(domain, unknowns, "editorial-counter");
    board.setDiagramSpec("system", arch);
    board.setDesignFace("preview");
    setAwaitingPick(false);
    commit({
      state: {
        ...picked.state,
        activeSheet: "app",
        diagramSpecs: { ...picked.state.diagramSpecs, system: arch },
      },
    });
    setStatus(`Starting "${domain.title}" — scaffolding live app and artifacts…`);
    void startJourney(trimmed).then((started) => {
      if (started) {
        board.setDiagramSpec("system", started.architecture);
        if (started.app.status === "running") {
          board.setDesignFace("preview");
          board.setStatus(`Live app running at ${started.app.url} (${started.siLabel}).`);
        }
      }
    });
  }

  function pickTemplate(type: S.AppType, by: S.Actor) {
    const fresh = !state.type;
    commit(S.applyPick(state, type, by));
    setAwaitingPick(false);
    if (fresh) board.setDiagramSpec("system", S.proposeDiagramFromPrompt(state.text, type));
    if (fresh && by === "human") requestAnimationFrame(() => board.openQuestions());
  }

  function pickBoilerplate(name: string) {
    if (!capabilities.canEnterWorkspace) return;
    commit(C.applyInfra(noEx(state), name));
  }

  function pickWorkedExample(type: S.AppType) {
    if (!capabilities.canEnterWorkspace) return;
    const applied = C.applyWorkedExample(state, type);
    if (applied.error) return commit(applied);
    const keyed = withExampleKey(applied.state);
    const existing = findWorkedExampleProject(board.projects, keyed);
    if (existing) {
      board.openProject(existing);
      board.setDesignFace("preview");
      return;
    }
    board.setDesignFace("preview");
    enterSystemDiagram(keyed, keyed.text, type);
  }

  return {
    capabilities,
    latestSession,
    typesRef,
    awaitingPick,
    advanceIdea,
    pickTemplate,
    pickBoilerplate,
    pickWorkedExample,
  };
}
