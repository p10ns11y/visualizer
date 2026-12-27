import { z } from "zod";

export const PREVIEW_TIERS = ["example", "repo", "draft", "import", "remote", "still"] as const;
export type PreviewTier = (typeof PREVIEW_TIERS)[number];

export const PREVIEW_TIER_LABEL: Record<PreviewTier, string> = {
  example: "Example",
  repo: "Local app",
  draft: "Draft",
  import: "Imported",
  remote: "Remote",
  still: "Still",
};

const NonEmpty = z.string().trim().min(1).max(2048);
const OptionalLabel = z.string().trim().min(1).max(120).optional();

export const PreviewSourceSchema = z.discriminatedUnion("tier", [
  z.object({ tier: z.literal("example"), path: NonEmpty, label: OptionalLabel }).strict(),
  z.object({ tier: z.literal("repo"), url: NonEmpty, label: OptionalLabel }).strict(),
  z.object({ tier: z.literal("draft"), draftId: NonEmpty, path: NonEmpty.optional(), label: OptionalLabel }).strict(),
  z.object({ tier: z.literal("import"), url: NonEmpty, label: OptionalLabel }).strict(),
  z.object({ tier: z.literal("remote"), url: NonEmpty, label: OptionalLabel }).strict(),
  z.object({ tier: z.literal("still"), url: NonEmpty, label: OptionalLabel }).strict(),
]);

export type PreviewSource = z.infer<typeof PreviewSourceSchema>;

export type RepoTargetFact = {
  url: string;
  reachable: boolean;
  label?: string;
};

export type TierFacts = {
  repoTarget?: RepoTargetFact | null;
  draftId?: string | null;
  draftPath?: string | null;
  examplePath?: string | null;
  remoteOptIn: boolean;
  nodePresent: boolean;
  offline: boolean;
  remoteUrl?: string | null;
};

function trimmed(value: string | null | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const next = value.trim();
  return next.length > 0 ? next : undefined;
}

export function selectPreviewSource(facts: TierFacts): PreviewSource | undefined {
  const repoUrl = facts.repoTarget?.reachable === true ? trimmed(facts.repoTarget.url) : undefined;
  if (repoUrl) {
    const label = trimmed(facts.repoTarget?.label);
    return label ? { tier: "repo", url: repoUrl, label } : { tier: "repo", url: repoUrl };
  }

  const draftId = trimmed(facts.draftId);
  if (draftId) {
    const path = trimmed(facts.draftPath);
    return path ? { tier: "draft", draftId, path } : { tier: "draft", draftId };
  }

  const examplePath = trimmed(facts.examplePath);
  if (examplePath) {
    return { tier: "example", path: examplePath };
  }

  if (facts.remoteOptIn === true && !facts.nodePresent && !facts.offline) {
    const url = trimmed(facts.remoteUrl) ?? "remote://preview";
    return { tier: "remote", url };
  }

  return undefined;
}

export function previewSourceAddress(source: PreviewSource): string {
  switch (source.tier) {
    case "example":
      return source.path;
    case "draft":
      return source.path ?? `/drafts/${source.draftId}`;
    case "repo":
    case "import":
    case "remote":
    case "still":
      return source.url;
  }
}

export function previewSourceKey(source: PreviewSource): string {
  return `${source.tier}:${previewSourceAddress(source)}`;
}

export function previewFrameTitle(source: PreviewSource, address?: string): string {
  const shown = trimmed(address) ?? previewSourceAddress(source);
  return `Preview: ${PREVIEW_TIER_LABEL[source.tier]}, ${shown}`;
}
