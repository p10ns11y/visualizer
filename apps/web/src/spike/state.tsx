/**
 * One in-memory store for the prototype. Multi-state flows use explicit unions
 * (connection, handoff stage, voice, preview) instead of loose booleans.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CommentNote, SaveStateValue, ToastNote } from "@/ui";
import { CROSSINGS, HARNESSES, SEED_COMMENTS, type Crossing, type Harness, type ReviewRole, type SessionFlow, type ViewId } from "./fixtures";

export type Surface = "desktop" | "tablet" | "mobile";
export type Connection = "idle" | "connecting" | "connected" | "failed";
export type HandoffStage = "none" | "staged" | "sent" | "accepted";
export type Voice = "idle" | "listening" | "call";
export type OpsSection = "roadmap" | "security" | "provenance" | "install" | "product" | "enhancer";
export type AgentTab = "chat" | "lanes" | "terminal" | "wait";

export type ChatItem =
  | { id: string; kind: "you"; text: string }
  | { id: string; kind: "agent"; text: string }
  | { id: string; kind: "thinking"; busy: boolean; seconds: number; steps: string[] }
  | { id: string; kind: "tool"; name: string; status: "running" | "done" | "failed" | "waiting"; summary: string; input?: string; output?: string }
  | { id: string; kind: "permission"; crossing: string; decided?: string }
  | { id: string; kind: "approval"; title: string; decided?: "approved" | "denied" | null }
  | { id: string; kind: "surface"; question: string; picked?: string | null };

const COMMENTS_KEY = "spike.comments.v1";

function loadComments(): CommentNote[] {
  try {
    const raw = localStorage.getItem(COMMENTS_KEY);
    if (raw) return JSON.parse(raw) as CommentNote[];
  } catch {
    /* fall through */
  }
  return SEED_COMMENTS;
}

