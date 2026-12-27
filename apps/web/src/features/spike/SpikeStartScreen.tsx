import {
  ArrowRightIcon,
  CheckCircle2Icon,
  FolderOpenIcon,
  LayersIcon,
  MicIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from "lucide-react";
import { useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  GhostPromptInput,
  MagnetChips,
  MonoLabel,
  OnboardingChecklist,
  SiAutofillField,
  StatusDot,
  toast,
} from "@/ui";
import { GHOST_SUGGESTIONS, WORKED_STARTER_CHIPS } from "./spikeFixtures";
import { openOrCreateExample, submitCustomPrompt, updateSpike, useSpikeStore } from "./spikeStore";

export function SpikeStartScreen() {
  const store = useSpikeStore();
  const [draft, setDraft] = useState("");
  const [stackField, setStackField] = useState("React 19 + XState v6 + A2UI static HTML mock");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const latest = store.projects[0];
  const hasPrompt = draft.trim().length > 0;

  return (
    <main
      data-slot="primary-content"
      className="relative flex min-h-0 flex-1 flex-col items-center overflow-x-hidden overflow-y-auto px-3 py-6 sm:py-10"
    >
      <div className="flex w-full max-w-3xl flex-col items-center gap-6">
        <div className="grid gap-2 text-center">
          <div className="mx-auto flex flex-wrap items-center justify-center gap-2">
            <Badge variant="outline" className="gap-1.5 font-mono text-[10px]">
              <StatusDot tone="online" />
              <span>Preflight parity: 6/6 worked screens &amp; previews ready</span>
            </Badge>
            <Badge variant="secondary" className="gap-1 font-mono text-[10px]">
              <ShieldCheckIcon className="size-3 text-primary" aria-hidden="true" />
              <span>Sandbox locked to install dir</span>
            </Badge>
          </div>
          <h1 className="type-display text-3xl text-balance sm:text-4xl">What are you making?</h1>
          <p className="mx-auto max-w-xl text-sm text-muted-foreground">
            Describe your idea in one sentence, start from a worked example, or connect a local folder on disk. Your
            exact prompt stays pinned across every step.
          </p>
        </div>

        <div className="flex w-full max-w-2xl flex-col gap-3">
          <GhostPromptInput
            value={draft}
            onChange={setDraft}
            onSubmit={submitCustomPrompt}
            suggestions={GHOST_SUGGESTIONS}
            placeholder="Try typing: a bakery order web app…"
            submitLabel="Start workspace"
            leading={
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Start hands-off voice"
                onClick={() => updateSpike((cur) => ({ ...cur, voiceCallOpen: true }))}
                className="shrink-0 rounded-xl"
              >
                <MicIcon className="size-4 text-primary" aria-hidden="true" />
              </Button>
            }
          />

          <div className="flex flex-wrap items-center justify-center gap-2">
            <MagnetChips
              items={WORKED_STARTER_CHIPS}
              ariaLabel="Worked examples and starter journeys"
              onSelect={(item) => {
                openOrCreateExample(
                  item.id,
                  item.label,
                  item.id === "bakery" ? "a bakery order web app" : item.label,
                  item.gem ?? "aquamarine",
                );
                toast.success(`Opened ${item.label}`);
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => updateSpike((cur) => ({ ...cur, importWizardOpen: true }))}
            >
              <FolderOpenIcon className="size-3.5" aria-hidden="true" />
              <span>Open folder</span>
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {latest ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-gem={latest.gem}
                className="gem-halo rounded-full border-gem/45 bg-gem-wash/60 px-3.5"
                onClick={() =>
                  updateSpike((cur) => ({
                    ...cur,
                    view: "workspace",
                    activeProjectId: latest.id,
                    pinnedPrompt: latest.prompt,
                  }))
                }
              >
                <span className="size-2 rounded-full bg-gem" aria-hidden="true" />
                <MonoLabel as="span">Continue</MonoLabel>
                <span className="max-w-52 truncate font-medium text-foreground">{latest.title}</span>
                <ArrowRightIcon className="size-3.5" aria-hidden="true" />
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
            >
              <SparklesIcon className="size-3.5 text-primary" aria-hidden="true" />
              <span>{showAdvanced ? "Hide progressive options" : "SI autofill & folder details"}</span>
            </Button>
          </div>
        </div>

        {hasPrompt || showAdvanced ? (
          <div className="grid w-full max-w-2xl gap-3 sm:grid-cols-2">
            <SiAutofillField
              label="Inferred stack & mock strategy"
              value={stackField}
              suggestion="Text spec default + Static HTML mock in Canvas (images only for visual assets)"
              rationale="Lowest-cost mock rule (ISS-120): validates layout & flow before code generation."
              onChange={setStackField}
            />
            <Card className="border-border/85 bg-card/90 shadow-none">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-1.5 text-xs">
                  <FolderOpenIcon className="size-3.5 text-primary" aria-hidden="true" />
                  <span>Where your workspace lives on disk</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="grid gap-2 text-xs text-muted-foreground">
                <p>
                  Every project saves inside Visualizer&apos;s sandboxed workspace folder as plain JSON, SVG, and{" "}
                  <code className="font-mono">.elyx</code> files. Opening a local folder never runs scripts until you
                  explicitly click Preview.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  className="w-fit"
                  onClick={() => updateSpike((cur) => ({ ...cur, importWizardOpen: true }))}
                >
                  Inspect folder import wizard
                </Button>
              </CardContent>
            </Card>
          </div>
        ) : null}

        <div className="grid w-full max-w-2xl gap-3 sm:grid-cols-2">
          <OnboardingChecklist
            title="First-run workspace checklist"
            items={[
              {
                id: "chk-prompt",
                label: "Pin an idea ('a bakery order web app')",
                done: store.projects.length > 0,
                onRun: () => openOrCreateExample("bakery", "a bakery order web app", "a bakery order web app", "topaz"),
              },
              {
                id: "chk-agent",
                label: "Inspect ACP spawn command & decision layer",
                done: store.harnesses.some((h) => h.connection === "connected"),
                onRun: () =>
                  updateSpike((cur) => ({
                    ...cur,
                    view: "workspace",
                    activeDrawer: "agent",
                    agentTab: "session",
                  })),
              },
              {
                id: "chk-graph",
                label: "Review SDLC role models & interconnected graph",
                done: false,
                onRun: () =>
                  updateSpike((cur) => ({
                    ...cur,
                    view: "workspace",
                    activeCanvas: "graph",
                  })),
              },
              {
                id: "chk-sandbox",
                label: "Verify non-disableable sandbox & trace waterfall",
                done: true,
                onRun: () =>
                  updateSpike((cur) => ({
                    ...cur,
                    view: "workspace",
                    activeCanvas: "memory",
                  })),
              },
            ]}
          />

          <Card className="border-dashed border-border bg-card/75 shadow-none">
            <Empty className="border-0 bg-transparent py-4">
              <EmptyHeader>
                <EmptyTitle className="type-display flex items-center justify-center gap-1.5 text-base">
                  <LayersIcon className="size-4 text-primary" aria-hidden="true" />
                  <span>Three-flow session ready</span>
                </EmptyTitle>
                <EmptyDescription className="text-xs">
                  Switch seamlessly between Local sandbox, Remote workstation, and Cloud delegation with GitHub sync
                  and ⌘K available on every canvas.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => updateSpike((cur) => ({ ...cur, commandMenuOpen: true }))}
                  >
                    Open Command Menu (⌘K)
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() =>
                      updateSpike((cur) => ({
                        ...cur,
                        view: "workspace",
                        activeCanvas: "preview",
                      }))
                    }
                  >
                    <CheckCircle2Icon className="size-3.5 text-primary" aria-hidden="true" />
                    <span>Jump to Live Preview</span>
                  </Button>
                </div>
              </EmptyContent>
            </Empty>
          </Card>
        </div>
      </div>
    </main>
  );
}
