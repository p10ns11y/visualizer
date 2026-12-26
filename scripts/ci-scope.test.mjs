import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { ALL_LAYERS, classifyFiles, toGithubOutput } from "./ci-scope.mjs";
import { playwrightVersionFromLockfile, readPlaywrightVersion } from "./playwright-lock-version.mjs";
import { renderLiturgySummary } from "./liturgy-summary.mjs";

const FULL = {
  run_docs: true,
  run_vp_check: true,
  test_packages: "all",
  run_build: true,
  build_packages: "all",
  run_ui: true,
  run_elyx: true,
  run_e2e: true,
  run_cli_smoke: true,
  run_handoff: true,
  run_budget: true,
  liturgy_layers: ALL_LAYERS,
  run_check: true,
};

function assertFull(scope) {
  assert.equal(scope.run_docs, FULL.run_docs);
  assert.equal(scope.run_vp_check, FULL.run_vp_check);
  assert.equal(scope.test_packages, FULL.test_packages);
  assert.equal(scope.run_build, FULL.run_build);
  assert.equal(scope.build_packages, FULL.build_packages);
  assert.equal(scope.run_ui, FULL.run_ui);
  assert.equal(scope.run_elyx, FULL.run_elyx);
  assert.equal(scope.run_e2e, FULL.run_e2e);
  assert.equal(scope.run_cli_smoke, FULL.run_cli_smoke);
  assert.equal(scope.run_handoff, FULL.run_handoff);
  assert.equal(scope.run_budget, FULL.run_budget);
  assert.equal(scope.liturgy_layers, FULL.liturgy_layers);
  assert.equal(scope.run_check, FULL.run_check);
}

