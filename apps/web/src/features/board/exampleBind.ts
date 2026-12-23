import type { Snapshot } from "@p10ns11y/sdk";
import { WORKED_EXAMPLES, type WorkedExample } from "./catalog";

const SCREEN_FOR_KEY: Record<string, RegExp> = {
  kiln: /(?:^|\/)(?:landing|kiln)\.elyx$/i,
  month: /(?:^|\/)month(?:book)?\.elyx$/i,
  desk: /(?:^|\/)desk(?:line)?\.elyx$/i,
  roof: /(?:^|\/)roof(?:top)?\.elyx$/i,
  turn: /(?:^|\/)turn(?:table)?\.elyx$/i,
  pocket: /(?:^|\/)pocket\.elyx$/i,
};

const ideaOf = (text: string) => text.replace(/\s+/g, " ").trim();

export function workedExampleForBoard(
  state: Pick<Snapshot, "text" | "type" | "exampleKey">,
): WorkedExample | undefined {
  if (state.exampleKey) {
    const byKey = WORKED_EXAMPLES.find((example) => example.key === state.exampleKey);
    if (byKey) return byKey;
  }
  const idea = ideaOf(state.text);
  if (idea) {
    const byIdea = WORKED_EXAMPLES.find((example) => ideaOf(example.idea) === idea);
    if (byIdea) return byIdea;
  }
  return undefined;
}

export function exampleKeyForBoard(state: Pick<Snapshot, "text" | "type" | "exampleKey">): string | undefined {
  return workedExampleForBoard(state)?.key;
}

export function elyxScreenForBoard(
  files: readonly string[],
  state: Pick<Snapshot, "text" | "type" | "exampleKey">,
): string {
  const key = exampleKeyForBoard(state);
  if (key) {
    const match = SCREEN_FOR_KEY[key];
    return (match ? files.find((file) => match.test(file)) : undefined) ?? "";
  }
  return (
    files.find((file) => /\/screens\/.*landing/i.test(file)) ??
    files.find((file) => /\/screens\//i.test(file)) ??
    files.find((file) => /(?:^|\/)(?:index|app)\.elyx$/i.test(file)) ??
    ""
  );
}

export function examplePreviewPath(state: Pick<Snapshot, "text" | "type" | "exampleKey">): string | undefined {
  const key = exampleKeyForBoard(state);
  return key ? `/runner/examples/${key}` : undefined;
}

export function keepChosenElyxFile(
  chosen: string,
  files: readonly string[],
  state: Pick<Snapshot, "text" | "type" | "exampleKey">,
): string {
  if (chosen && files.includes(chosen)) return chosen;
  return elyxScreenForBoard(files, state);
}

export function withExampleKey(snapshot: Snapshot): Snapshot {
  if (snapshot.exampleKey) return snapshot;
  const key = exampleKeyForBoard(snapshot);
  return key ? { ...snapshot, exampleKey: key } : snapshot;
}
