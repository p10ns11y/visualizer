import * as S from "@p10ns11y/sdk";
import { useRef, type RefObject } from "react";
import * as C from "@/features/board/catalog";
import { withExampleKey } from "@/features/board/exampleBind";
import type { BoardState } from "@/features/board";
import type { Project } from "@/lib/storage";

const noEx = (s: S.Snapshot): S.Snapshot => ({ ...s, items: s.items.filter((i) => !i.id.startsWith("ex-")) });

export type StartScreenFlow = {
  capabilities: S.SurfaceCapabilities;
  latestSession: Project | undefined;
  typesRef: RefObject<HTMLElement | null>;
  advanceIdea: (text: string) => void;
  pickTemplate: (type: S.AppType, by: S.Actor) => void;
  pickBoilerplate: (name: string) => void;
  pickWorkedExample: (type: S.AppType) => void;
};

export function useStartScreenFlow(board: BoardState, role: S.DeviceRole): StartScreenFlow {
  const { state, commit, setStatus } = board;
  const typesRef = useRef<HTMLElement>(null);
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

  function enterSystemDiagram(nextState: S.Snapshot, promptText: string, appType: S.AppType) {
    const spec = S.proposeDiagramFromPrompt(promptText, appType);
    board.setDiagramSpec("system", spec);
    board.setCanvasMode("system", "view");
    commit({ state: { ...withExampleKey(nextState), activeSheet: "system" } });
  }

  function advanceIdea(text: string) {
    const trimmed = text.replace(/\s+/g, " ").trim();
    if (state.type) {
      if (trimmed) commit(S.applyPrompt(state, text));
      document.querySelector<HTMLElement>(".sidebar .choice, .sidebar .actions .primary")?.focus();
      return;
    }
    if (!capabilities.canEnterWorkspace) {
      if (trimmed) {
        commit(S.applyPrompt(state, text));
        setStatus("Saved on this device. Open on desktop to enter the workspace.");
      }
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
      const applied = C.applyWorkedExample(prompted.state, known.type);
      if (applied.error) return commit(applied);
      return enterSystemDiagram(applied.state, known.idea, known.type);
    }
    const cards = [...(typesRef.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];
    if (cards.length === 0) {
      const inferred = S.orderedTypes(trimmed)[0] ?? "webApp";
      const picked = S.applyPick(prompted.state, inferred, "human");
      return enterSystemDiagram(picked.state, trimmed, inferred);
    }
    commit(prompted);
    requestAnimationFrame(() => focusType(trimmed));
  }

  function pickTemplate(type: S.AppType, by: S.Actor) {
    if (!capabilities.canEnterWorkspace) return;
    commit(
      !state.type && (type === "website" || type === "webApp")
        ? C.applyRunnable(noEx(state), type)
        : S.applyPick(state, type, by),
    );
  }

  function pickBoilerplate(name: string) {
    if (!capabilities.canEnterWorkspace) return;
    commit(C.applyInfra(noEx(state), name));
  }

  function pickWorkedExample(type: S.AppType) {
    if (!capabilities.canEnterWorkspace) return;
    const applied = C.applyWorkedExample(state, type);
    if (applied.error) return commit(applied);
    const existing = board.projects.find((project) => project.snapshot.text.trim() === applied.state.text.trim());
    if (existing) board.openProject(existing);
    board.setDesignFace("preview");
    enterSystemDiagram(existing?.snapshot ?? applied.state, (existing?.snapshot ?? applied.state).text, type);
  }

  return {
    capabilities,
    latestSession,
    typesRef,
    advanceIdea,
    pickTemplate,
    pickBoilerplate,
    pickWorkedExample,
  };
}