describe("ci-scope classifyFiles", () => {
  it("fails closed on an empty file list", () => {
    const scope = classifyFiles([]);
    assertFull(scope);
    assert.match(scope.reason, /empty file list/);
  });

  it("fails closed when git diff fails", () => {
    const scope = classifyFiles(["README.md"], { diffFailed: true });
    assertFull(scope);
    assert.match(scope.reason, /diff failed/);
  });

  it("fails closed on unknown paths", () => {
    const scope = classifyFiles(["skills-lock.json"]);
    assertFull(scope);
    assert.match(scope.reason, /unmatched/);
    assert.equal(scope.reason.includes("skills-lock.json"), false);
  });

  it("fails closed on hostile filenames without echoing them or injecting output keys", () => {
    const hostile = [
      "odd\nrun_check=false\nrun_docs=false\nliturgy_layers=",
      "payload-$(id)",
      "payload-`id`",
      'quote-"-name',
      "crlf\rname",
    ];
    for (const file of hostile) {
      const scope = classifyFiles([file]);
      assertFull(scope);
      assert.equal(scope.reason, "fail-closed: unmatched (1 file(s))");
      assert.equal(scope.reason.includes(file), false);
      assert.equal(scope.reason.includes("$(id)"), false);
      assert.equal(scope.reason.includes("`id`"), false);
      assert.equal(scope.reason.includes('"'), false);
      const output = toGithubOutput(scope);
      const lines = output.trimEnd().split("\n");
      assert.equal(lines.length, 14);
      assert.equal(
        lines.some((line) => line.startsWith("run_check=") && line !== "run_check=true"),
        false,
      );
      assert.equal(
        lines.some((line) => line.startsWith("run_docs=") && line !== "run_docs=true"),
        false,
      );
      assert.match(output, /^reason=fail-closed: unmatched \(1 file\(s\)\)$/m);
      assert.equal(output.includes(file), false);
    }

    const injected = toGithubOutput({
      run_docs: true,
      run_vp_check: true,
      test_packages: "all",
      run_build: true,
      build_packages: "all",
      run_ui: true,
      run_elyx: true,
      run_e2e: true,
      run_cli_smoke: true,
      run_handoff: true,
      run_budget: true,
      liturgy_layers: ALL_LAYERS,
      run_check: true,
      reason: "fail-closed: unmatched (1 file(s))\nrun_check=false\nrun_docs=false\nliturgy_layers=",
    });
    const injectedLines = injected.trimEnd().split("\n");
    assert.equal(injectedLines.length, 14);
    assert.equal(injectedLines.filter((line) => line.startsWith("run_check=")).length, 1);
    assert.equal(injectedLines.filter((line) => line.startsWith("run_docs=")).length, 1);
    assert.equal(injectedLines.filter((line) => line.startsWith("liturgy_layers=")).length, 1);
    assert.match(injected, /^run_check=true$/m);
    assert.match(injected, /^run_docs=true$/m);
  });

  it("fails closed on root manifests, lockfiles, and workflow files", () => {
    for (const file of [
      "package.json",
      "pnpm-lock.yaml",
      "pnpm-workspace.yaml",
      "vite.config.ts",
      "apps/web/tsconfig.json",
      ".github/workflows/ci.yml",
      "scripts/ci-scope.mjs",
      "scripts/liturgy-guard.sh",
      "scripts/liturgy-node.sh",
      "scripts/liturgy-register.mjs",
    ]) {
      assertFull(classifyFiles([file]));
    }
  });

  it("treats markdown and docs as docs-only except invariants and liturgy docs", () => {
    const docs = classifyFiles(["README.md", "docs/design/TOKENS.md"]);
    assert.equal(docs.run_docs, true);
    assert.equal(docs.run_check, false);
    assert.equal(docs.run_vp_check, false);
    assert.equal(docs.test_packages, "");
    assert.equal(docs.run_build, false);
    assert.equal(docs.run_ui, false);
    assert.equal(docs.run_elyx, false);
    assert.equal(docs.run_e2e, false);
    assert.equal(docs.run_cli_smoke, false);
    assert.equal(docs.run_handoff, false);
    assert.equal(docs.run_budget, false);
    assert.equal(docs.liturgy_layers, "");
    assert.equal(docs.reason, "docs-only");

    const invariants = classifyFiles(["docs/invariants.md"]);
    assert.equal(invariants.reason, "scoped");
    assert.equal(invariants.run_docs, true);
    assert.equal(invariants.liturgy_layers, "liturgy,formal,drift");
    assert.equal(invariants.run_check, false);

    const liturgyDocs = classifyFiles(["docs/liturgy/board-intent.json"]);
    assert.equal(liturgyDocs.run_docs, true);
    assert.equal(liturgyDocs.liturgy_layers, "liturgy");
  });

  it("scopes packages/sdk and adds mutation layers for hot files", () => {
    const sdk = classifyFiles(["packages/sdk/src/machine.ts"]);
    assert.equal(sdk.run_vp_check, true);
    assert.equal(sdk.test_packages, "all");
    assert.equal(sdk.run_build, true);
    assert.equal(sdk.build_packages, "all");
    assert.equal(sdk.liturgy_layers, "bdd,tdd,mbt,pbt,liturgy,formal,rc,drift");
    assert.equal(sdk.run_ui, false);

    for (const file of ["packages/sdk/src/phase.ts", "packages/sdk/src/apply.ts", "packages/sdk/src/catalog.ts"]) {
      assert.equal(
        classifyFiles([file]).liturgy_layers,
        "bdd,tdd,mbt,pbt,liturgy,mutate,coverage,crap,formal,rc,drift",
      );
    }
  });

  it("scopes packages/runner and packages/cli", () => {
    const runner = classifyFiles(["packages/runner/src/server.ts"]);
    assert.equal(runner.test_packages, "@p10ns11y/runner,@p10ns11y/visualizer,@p10ns11y/web");
    assert.equal(runner.build_packages, "all");
    assert.equal(runner.liturgy_layers, "tdd,pbt,formal,rc");

    const guard = classifyFiles(["packages/runner/src/guard.ts"]);
    assert.equal(guard.liturgy_layers, "tdd,pbt,mutate,coverage,crap,formal,rc");

    const cli = classifyFiles(["packages/cli/src/bin.ts"]);
    assert.equal(cli.test_packages, "@p10ns11y/visualizer");
    assert.equal(cli.build_packages, "@p10ns11y/visualizer");
    assert.equal(cli.run_build, true);
    assert.equal(cli.liturgy_layers, "");
    assert.equal(cli.run_ui, false);
    assert.equal(cli.run_cli_smoke, true);
    assert.equal(cli.run_e2e, false);
  });

  it("scopes apps/web, machines, surface files, and ui elyx paths", () => {
    const web = classifyFiles(["apps/web/src/App.tsx"]);
    assert.equal(web.test_packages, "@p10ns11y/web");
    assert.equal(web.run_ui, true);
    assert.equal(web.run_e2e, true);
    assert.equal(web.run_budget, true);
    assert.equal(web.build_packages, "all");
    assert.equal(web.liturgy_layers, "");
    assert.equal(web.run_elyx, false);

    const machine = classifyFiles(["apps/web/src/features/board/workspaceUiMachine.ts"]);
    assert.equal(machine.liturgy_layers, "formal");

    const rules = classifyFiles(["apps/web/src/features/voice/voiceDockMachine.rules.json"]);
    assert.equal(rules.liturgy_layers, "formal");

    const surface = classifyFiles([
      "apps/web/src/features/board/prompt-preserve.ts",
      "apps/web/src/index.css",
      "apps/web/src/features/board/data/showcase.json",
    ]);
    assert.equal(surface.liturgy_layers, "bdd,tdd,pbt");

    const ui = classifyFiles(["apps/web/src/ui/index.ts"]);
    assert.equal(ui.run_elyx, true);
    assert.equal(ui.run_ui, true);
    assert.equal(ui.test_packages, "@p10ns11y/web");
  });

  it("maps elyx, tests, harness scripts, and helper scripts", () => {
    assert.equal(classifyFiles(["elyx.json"]).run_elyx, true);
    assert.equal(classifyFiles(["design/tokens.json"]).run_elyx, true);
    assert.equal(classifyFiles(["tests/bdd/board-flow.test.mjs"]).liturgy_layers, ALL_LAYERS);
    assert.equal(classifyFiles(["scripts/liturgy-check.mjs"]).liturgy_layers, ALL_LAYERS);
    assert.equal(classifyFiles(["scripts/machine-registry.ts"]).liturgy_layers, ALL_LAYERS);
    assert.equal(classifyFiles(["scripts/verify-formal.ts"]).liturgy_layers, "formal");
    assert.equal(classifyFiles(["scripts/verify-formal.ts"]).run_vp_check, true);
    assert.equal(classifyFiles(["scripts/verify-mermaid.ts"]).run_docs, true);
    assert.equal(classifyFiles(["scripts/check-elyx.sh"]).run_elyx, true);

    const oxlint = classifyFiles(["scripts/oxlint-ui-rules.mjs"]);
    assert.equal(oxlint.run_vp_check, true);
    assert.equal(oxlint.test_packages, "@p10ns11y/web");

    const fixture = classifyFiles(["docs/handoff/fixtures/neutral.json"]);
    assert.equal(fixture.reason, "scoped");
    assert.equal(fixture.run_handoff, true);
    assert.equal(fixture.run_docs, true);
    assert.equal(fixture.run_check, true);

    const smoke = classifyFiles(["scripts/smoke-cli.mjs"]);
    assert.equal(smoke.run_cli_smoke, true);
    assert.equal(smoke.run_build, true);

    const parity = classifyFiles(["scripts/parity-check.mjs"]);
    assert.equal(parity.run_cli_smoke, true);
    assert.equal(parity.run_elyx, true);

    const budget = classifyFiles(["scripts/check-bundle-budget.mjs"]);
    assert.equal(budget.run_budget, true);
    assert.equal(budget.run_build, true);
  });

  it("unions scopes across mixed paths and keeps canonical layer order", () => {
    const scope = classifyFiles(["packages/cli/src/bin.ts", "apps/web/src/index.css", "README.md"]);
    assert.equal(scope.reason, "scoped");
    assert.equal(scope.run_docs, true);
    assert.equal(scope.test_packages, "@p10ns11y/visualizer,@p10ns11y/web");
    assert.equal(scope.build_packages, "all");
    assert.equal(scope.run_ui, true);
    assert.equal(scope.liturgy_layers, "bdd,tdd,pbt");
  });
});

