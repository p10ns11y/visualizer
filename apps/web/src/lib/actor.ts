import { createActor, type Actor, type AnyStateMachine } from "xstate";
import { useEffect, useRef, type RefObject } from "react";

function startMachine<T extends AnyStateMachine>(machine: T): Actor<T> {
  return createActor(machine as AnyStateMachine).start() as Actor<T>;
}

function stopped(actor: Actor<AnyStateMachine>): boolean {
  return (actor.getSnapshot() as { status: string }).status === "stopped";
}

export function useMachineActor<T extends AnyStateMachine>(machine: T): RefObject<Actor<T>> {
  const ref = useRef<Actor<T> | null>(null);
  if (ref.current === null || stopped(ref.current as Actor<AnyStateMachine>)) {
    ref.current = startMachine(machine);
  }
  useEffect(() => {
    if (ref.current === null || stopped(ref.current as Actor<AnyStateMachine>)) {
      ref.current = startMachine(machine);
    }
    const actor = ref.current;
    return () => {
      actor.stop();
    };
  }, [machine]);
  return ref as RefObject<Actor<T>>;
}
