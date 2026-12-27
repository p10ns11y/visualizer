import fc from "fast-check";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { dockRoute } from "./layer-router";
import { forgetRunnerLink, getRunnerLink, publishRunnerLink } from "./runner-link";

afterEach(() => forgetRunnerLink());

/** What a Local agent panel can publish while it is not connected: mounting, offline, choosing, or ended. */
const disconnected = fc.record({
  connected: fc.constant(false),
  label: fc.constantFrom("", "Grok", "Claude Agent", "Gemini"),
  working: fc.boolean(),
  ended: fc.boolean(),
});

/** Closing the panel publishes nothing; reopening it publishes one or more disconnected values. */
const panelLife = fc.array(fc.oneof(fc.constant("close" as const), disconnected), { maxLength: 24 });

const freeText = fc.string({ minLength: 1 }).filter((t) => t.trim() !== "" && !/^note\b/i.test(t.trim()));

describe("runner link after a session ended", () => {
  it("keeps ended when a reopened panel first says not connected", () => {
    publishRunnerLink({ connected: true, label: "Grok" });
    publishRunnerLink({ connected: false, label: "Grok", ended: true });
    publishRunnerLink({ connected: false, label: "Grok", working: false, ended: false });
    expect(getRunnerLink()).toEqual({ connected: false, label: "Grok", working: false, ended: true });
  });

  it("clears ended on a new connection, and Disconnect from there leaves the board", () => {
    publishRunnerLink({ connected: false, label: "Grok", ended: true });
    publishRunnerLink({ connected: true, label: "Grok" });
    expect(getRunnerLink().ended).toBe(false);
    publishRunnerLink({ connected: false, label: "Grok" });
    expect(getRunnerLink()).toEqual({ connected: false, label: "", working: false, ended: false });
  });

  // Property: once a session ended, no sequence of panel closes and reopens routes free dock text to a
  // board note. Only a new connection changes the route, and then it goes to the agent.
  it("property: closing and reopening Local agent never turns free dock text into a board note", () => {
    fc.assert(
      fc.property(panelLife, freeText, fc.boolean(), (life, text, reconnect) => {
        forgetRunnerLink();
        publishRunnerLink({ connected: true, label: "Grok" });
        publishRunnerLink({ connected: false, label: "Grok", ended: true });
        for (const step of life) {
          if (step !== "close") publishRunnerLink(step);
          const link = getRunnerLink();
          expect(link.ended).toBe(true);
          expect(dockRoute(text, { ...link, command: false, routed: false })).toBe("ended");
        }
        if (reconnect) {
          publishRunnerLink({ connected: true, label: "Grok" });
          expect(dockRoute(text, { ...getRunnerLink(), command: false, routed: false })).toBe("agent");
        }
      }),
    );
  });
});
