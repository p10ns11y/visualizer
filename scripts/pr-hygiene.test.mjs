import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  collectFindings,
  exitCodeFor,
  fenceMask,
  parseUnifiedDiff,
  runHygiene,
  scanLine,
  scanPullRequest,
  scanTextBlock,
  stripForWording,
} from "./pr-hygiene.mjs";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const unixHome = (name) => "/" + "Users/" + name;
const linuxHome = (name) => "/" + "home/" + name;
const winPath = () => "C:" + "\\" + "Users" + "\\" + "alice";
const tsHost = () => "box" + ".ts.net";
const machineHost = () => "ada-" + "macbook";
const vncUrl = () => "vnc" + "://user@host";
const vncTool = () => "vnc" + "viewer";
const tailIp = (second, third = "1", fourth = "2") => "100." + second + "." + third + "." + fourth;
const wordAi = () => "A" + "I";
const wordAgi = () => "AG" + "I";
const wordDemo = () => "de" + "mo";
const wordGate = () => "ga" + "te";
const ownerMail = () => "owner" + "@" + "example.com";
const trailerMail = () => "test" + "@" + "gmail.com";

function rulesOf(findings, severity) {
  return findings.filter((finding) => !severity || finding.severity === severity).map((finding) => finding.rule);
}

function git(cwd, args) {
  const result = spawnSync("git", args, { encoding: "utf8", cwd });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

function initRepo() {
  const dir = mkdtempSync(join(tmpdir(), "pr-hygiene-"));
  git(dir, ["init"]);
  git(dir, ["config", "user.email", ownerMail()]);
  git(dir, ["config", "user.name", "Hygiene"]);
  git(dir, ["config", "commit.gpgsign", "false"]);
  writeFileSync(join(dir, "README.md"), "base\n");
  git(dir, ["add", "README.md"]);
  git(dir, ["commit", "-m", "base"]);
  const base = git(dir, ["rev-parse", "HEAD"]).trim();
  return { dir, base };
}

describe("pr-hygiene secrets", () => {
  it("fails local home paths and allows generic placeholders", () => {
    assert.deepEqual(rulesOf(scanLine("see " + unixHome("alice"), "notes.md", { markdown: true })), ["local-path"]);
    assert.deepEqual(rulesOf(scanLine("see " + linuxHome("alice"), "pr-body", { prose: true })), ["local-path"]);
    for (const name of ["user", "username", "ubuntu", "runner"]) {
      assert.deepEqual(scanLine("see " + linuxHome(name), "pr-body", { prose: true }), []);
      assert.deepEqual(scanLine("see " + unixHome(name), "pr-body", { prose: true }), []);
    }
  });

  it("fails Windows drive paths", () => {
    assert.deepEqual(rulesOf(scanLine("open " + winPath(), "commit", { prose: true })), ["windows-path"]);
  });

  it("fails private host patterns", () => {
    assert.ok(rulesOf(scanLine(tsHost(), "pr-title", { prose: true })).includes("private-host"));
    assert.ok(rulesOf(scanLine(machineHost(), "pr-title", { prose: true })).includes("private-host"));
    assert.ok(rulesOf(scanLine(vncUrl(), "pr-title", { prose: true })).includes("private-host"));
    assert.ok(rulesOf(scanLine(vncTool(), "pr-title", { prose: true })).includes("private-host"));
    assert.deepEqual(scanLine("mac-mini", "pr-title", { prose: true }), []);
  });

  it("fails Tailscale CGNAT addresses and allows neighbors", () => {
    assert.deepEqual(rulesOf(scanLine(tailIp("64"), "AGENTS.md", { markdown: true })), ["tailscale-ip"]);
    assert.deepEqual(rulesOf(scanLine(tailIp("106", "188", "59"), "AGENTS.md", { markdown: true })), ["tailscale-ip"]);
    assert.deepEqual(rulesOf(scanLine(tailIp("127"), "AGENTS.md", { markdown: true })), ["tailscale-ip"]);
    assert.deepEqual(scanLine(tailIp("63"), "AGENTS.md", { markdown: true }), []);
    assert.deepEqual(scanLine(tailIp("128"), "AGENTS.md", { markdown: true }), []);
  });

  it("skips pre-push-allow lines", () => {
    assert.deepEqual(scanLine("pre-push-allow " + unixHome("alice"), "notes.md", { markdown: true }), []);
  });

  it("allows Co-authored-by trailers that carry Gmail", () => {
    const line = "Co-authored-by: Owner <" + trailerMail() + ">";
    assert.equal(trailerMail().endsWith("@" + "gmail.com"), true);
    assert.deepEqual(scanLine(line, "commit", { prose: true }), []);
    const other = "Co-authored-by: Owner <" + ownerMail() + ">";
    assert.deepEqual(scanLine(other, "commit", { prose: true }), []);
  });
});

describe("pr-hygiene wording", () => {
  it("fails standalone SI replacements in markdown prose, comments, title, body, and commits", () => {
    const ai = "Use " + wordAi() + " here";
    const agi = "Use " + wordAgi() + " here";
    assert.deepEqual(rulesOf(scanLine(ai, "DESIGN.md", { markdown: true }), "fail"), ["wording-si"]);
    assert.deepEqual(rulesOf(scanLine(agi, "DESIGN.md", { markdown: true }), "fail"), ["wording-si"]);
    assert.deepEqual(rulesOf(scanLine("// " + ai, "app.ts"), "fail"), ["wording-si"]);
    assert.deepEqual(rulesOf(scanPullRequest(ai, "ok"), "fail"), ["wording-si"]);
    assert.deepEqual(rulesOf(scanPullRequest("ok", ai), "fail"), ["wording-si"]);
    assert.deepEqual(rulesOf(scanTextBlock(ai, "commit", { prose: true }), "fail"), ["wording-si"]);
  });

  it("strips URLs, inline code, scoped packages, and named exceptions", () => {
    assert.equal(stripForWording("see https://example.com/" + wordAi() + "/docs").includes(wordAi()), false);
    assert.deepEqual(scanLine("use `" + wordAi() + "`", "DESIGN.md", { markdown: true }), []);
    assert.deepEqual(scanLine("pkg @scope/" + wordAi(), "DESIGN.md", { markdown: true }), []);
    assert.deepEqual(scanLine("Vercel " + wordAi() + " SDK", "DESIGN.md", { markdown: true }), []);
    assert.deepEqual(scanLine("Open" + wordAi(), "DESIGN.md", { markdown: true }), []);
    assert.deepEqual(scanLine("x" + wordAi(), "DESIGN.md", { markdown: true }), []);
    assert.deepEqual(scanLine("A2UI envelope", "DESIGN.md", { markdown: true }), []);
  });

  it("fails standalone demo in markdown and PR prose", () => {
    const demo = "a " + wordDemo() + " board";
    assert.deepEqual(rulesOf(scanLine(demo, "README.md", { markdown: true }), "fail"), ["wording-demo"]);
    assert.deepEqual(rulesOf(scanPullRequest(demo, ""), "fail"), ["wording-demo"]);
    assert.deepEqual(scanLine("demonstration board", "README.md", { markdown: true }), []);
  });

  it("warns on standalone gate in markdown and PR prose and leaves compounds alone", () => {
    const gate = "the " + wordGate() + " stays open";
    const findings = scanLine(gate, "DESIGN.md", { markdown: true });
    assert.deepEqual(rulesOf(findings, "warn"), ["wording-gate"]);
    assert.equal(exitCodeFor(findings), 0);
    assert.deepEqual(scanLine("confirmation-" + wordGate() + "d removal", "AGENTS.md", { markdown: true }), []);
    assert.deepEqual(scanLine("`" + wordGate() + "`", "DESIGN.md", { markdown: true }), []);
  });

  it("skips wording checks inside fenced markdown", () => {
    const text = ["```", "Use " + wordAi() + " here", "```", "plain SI prose"].join("\n");
    assert.deepEqual(scanTextBlock(text, "README.md", { markdown: true }), []);
    const mask = fenceMask(text.split("\n"));
    assert.deepEqual(mask, [true, true, true, false]);
  });

  it("still flags secrets inside fenced markdown", () => {
    const text = ["```", unixHome("alice"), "```"].join("\n");
    assert.deepEqual(rulesOf(scanTextBlock(text, "README.md", { markdown: true })), ["local-path"]);
  });
});

describe("pr-hygiene reporting and git range", () => {
  it("prints only the rule name and location", () => {
    const findings = scanLine("see " + unixHome("alice") + " " + tailIp("80"), "pr-body", { prose: true });
    const printed = findings.map((finding) => finding.rule + " " + finding.location).join("\n");
    assert.equal(printed.includes("alice"), false);
    assert.equal(printed.includes("100."), false);
    assert.match(printed, /local-path pr-body/);
    assert.match(printed, /tailscale-ip pr-body/);
  });

  it("parses added unified diff lines", () => {
    const diff = [
      "diff --git a/README.md b/README.md",
      "--- a/README.md",
      "+++ b/README.md",
      "@@ -1 +1 @@",
      "+hello",
    ].join("\n");
    assert.deepEqual(parseUnifiedDiff(diff), [{ path: "README.md", text: "hello", line: 1 }]);
  });

  it("reads title and body from the environment without executing them", () => {
    const { dir, base } = initRepo();
    writeFileSync(join(dir, "README.md"), "base\nclean SI prose\n");
    git(dir, ["add", "README.md"]);
    git(dir, ["commit", "-m", "docs: keep prose clean"]);
    const marker = join(dir, "injected");
    const title = "$(touch " + marker + ")";
    const result = spawnSync(
      process.execPath,
      [join(repoRoot, "scripts/pr-hygiene.mjs"), "--base", base, "--cwd", dir],
      {
        encoding: "utf8",
        env: { ...process.env, PR_TITLE: title, PR_BODY: "clean body", BASE_SHA: base, HEAD_SHA: "HEAD" },
      },
    );
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.equal(spawnSync("test", ["-e", marker]).status, 1);
  });

  it("fails a branch whose added markdown uses a local path", () => {
    const { dir, base } = initRepo();
    writeFileSync(join(dir, "README.md"), "base\nsee " + unixHome("alice") + "\n");
    git(dir, ["add", "README.md"]);
    git(dir, ["commit", "-m", "docs: mention a path"]);
    const result = runHygiene({ base, head: "HEAD", title: "Clean title", body: "Clean body", cwd: dir });
    assert.equal(exitCodeFor(result.findings), 1);
    assert.ok(rulesOf(result.findings, "fail").includes("local-path"));
    assert.equal(result.output.includes("alice"), false);
  });

  it("passes a clean branch and allows a Co-authored-by trailer", () => {
    const { dir, base } = initRepo();
    writeFileSync(join(dir, "README.md"), "base\nVisualizer keeps SI prose.\n");
    git(dir, ["add", "README.md"]);
    git(dir, ["commit", "-m", "docs: keep SI prose\n\nCo-authored-by: Owner <" + trailerMail() + ">"]);
    const result = runHygiene({
      base,
      head: "HEAD",
      title: "Align docs after the CI split",
      body: "Refs #165\n\nClean body.",
      cwd: dir,
    });
    assert.equal(exitCodeFor(result.findings), 0, result.output);
  });
});

describe("pr-hygiene workflow contract", () => {
  it("pins actions, reads title and body from env, and keeps run bodies free of PR expressions", () => {
    const yml = readFileSync(join(repoRoot, ".github/workflows/pr-hygiene.yml"), "utf8");
    assert.match(yml, /actions\/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1/);
    assert.match(yml, /actions\/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce/);
    assert.match(yml, /fetch-depth: 0/);
    assert.match(yml, /node-version: 22/);
    assert.match(yml, /permissions:\n  contents: read/);
    assert.match(yml, /PR_TITLE: \$\{\{ github\.event\.pull_request\.title \}\}/);
    assert.match(yml, /PR_BODY: \$\{\{ github\.event\.pull_request\.body \}\}/);
    const runBlocks = [...yml.matchAll(/run: \|?\n?([\s\S]*?)(?=\n      - |\n*$)/g)].map((match) => match[1]);
    for (const block of runBlocks) {
      assert.equal(block.includes("${{"), false);
    }
    assert.equal(yml.includes("pnpm install"), false);
  });

  it("keeps scanner sources free of literal leak fixtures", () => {
    const files = ["scripts/pr-hygiene.mjs", "scripts/pr-hygiene.test.mjs", ".github/workflows/pr-hygiene.yml"];
    for (const file of files) {
      const text = readFileSync(join(repoRoot, file), "utf8");
      const findings = collectFindings({ title: "", body: "", commits: "", diff: "" });
      assert.equal(exitCodeFor(findings), 0);
      const lineFindings = text
        .split(/\n/)
        .flatMap((line) => scanLine(line, file, { markdown: file.endsWith(".md"), comments: true }));
      const fails = lineFindings.filter((finding) => finding.severity === "fail");
      assert.deepEqual(fails, [], file + " line findings " + fails.map((finding) => finding.rule).join(","));
    }
  });
});

describe("pr-hygiene property boundaries", () => {
  it("classifies generated home names, Tailscale octets, and wording tokens", () => {
    for (let i = 0; i < 20; i += 1) {
      const name = "n" + i;
      assert.ok(rulesOf(scanLine(unixHome(name), "x.md", { markdown: true })).includes("local-path"));
      assert.deepEqual(scanLine(linuxHome("runner"), "x.md", { markdown: true }), []);
    }
    for (let octet = 0; octet <= 255; octet += 1) {
      const findings = scanLine(tailIp(String(octet), "0", "1"), "x.md", { markdown: true });
      const hit = rulesOf(findings).includes("tailscale-ip");
      assert.equal(hit, octet >= 64 && octet <= 127);
    }
    const tokens = ["said", "said.", "A2UI", "email", "detail"];
    for (const token of tokens) {
      assert.equal(rulesOf(scanLine(token, "x.md", { markdown: true })).includes("wording-si"), false);
    }
  });
});
