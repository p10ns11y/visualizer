import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { RunnerPanel } from "./RunnerPanel";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("RunnerPanel handoff seam", () => {
  it("leaves handoff sending out of the Agent connect sidebar", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => ({ agents: ["grok"], harnesses: [] }) })),
    );
    vi.stubGlobal(
      "EventSource",
      class {
        close() {}
      },
    );
    render(<RunnerPanel handoff='{"template":"website"}' images={[{ mimeType: "image/png", data: "abc" }]} />);
    expect(await screen.findByRole("button", { name: "Connect" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send the handoff" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New session" })).toBeNull();
  });
});
