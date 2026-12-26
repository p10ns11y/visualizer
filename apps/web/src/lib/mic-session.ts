type Stopper = () => void;

const sessions = new Set<Stopper>();

export function registerMicSession(stop: Stopper): () => void {
  sessions.add(stop);
  return () => {
    sessions.delete(stop);
  };
}

export function stopOtherMicSessions(except?: Stopper): void {
  const pending = Array.from(sessions);
  for (const stop of pending) {
    if (stop !== except) stop();
  }
}

export function stopAllMicSessions(): void {
  const pending = Array.from(sessions);
  for (const stop of pending) stop();
}

export function activeMicSessionCount(): number {
  return sessions.size;
}
