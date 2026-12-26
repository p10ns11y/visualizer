import { describe, expect, it, vi } from "vite-plus/test";
import { activeMicSessionCount, registerMicSession, stopAllMicSessions, stopOtherMicSessions } from "./mic-session";

describe("mic-session", () => {
  it("stops every registered session and can spare the caller", () => {
    const dock = vi.fn();
    const commands = vi.fn();
    const unregisterDock = registerMicSession(dock);
    const unregisterCommands = registerMicSession(commands);

    stopOtherMicSessions(dock);
    expect(dock).not.toHaveBeenCalled();
    expect(commands).toHaveBeenCalledTimes(1);

    stopAllMicSessions();
    expect(dock).toHaveBeenCalledTimes(1);
    expect(commands).toHaveBeenCalledTimes(2);

    unregisterDock();
    unregisterCommands();
    expect(activeMicSessionCount()).toBe(0);
  });
});
