import { changePrompt, diffHandoffBundles, handoffPrompt, type HandoffBundle } from "@p10ns11y/sdk";
import { useSyncExternalStore } from "react";
import { createActor, type Actor } from "xstate";
import {
  readStagedHandoff,
  subscribeStagedHandoff,
  writeStagedHandoff,
  type StagedHandoff,
} from "@/lib/workspaceStore";
import { handoffStageMachine, type HandoffStage, type HandoffStageContext } from "./handoffStageMachine";

// The staged-handoff slot (workspaceStore) driven by handoffStageMachine. One actor per tab, restored from the slot.

export type HandoffView = { stage: HandoffStage; context: HandoffStageContext; slot: StagedHandoff | null };

/** What the panel hands in: one prompt to the connected session, and an optional copy into the open folder. */
export type HandoffIo = {
  send: (text: string) => Promise<string>;
  writeFolder?: (body: { bundle: HandoffBundle; change?: unknown }) => Promise<string>;
};

let actor: Actor<typeof handoffStageMachine> | undefined;
let view: HandoffView | undefined;
const listeners = new Set<() => void>();

function restore(): Actor<typeof handoffStageMachine> {
  const next = createActor(handoffStageMachine).start();
  const slot = readStagedHandoff();
  if (slot) {
    next.send({ type: "STAGE", digest: (slot.delivered ?? slot.bundle).digest });
    if (slot.phase === "detached") next.send({ type: "DETACH" });
    if (slot.phase === "delivered") {
      next.send({ type: "DELIVER" });
      next.send({ type: "DELIVERED" });
      // Walk the revision count back up, so the next Update names the revision after it.
      for (let r = 1; r < slot.revision; r += 1) {
        next.send({ type: "UPDATE" });
        next.send({ type: "UPDATED", digest: (slot.delivered ?? slot.bundle).digest });
      }
    }
  }
  return next;
}

function current(): Actor<typeof handoffStageMachine> {
  actor ??= restore();
  return actor;
}

function publish(): void {
  const snap = current().getSnapshot();
  view = { stage: snap.value as HandoffStage, context: snap.context, slot: readStagedHandoff() };
  for (const listener of listeners) listener();
}

function commit(slot: StagedHandoff | null): void {
  writeStagedHandoff(slot);
  publish();
}

function send(event: Parameters<Actor<typeof handoffStageMachine>["send"]>[0]): HandoffStage {
  current().send(event);
  publish();
  return current().getSnapshot().value as HandoffStage;
}

export function getHandoffView(): HandoffView {
  if (!view) {
    const snap = current().getSnapshot();
    view = { stage: snap.value as HandoffStage, context: snap.context, slot: readStagedHandoff() };
  }
  return view;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const off = subscribeStagedHandoff(publish);
  return () => {
    listeners.delete(listener);
    off();
  };
}

export function useStagedHandoff(): HandoffView {
  return useSyncExternalStore(subscribe, getHandoffView, getHandoffView);
}

/**
 * "Start in agent": stages the bundle and attaches it. While a session already holds a handoff the bundle
 * waits as the next Update instead of a second full handoff.
 */
export function stageHandoff(bundle: HandoffBundle): void {
  const slot = readStagedHandoff();
  const stage = send({ type: "STAGE", digest: bundle.digest });
  if (stage === "delivered" && slot) commit({ ...slot, bundle });
  else commit({ phase: "staged", bundle, revision: 0, changes: [] });
}

export function setHandoffAttached(attached: boolean): void {
  const slot = readStagedHandoff();
  const stage = send({ type: attached ? "ATTACH" : "DETACH" });
  if (slot && (stage === "staged" || stage === "detached")) commit({ ...slot, phase: stage });
}

export function clearStagedHandoff(): void {
  send({ type: "CLEAR" });
  commit(null);
}

/** The connected session ended: the next session needs the whole bundle again. */
export function handoffSessionEnded(): void {
  const now = current().getSnapshot().value;
  if (now !== "delivered" && now !== "updating") return;
  const slot = readStagedHandoff();
  const stage = send({ type: "SESSION_ENDED" });
  if (slot && stage === "staged" && slot.phase === "delivered") {
    commit({ phase: "staged", bundle: slot.bundle, revision: 0, changes: [] });
  }
}

/** Sends the attached bundle in full to a freshly connected session. Only runs from `staged`. */
export async function deliverHandoff(io: HandoffIo): Promise<HandoffStage> {
  const slot = readStagedHandoff();
  if (!slot || current().getSnapshot().value !== "staged") return current().getSnapshot().value as HandoffStage;
  send({ type: "DELIVER" });
  const copied = io.writeFolder ? (await io.writeFolder({ bundle: slot.bundle })) === "" : false;
  const error = await io.send(handoffPrompt(slot.bundle, { folderCopy: copied }));
  if (error) {
    return send({ type: "FAILED", error });
  }
  const stage = send({ type: "DELIVERED" });
  commit({ phase: "delivered", bundle: slot.bundle, delivered: slot.bundle, revision: 1, changes: [] });
  return stage;
}

/**
 * Update / change-record: diffs the session's bundle against `fresh` and sends only the revision. Writes the
 * patched bundle and the record into the open folder when there is one.
 */
export async function updateHandoff(fresh: HandoffBundle, io: HandoffIo): Promise<"sent" | "same" | "failed" | "idle"> {
  const slot = readStagedHandoff();
  if (!slot?.delivered || current().getSnapshot().value !== "delivered") return "idle";
  send({ type: "UPDATE" });
  const record = diffHandoffBundles(slot.delivered, fresh, slot.revision + 1);
  if (!record.changes.length) {
    send({ type: "NO_CHANGE" });
    commit({ ...slot, bundle: fresh });
    return "same";
  }
  if (io.writeFolder) await io.writeFolder({ bundle: fresh, change: record });
  const error = await io.send(changePrompt(record));
  if (error) {
    send({ type: "FAILED", error });
    return "failed";
  }
  send({ type: "UPDATED", digest: fresh.digest });
  commit({
    phase: "delivered",
    bundle: fresh,
    delivered: fresh,
    revision: record.revision,
    changes: [...slot.changes, record],
  });
  return "sent";
}

export function resetHandoffStageForTests(): void {
  actor?.stop();
  actor = undefined;
  view = undefined;
  listeners.clear();
}
