import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import fc from "fast-check";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Runner } from "./runner";
import { VIEWPORT } from "./capture";
import { ACP_AGENTS, checkSignIn, type AcpAgent } from "./acp";
import {
  HARNESS_IDS,
  HARNESS_TARGETS,
  HarnessAdapter,
  commandExists,
  describeReach,
  harnessCards,
  harnessCatalog,
  harnessNeeds,
  harnessSpawn,
  machineAlias,
  processProbe,
  type HarnessProbe,
} from "./harness";
import { acpAgentFor } from "./live-harness";

const absent: HarnessProbe = { command: () => false };
const fakeAcp = fileURLToPath(new URL("./fake-acp.mjs", import.meta.url));

const stubShoot = async (_html: string, file: string) => {
  writeFileSync(file, "png");
};

describe("harness reach", () => {
  it("says when a program is missing", () => {
    for (const id of HARNESS_IDS) {
      const described = describeReach(id, absent);
      expect(described.reach).toBe("missing");
      expect(described.reason).toMatch(/^Not installed: /);
      expect(described.reason).not.toMatch(/\/home\/|\/Users\/|@/);
    }
    expect(describeReach("claude-agent", absent).reason).toMatch(/claude-agent-acp adapter/);
  });

  it("checks the program each spawn command runs, plus the CLI it signs in with", () => {
    for (const id of HARNESS_IDS) expect(harnessNeeds(id)[0]).toBe(harnessSpawn(id).split(" ")[0]);
    expect(harnessNeeds("grok-4-7")).toEqual(["grok"]);
    expect(harnessNeeds("claude-agent")).toEqual(["npx", "claude"]);
    expect(harnessNeeds("claude-mac-mini")).toEqual(["npx", "claude"]);
    expect(harnessNeeds("gemini-4-neon")).toEqual(["npx", "gemini"]);
  });

  // Bug (26 Dec 2026): Claude Code read Not installed right above Claude Agent reading Ready on one install.
  it("property: harnesses sharing a spawn command never disagree on whether it is installed", () => {
    const programs = ["grok", "npx", "claude", "gemini"] as const;
    fc.assert(
      fc.property(
        fc.subarray([...programs]),
        fc.constantFrom<HarnessProbe["machine"]>(undefined, "laptop-1", "laptop-2", "mac-mini"),
        (present, machine) => {
          const probe: HarnessProbe = { machine, command: (name) => present.includes(name as never) };
          for (const a of HARNESS_IDS) {
            for (const b of HARNESS_IDS) {
              if (harnessSpawn(a) !== harnessSpawn(b)) continue;
              const [ra, rb] = [describeReach(a, probe).reach, describeReach(b, probe).reach];
              expect(ra === "missing").toBe(rb === "missing");
            }
            const described = describeReach(a, probe);
            const installed = harnessNeeds(a).every((name) => probe.command(name));
            expect(described.reach === "missing").toBe(!installed);
            if (described.reach === "elsewhere") expect(a).toBe("claude-mac-mini");
          }
        },
      ),
    );
  });

  it("gives every card its own plain line, and keeps it on cards that cannot run", async () => {
    const details = HARNESS_TARGETS.map((target) => target.detail);
    expect(new Set(details).size).toBe(details.length);
    const of = (id: string) => HARNESS_TARGETS.find((target) => target.id === id)?.detail ?? "";
    expect(of("grok-tui")).not.toBe(of("grok-4-7"));
    expect(of("grok-4-7")).toMatch(/engineering/);
    expect(of("grok-tui")).toMatch(/no workflow role/);
    expect(of("claude-agent")).toMatch(/claude-agent-acp/);
    expect(of("claude-mac-mini")).toMatch(/only on mac-mini/);
    for (const detail of details) expect(detail).not.toMatch(/\bAI\b|demo|gate|\/Users\/|\/home\//);
    for (const card of await harnessCards(absent)) {
      expect(card.detail).toBe(of(card.id));
      expect(card.reason).not.toBe("");
    }
  });

  it("lists installed harnesses from PATH alone and never marks a card live", async () => {
    const mini: HarnessProbe = {
      machine: "mac-mini",
      command: () => true,
    };
    const reach = Object.fromEntries((await harnessCards(mini)).map((card) => [card.id, card.reach]));
    expect(reach).toEqual({
      "claude-agent": "installed",
      "claude-mac-mini": "installed",
      "grok-tui": "installed",
      "grok-4-7": "installed",
      "gemini-4-neon": "installed",
    });
    const cards = await harnessCards(mini);
    expect(cards.every((card) => card.reach !== "live" && card.reach !== "signed-out")).toBe(true);
    expect(cards.find((card) => card.id === "gemini-4-neon")?.reason).toMatch(/Connect starts the ACP handshake/);
  });

  it("does not spawn or sign in while listing, and keeps the PATH answer for a while", async () => {
    let checks = 0;
    let clock = 0;
    const probe: HarnessProbe = {
      command: () => {
        checks += 1;
        return true;
      },
    };
    const catalog = harnessCatalog(probe, 1_000, () => clock);
    await Promise.all([catalog(), catalog()]);
    expect(checks).toBeGreaterThan(0);
    const first = checks;
    clock = 500;
    await catalog();
    expect(checks).toBe(first);
    clock = 2_000;
    expect((await catalog()).find((card) => card.id === "grok-4-7")?.reach).toBe("installed");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(checks).toBeGreaterThan(first);
  });

  it("reads sign-in from the ACP handshake alone, within a time limit", async () => {
    const fake = (mode: string): AcpAgent => ({ label: "Fake agent", command: "node", args: [fakeAcp, mode] });
    expect(await checkSignIn(fake("diff"), 3_000)).toBe("signed-in");
    expect(await checkSignIn(fake("auth"), 3_000)).toBe("signed-out");
    expect(await checkSignIn(fake("open"), 3_000)).toBe("unknown");
    expect(await checkSignIn(fake("broken"), 3_000)).toBe("unknown");
    expect(await checkSignIn(fake("exit"), 3_000)).toBe("unknown");
    const started = Date.now();
    expect(
      await checkSignIn({ label: "Quiet", command: "node", args: ["-e", "setInterval(() => {}, 1000)"] }, 200),
    ).toBe("unknown");
    expect(Date.now() - started).toBeLessThan(2_000);
  });

  it("runs Claude first, then Grok, when the program is on this machine", async () => {
    const claude: HarnessProbe = { machine: "laptop-1", command: (name) => name === "claude" || name === "npx" };
    expect(describeReach("claude-agent", claude).reach).toBe("installed");
    expect(describeReach("claude-mac-mini", claude)).toMatchObject({ reach: "elsewhere" });
    expect(describeReach("claude-mac-mini", claude).reason).toMatch(/pinned to mac-mini/);
    const mini: HarnessProbe = { machine: "mac-mini", command: (name) => name === "claude" || name === "npx" };
    expect(describeReach("claude-mac-mini", mini).reach).toBe("installed");
    expect(describeReach("claude-mac-mini", { machine: "mac-mini", command: () => false }).reach).toBe("missing");
    expect(describeReach("claude-agent", { command: (name) => name === "claude" }).reason).toMatch(/npx/);
    const grok: HarnessProbe = { command: (name) => name === "grok" };
    expect(describeReach("grok-tui", grok).reach).toBe("installed");
    expect(describeReach("grok-4-7", grok).reach).toBe("installed");
    expect(describeReach("gemini-4-neon", grok).reach).toBe("missing");
    expect(describeReach("gemini-4-neon", { command: (name) => name === "gemini" }).reach).toBe("missing");
    expect(describeReach("gemini-4-neon", { command: (name) => name === "gemini" || name === "npx" }).reach).toBe(
      "installed",
    );
    expect((await harnessCards(claude))[0]?.id).toBe("claude-agent");
    expect(machineAlias("mac-mini")).toBe("mac-mini");
    expect(machineAlias(" MAC-MINI ")).toBe("mac-mini");
    expect(machineAlias("other")).toBeUndefined();
    expect(acpAgentFor("claude-agent")?.args.join(" ")).toContain("claude-agent-acp");
    expect(acpAgentFor("grok-tui")).toMatchObject({ command: "grok", args: ["agent", "stdio"] });
    expect(acpAgentFor("gemini-4-neon")).toBe(ACP_AGENTS.gemini);
    expect(ACP_AGENTS.gemini).toMatchObject({ command: "npx", args: ["-y", "@google/gemini-cli@0.74.0", "--acp"] });
    expect(harnessSpawn("grok-4-7")).toBe("grok agent stdio");
    expect(harnessSpawn("claude-agent")).toBe("npx -y @agentclientprotocol/claude-agent-acp@0.114.0");
    expect(harnessSpawn("claude-mac-mini")).toBe("npx -y @agentclientprotocol/claude-agent-acp@0.114.0");
    expect(harnessSpawn("gemini-4-neon")).toBe("npx -y @google/gemini-cli@0.74.0 --acp");
    expect((await harnessCards(claude)).every((card) => card.spawn === harnessSpawn(card.id))).toBe(true);
    expect(VIEWPORT.width).toBeGreaterThanOrEqual(1280);
  });

  it("looks up executables on PATH without spawning a shell or emitting DEP0190", () => {
    const dir = mkdtempSync(join(tmpdir(), "visualizer-path-"));
    const warnings: string[] = [];
    const onWarning = (warning: Error & { code?: string }) => {
      warnings.push(`${warning.code ?? ""}:${warning.message}`);
    };
    process.on("warning", onWarning);
    try {
      const execFile = join(dir, "fake-cli");
      writeFileSync(execFile, "#!/bin/sh\nexit 0\n");
      chmodSync(execFile, 0o755);

      const plainFile = join(dir, "plain-file");
      writeFileSync(plainFile, "not executable");
      chmodSync(plainFile, 0o644);

      mkdirSync(join(dir, "dir-entry"));

      const env = { PATH: dir };
      const probe = processProbe(env);
      expect(commandExists("fake-cli", env, "linux")).toBe(true);
      expect(probe.command("fake-cli")).toBe(true);
      expect(commandExists("plain-file", env, "linux")).toBe(false);
      expect(commandExists("dir-entry", env, "linux")).toBe(false);
      expect(probe.command("missing-cli")).toBe(false);
      expect(probe.command("bad/name")).toBe(false);
      expect(probe.command("bad;cmd")).toBe(false);
      expect(warnings.some((w) => w.includes("DEP0190"))).toBe(false);
    } finally {
      process.off("warning", onWarning);
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("walkthrough", () => {
  it("streams the graph, the decision diff, the preview, and a verification screenshot", async () => {
    const root = mkdtempSync(join(tmpdir(), "visualizer-shots-"));
    const runner = new Runner(new HarnessAdapter("claude-agent", { stepMs: 0, shoot: stubShoot, runsRoot: root }), {
      mode: "full",
    });
    await runner.start();
    await runner.prompt(
      "A job-hunt matcher that proposes a shortlist for Kanithanj. SI proposes, rules decide, a person signs.",
    );
    expect(runner.session.status).toBe("finished");
    expect(runner.rejected).toBe(0);
    const ids = runner.session.surfaces.map((surface) => surface.surfaceId);
    expect(ids).toEqual(expect.arrayContaining(["workflow", "decisions", "preview"]));
    const workflow = runner.session.surfaces.find((surface) => surface.surfaceId === "workflow");
    const steps = workflow?.nodes.filter((node) => node.component === "Step");
    expect(steps?.every((node) => node.component === "Step" && node.props.status === "done")).toBe(true);
    const verification = steps?.find((node) => node.component === "Step" && node.id === "verification");
    expect(verification && verification.component === "Step" ? verification.props.image : "").toMatch(
      /\/runner\/shots\/walk-.*\/page\.png$/,
    );
    const decisions = runner.session.surfaces.find((surface) => surface.surfaceId === "decisions");
    const diff = decisions?.nodes.find((node) => node.component === "PlainDiff");
    expect(diff && diff.component === "PlainDiff" ? diff.props.path : "").toBe("decisions/match-rule.md");
    expect(decisions?.nodes.some((node) => node.component === "Shot")).toBe(true);
    const preview = runner.session.surfaces.find((surface) => surface.surfaceId === "preview");
    const page = preview?.nodes.find((node) => node.component === "Artifact");
    const html = page && page.component === "Artifact" ? page.props.html : "";
    expect(html).toContain("decisions/sign-off.md");
    expect(html).toContain("Newsreader Variable");
    expect(html).toContain("a person signs.");
    expect(html).not.toContain("…");
    expect(html).not.toContain("overflow:hidden");
    const log = runner.session.messages.map((message) => message.text).join("\n");
    expect(log).toMatch(/planning the workflow/);
    expect(log).toMatch(/harness router/);
    expect(log).not.toMatch(/liturgy/);
    expect(
      runner.session.approvals.some(
        (approval) => approval.title.includes("sign-off.md") && approval.state === "allowed",
      ),
    ).toBe(true);
  });

  it("keeps going when the screenshot browser fails", async () => {
    const runner = new Runner(
      new HarnessAdapter("claude-agent", {
        stepMs: 0,
        shoot: async () => {
          throw new Error("no browser");
        },
      }),
      { mode: "full" },
    );
    await runner.start();
    await runner.prompt("A quiet page");
    expect(runner.session.status).toBe("failed");
    const workflow = runner.session.surfaces.find((surface) => surface.surfaceId === "workflow");
    const verification = workflow?.nodes.find((node) => node.id === "verification");
    expect(verification && verification.component === "Step" ? verification.props.status : "").toBe("failed");
    const log = runner.session.messages.map((message) => message.text).join("\n");
    expect(log).toMatch(/not captured/);
    expect(log).not.toMatch(/\/home\/|\/Users\//);
  });

  it("stops without leaving the run open", async () => {
    const runner = new Runner(new HarnessAdapter("grok-tui", { stepMs: 5_000, shoot: stubShoot }), {
      mode: "supervised",
    });
    await runner.start();
    const pending = runner.prompt("a quiet page");
    await new Promise((resolve) => setTimeout(resolve, 30));
    await runner.stop();
    await pending;
    expect(runner.session.status === "stopped" || runner.session.status === "finished").toBe(true);
  });
});