function useSpikeStore() {
  const [view, setView] = useState<ViewId>("start");
  const [surface, setSurfaceRaw] = useState<Surface>(() => (typeof window !== "undefined" && window.innerWidth < 640 ? "mobile" : "desktop"));
  const [flow, setFlow] = useState<SessionFlow>("local");
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const [prompt, setPrompt] = useState("");
  const [started, setStarted] = useState(false);
  const [harness, setHarness] = useState<Harness["id"]>("grok");
  const [connection, setConnection] = useState<Connection>("idle");
  const [attempts, setAttempts] = useState(0);
  const [handoff, setHandoff] = useState<HandoffStage>("none");
  const [chat, setChat] = useState<ChatItem[]>([]);
  const [working, setWorking] = useState(false);
  const [comments, setComments] = useState<CommentNote[]>(loadComments);
  const [reviewRole, setReviewRole] = useState<ReviewRole | "All">("All");
  const [crossings, setCrossings] = useState<Crossing[]>(CROSSINGS);
  const [toasts, setToasts] = useState<ToastNote[]>([]);
  const [save, setSave] = useState<SaveStateValue>("saved");
  const [savedAt, setSavedAt] = useState("09:14");
  const [agentOpen, setAgentOpen] = useState(true);
  const [navW, setNavW] = useState(232);
  const [agentW, setAgentW] = useState(380);
  const [voice, setVoice] = useState<Voice>("idle");
  const [previewRunning, setPreviewRunning] = useState(false);
  const [draft, setDraft] = useState("");
  const [opsSection, setOpsSection] = useState<OpsSection>("roadmap");
  const [agentTab, setAgentTab] = useState<AgentTab>("chat");
  const toastId = useRef(0);
  /** Tablet is pen and voice first: the canvas gets the screen, the agent becomes a drawer you open. */
  const setSurface = useCallback((next: Surface) => {
    setSurfaceRaw(next);
    if (next === "tablet") setAgentOpen(false);
  }, []);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const later = useCallback((ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);

  const notify = useCallback(
    (text: string) => {
      const id = ++toastId.current;
      setToasts((t) => [...t.slice(-2), { id, text }]);
      later(3600, () => setToasts((t) => t.filter((x) => x.id !== id)));
    },
    [later],
  );

  /** Any edit marks the board dirty, then saves after a beat, so the save chip always tells the truth. */
  const touch = useCallback(() => {
    setSave("dirty");
    later(500, () => setSave("saving"));
    later(1200, () => {
      setSave("saved");
      const d = new Date();
      setSavedAt(`${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`);
    });
  }, [later]);

  useEffect(() => {
    try {
      localStorage.setItem(COMMENTS_KEY, JSON.stringify(comments));
    } catch {
      /* private mode */
    }
  }, [comments]);

  const connect = useCallback(() => {
    if (connection === "connected") {
      setConnection("idle");
      setWorking(false);
      notify("Disconnected. Your draft and handoff stay here.");
      return;
    }
    setConnection("connecting");
    const h = HARNESSES.find((x) => x.id === harness);
    // Gemini fails on the first attempt so the Try again path is reachable (#221).
    const fail = harness === "gemini" && attempts === 0;
    setAttempts((n) => n + 1);
    later(1400, () => {
      if (fail) {
        setConnection("failed");
        notify(`${h?.label ?? "Harness"} did not answer the ACP handshake in 1.4 s.`);
        return;
      }
      setConnection("connected");
      setChat((c) =>
        c.length
          ? c
          : [
              { id: "a0", kind: "agent", text: `Connected to ${h?.label ?? "the harness"} over ACP in the ${flow} flow. I can see the bakery prompt and two pinned comments.` },
            ],
      );
      if (handoff === "staged") {
        setHandoff("sent");
        later(900, () => setHandoff("accepted"));
      }
    });
  }, [attempts, connection, flow, handoff, harness, later, notify]);

  const send = useCallback(
    (text: string) => {
      if (connection !== "connected") {
        setAgentOpen(true);
        notify("Connect a harness first. Your draft is kept.");
        return false;
      }
      const n = Date.now();
      setWorking(true);
      setChat((c) => [
        ...c,
        { id: `y${n}`, kind: "you", text },
        { id: `t${n}`, kind: "thinking", busy: true, seconds: 0, steps: ["Read board rules", "Read 2 pinned comments", "Pick one next step"] },
      ]);
      later(1500, () =>
        setChat((c) => [
          ...c.map((x) => (x.id === `t${n}` && x.kind === "thinking" ? { ...x, busy: false, seconds: 2 } : x)),
          {
            id: `k${n}`,
            kind: "tool",
            name: "write_file",
            status: "done",
            summary: "mock/menu.html",
            input: '{ "path": "mock/menu.html", "bytes": 3140 }',
            output: "ok · inside sandbox",
          },
          { id: `p${n}`, kind: "permission", crossing: "x2" },
          { id: `s${n}`, kind: "surface", question: "Which pickup window should the first screen show?", picked: null },
        ]),
      );
      later(1700, () => {
        setWorking(false);
        touch();
      });
      return true;
    },
    [connection, later, notify, touch],
  );

  const stop = useCallback(() => {
    setWorking(false);
    setChat((c) => [...c.map((x) => (x.kind === "thinking" && x.busy ? { ...x, busy: false } : x)), { id: `stop${Date.now()}`, kind: "agent", text: "Stopped. Nothing past the last checkpoint was written." }]);
  }, []);

  const decideCrossing = useCallback(
    (id: string, state: Crossing["state"], by: string) => {
      setCrossings((xs) => xs.map((x) => (x.id === id ? { ...x, state, by } : x)));
      setChat((c) => c.map((x) => (x.kind === "permission" && x.crossing === id ? { ...x, decided: state } : x)));
      notify(state === "allowed" ? "Crossing allowed and written to the trace." : "Crossing denied and written to the trace.");
    },
    [notify],
  );

  return {
    view,
    setView,
    surface,
    setSurface,
    flow,
    setFlow,
    dark,
    setDark,
    prompt,
    setPrompt,
    started,
    setStarted,
    harness,
    setHarness,
    connection,
    connect,
    handoff,
    setHandoff,
    chat,
    setChat,
    working,
    send,
    stop,
    comments,
    setComments,
    reviewRole,
    setReviewRole,
    crossings,
    setCrossings,
    decideCrossing,
    toasts,
    setToasts,
    notify,
    save,
    savedAt,
    touch,
    agentOpen,
    setAgentOpen,
    navW,
    setNavW,
    agentW,
    setAgentW,
    voice,
    setVoice,
    previewRunning,
    setPreviewRunning,
    draft,
    setDraft,
    opsSection,
    setOpsSection,
    agentTab,
    setAgentTab,
    later,
  };
}

export type SpikeStore = ReturnType<typeof useSpikeStore>;

const Ctx = createContext<SpikeStore | null>(null);

export function SpikeProvider({ children }: { children: ReactNode }) {
  const store = useSpikeStore();
  const value = useMemo(() => store, [store]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSpike(): SpikeStore {
  const s = useContext(Ctx);
  if (!s) throw new Error("useSpike outside SpikeProvider");
  return s;
}
