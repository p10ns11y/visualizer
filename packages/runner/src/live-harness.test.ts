import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Runner } from "./runner";
import { createHarness, type HarnessProbe } from "./harness";

const fake = fileURLToPath(new URL("./fake-acp.mjs", import.meta.url));
const claude: HarnessProbe = { machine: "laptop-1", command: (name) => name === "claude" };

async function waitFor(ready: () => boolean): Promise<void> {
  const start = Date.now();
  while (!ready()) {
    if (Date.now() - start > 4_000) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe("live ACP harness", () => {
  it("runs Claude in a scratch folder, waits for Allow, and stores a stub screenshot", async () => {
    const root = mkdtempSync(join(tmpdir(), "visualizer-live-"));
    const runner = new Runner(
      createHarness("claude-agent", claude, {
        agent: { label: "Fake Claude", command: "node", args: [fake] },
        shoot: async (_html, file) => {
          writeFileSync(file, "png");
        },
        runsRoot: root,
        setupTimeoutMs: 3_000,
      }),
      { mode: "supervised" },
    );
    await runner.start();
    const pending = runner.prompt("A job-hunt matcher for Kanithanj");
    await waitFor(() => runner.session.approvals.some((approval) => approval.state === "pending"));
    expect(runner.session.approvals[0]?.state).toBe("pending");
    const body = JSON.stringify(runner.session.surfaces);
    expect(body).toMatch(/\/runner\/shots\/live-.*\/page\.png/);
    expect(body).toMatch(/\/runner\/shots\/live-.*\/map\.png/);
    const log = runner.session.messages.map((message) => message.text).join("\n");
    expect(log).toContain(tmpdir());
    expect(log).not.toContain(process.cwd());
    const requestId = runner.session.approvals[0]?.requestId;
    if (!requestId) throw new Error("missing approval");
    expect(runner.answer(requestId, true)).toBe(true);
    await pending;
    expect(runner.session.status).toBe("finished");
    expect(runner.rejected).toBe(0);
    await runner.stop();
  });
});