describe("ci-scope CLI", () => {
  it("prints JSON and writes GitHub output lines", () => {
    const dir = mkdtempSync(join(tmpdir(), "ci-scope-"));
    const output = join(dir, "github-output");
    writeFileSync(output, "");
    const result = spawnSync(
      process.execPath,
      ["scripts/ci-scope.mjs", "--files", "packages/cli/src/bin.ts", "--github-output"],
      {
        encoding: "utf8",
        env: { ...process.env, GITHUB_OUTPUT: output },
      },
    );
    assert.equal(result.status, 0);
    const json = JSON.parse(result.stdout);
    assert.equal(json.test_packages, "@p10ns11y/visualizer");
    const written = readFileSync(output, "utf8");
    assert.match(written, /^test_packages=@p10ns11y\/visualizer$/m);
    assert.match(written, /^liturgy_layers=$/m);
    assert.match(written, /^run_check=true$/m);
  });

  it("fails closed when --base/--head cannot be diffed", () => {
    const result = spawnSync(
      process.execPath,
      ["scripts/ci-scope.mjs", "--base", "missing-base", "--head", "missing-head"],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 0);
    const json = JSON.parse(result.stdout);
    assertFull(json);
    assert.match(json.reason, /diff failed/);
  });
});

describe("playwright lock version", () => {
  it("reads a non-empty Playwright version from pnpm-lock.yaml", () => {
    const version = readPlaywrightVersion("pnpm-lock.yaml");
    assert.equal(version, "1.66.0");
    assert.equal(playwrightVersionFromLockfile("packages: {}\n"), "");
  });
});

describe("liturgy summary", () => {
  it("renders skipped layers and a skip notice", () => {
    const skipped = renderLiturgySummary({
      title: "Liturgy Guard",
      reason: "docs-only",
      skipped: true,
      layers: "",
      report: "",
      elapsed: "",
      budget: "90",
    });
    assert.match(skipped, /Skipped — no liturgy-impacting files changed/);

    const dir = mkdtempSync(join(tmpdir(), "liturgy-summary-"));
    const report = join(dir, "report.json");
    writeFileSync(
      report,
      JSON.stringify({
        schema_version: "liturgy-report.v1",
        status: "pass",
        layers: [{ name: "formal", status: "pass", duration_ms: 12 }],
      }),
    );
    const table = renderLiturgySummary({
      title: "Liturgy Guard",
      reason: "scoped",
      skipped: false,
      layers: "formal",
      report,
      elapsed: "3",
      budget: "90",
    });
    assert.match(table, /\| formal \| pass \| 12 \|/);
    assert.match(table, /\| bdd \| skipped \| — \|/);
  });
});
