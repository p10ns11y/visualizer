import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ALLOWED_HOME_NAMES = new Set(["user", "username", "ubuntu", "runner"]);

const HOME_PATH = /(?:\/Users\/|\/home\/)([A-Za-z0-9._-]+)/g;
const WIN_PATH = /\b[A-Za-z]:\\[^\s]*/g;
const TS_NET = /\b[A-Za-z0-9.-]+\.ts\.net\b/gi;
const MACHINE_HOST = /\b\w+-(?:macbook|mbp|laptop|desktop|pc)\b/gi;
const VNC_URL = /vnc:\/\/[^\s]*@/gi;
const VNC_TOOL = /\bvnc(?:viewer|passwd)\b/gi;
const TAILSCALE_IP = /\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/g;
const WORD_AI = /(?<![\w-])AI(?![\w-])/g;
const WORD_AGI = /(?<![\w-])AGI(?![\w-])/g;
const WORD_DEMO = /(?<![\w-])demo(?![\w-])/gi;
const WORD_GATE = /(?<![\w-])gate(?![\w-])/gi;
const COMMENT_LINE = /^\s*(?:\/\/|\/\*|\*|#)/;

export function stripForWording(text) {
  return String(text ?? "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/@[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+/g, " ")
    .replace(/\bVercel AI\b/g, " ")
    .replace(/\bOpenAI\b/g, " ")
    .replace(/\bxAI\b/g, " ");
}

function pushFinding(findings, rule, location, severity) {
  findings.push({ rule, location, severity });
}

function scanSecrets(text, location, findings) {
  const source = String(text ?? "");
  HOME_PATH.lastIndex = 0;
  for (const match of source.matchAll(HOME_PATH)) {
    const name = match[1] ?? "";
    if (!ALLOWED_HOME_NAMES.has(name)) {
      pushFinding(findings, "local-path", location, "fail");
      break;
    }
  }
  WIN_PATH.lastIndex = 0;
  if (WIN_PATH.test(source)) pushFinding(findings, "windows-path", location, "fail");
  TS_NET.lastIndex = 0;
  if (TS_NET.test(source)) pushFinding(findings, "private-host", location, "fail");
  MACHINE_HOST.lastIndex = 0;
  if (MACHINE_HOST.test(source)) pushFinding(findings, "private-host", location, "fail");
  VNC_URL.lastIndex = 0;
  if (VNC_URL.test(source)) pushFinding(findings, "private-host", location, "fail");
  VNC_TOOL.lastIndex = 0;
  if (VNC_TOOL.test(source)) pushFinding(findings, "private-host", location, "fail");
  TAILSCALE_IP.lastIndex = 0;
  if (TAILSCALE_IP.test(source)) pushFinding(findings, "tailscale-ip", location, "fail");
}

function scanAiWords(text, location, findings) {
  const stripped = stripForWording(text);
  WORD_AI.lastIndex = 0;
  WORD_AGI.lastIndex = 0;
  if (WORD_AI.test(stripped) || WORD_AGI.test(stripped)) {
    pushFinding(findings, "wording-si", location, "fail");
  }
}

function scanDemo(text, location, findings) {
  WORD_DEMO.lastIndex = 0;
  if (WORD_DEMO.test(stripForWording(text))) {
    pushFinding(findings, "wording-demo", location, "fail");
  }
}

function scanGate(text, location, findings) {
  WORD_GATE.lastIndex = 0;
  if (WORD_GATE.test(stripForWording(text))) {
    pushFinding(findings, "wording-gate", location, "warn");
  }
}

export function isMarkdownPath(path) {
  return String(path ?? "").endsWith(".md");
}

export function fenceMask(lines) {
  const mask = [];
  let inFence = false;
  for (const line of lines) {
    const trimmed = String(line ?? "").trim();
    if (trimmed.startsWith("```")) {
      inFence = !inFence;
      mask.push(true);
      continue;
    }
    mask.push(inFence);
  }
  return mask;
}

export function scanProse(text, location, options = {}) {
  const findings = [];
  const markdown = Boolean(options.markdown);
  const comments = Boolean(options.comments);
  const prose = Boolean(options.prose);
  if (markdown || prose) {
    scanAiWords(text, location, findings);
    scanDemo(text, location, findings);
    scanGate(text, location, findings);
  } else if (comments) {
    scanAiWords(text, location, findings);
  }
  return findings;
}

export function scanLine(text, location, options = {}) {
  const findings = [];
  const line = String(text ?? "");
  if (line.includes("pre-push-allow")) return findings;
  scanSecrets(line, location, findings);
  const markdown = Boolean(options.markdown);
  const inFence = Boolean(options.inFence);
  if (markdown && !inFence) {
    findings.push(...scanProse(line, location, { markdown: true }));
  } else if (!markdown && COMMENT_LINE.test(line)) {
    findings.push(...scanProse(line, location, { comments: true }));
  } else if (options.prose) {
    findings.push(...scanProse(line, location, { prose: true }));
  }
  return findings;
}

export function scanTextBlock(text, location, options = {}) {
  const findings = [];
  const lines = String(text ?? "").split(/\r?\n/);
  const markdown = Boolean(options.markdown);
  const mask = markdown ? fenceMask(lines) : [];
  for (let i = 0; i < lines.length; i += 1) {
    findings.push(
      ...scanLine(lines[i], location, {
        markdown,
        inFence: mask[i] === true,
        prose: Boolean(options.prose),
      }),
    );
  }
  return findings;
}

export function parseUnifiedDiff(diffText) {
  const added = [];
  let path = "";
  let newLine = 0;
  for (const raw of String(diffText ?? "").split(/\r?\n/)) {
    if (raw.startsWith("+++ ")) {
      const next = raw.slice(4).trim();
      path = next === "/dev/null" ? "" : next.replace(/^b\//, "");
      continue;
    }
    if (raw.startsWith("@@")) {
      const match = raw.match(/\+(\d+)/);
      newLine = match ? Number(match[1]) : 0;
      continue;
    }
    if (!path || raw.startsWith("---") || raw.startsWith("diff ") || raw.startsWith("index ")) continue;
    if (raw.startsWith("+")) {
      added.push({ path, text: raw.slice(1), line: newLine });
      newLine += 1;
      continue;
    }
    if (raw.startsWith("-") || raw.startsWith("\\")) continue;
    if (raw.startsWith(" ")) newLine += 1;
  }
  return added;
}

function git(args, cwd) {
  return spawnSync("git", args, { encoding: "utf8", cwd });
}

function fileLinesAt(head, path, cwd) {
  const result = git(["show", `${head}:${path}`], cwd);
  if (result.status !== 0) return [];
  return result.stdout.split(/\r?\n/);
}

export function scanDiffAddedLines(diffText, options = {}) {
  const findings = [];
  const added = parseUnifiedDiff(diffText);
  const head = options.head ?? "HEAD";
  const cwd = options.cwd ?? process.cwd();
  const fileCache = new Map();
  for (const row of added) {
    const markdown = isMarkdownPath(row.path);
    let inFence = false;
    if (markdown) {
      if (!fileCache.has(row.path)) {
        const lines = fileLinesAt(head, row.path, cwd);
        fileCache.set(row.path, { lines, mask: fenceMask(lines) });
      }
      const cached = fileCache.get(row.path);
      const index = (row.line ?? 0) - 1;
      inFence = index >= 0 ? cached.mask[index] === true : false;
    }
    findings.push(...scanLine(row.text, row.path, { markdown, inFence }));
  }
  return findings;
}

export function scanCommitMessages(logText) {
  return scanTextBlock(logText, "commit", { prose: true });
}

export function scanPullRequest(title, body) {
  return [
    ...scanTextBlock(title, "pr-title", { prose: true }),
    ...scanTextBlock(body, "pr-body", { prose: true, markdown: true }),
  ];
}

export function collectFindings(input) {
  const findings = [];
  findings.push(...scanPullRequest(input.title ?? "", input.body ?? ""));
  findings.push(...scanCommitMessages(input.commits ?? ""));
  findings.push(
    ...scanDiffAddedLines(input.diff ?? "", {
      head: input.head ?? "HEAD",
      cwd: input.cwd ?? process.cwd(),
    }),
  );
  return findings;
}

export function formatFinding(finding) {
  const prefix = finding.severity === "warn" ? "::warning::" : "fail";
  return `${prefix} ${finding.rule} ${finding.location}`;
}

export function exitCodeFor(findings) {
  return findings.some((finding) => finding.severity === "fail") ? 1 : 0;
}

function parseArgs(argv) {
  const options = {
    base: process.env.BASE_SHA ?? "",
    head: process.env.HEAD_SHA ?? "HEAD",
    title: process.env.PR_TITLE ?? "",
    body: process.env.PR_BODY ?? "",
    cwd: process.cwd(),
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--base") {
      options.base = argv[i + 1] ?? "";
      i += 1;
    } else if (arg === "--head") {
      options.head = argv[i + 1] ?? "HEAD";
      i += 1;
    } else if (arg === "--title") {
      options.title = argv[i + 1] ?? "";
      i += 1;
    } else if (arg === "--body") {
      options.body = argv[i + 1] ?? "";
      i += 1;
    } else if (arg === "--cwd") {
      options.cwd = argv[i + 1] ?? process.cwd();
      i += 1;
    }
  }
  return options;
}

export function runHygiene(options) {
  const cwd = options.cwd ?? process.cwd();
  const base = options.base;
  const head = options.head || "HEAD";
  if (!base) {
    return {
      findings: [{ rule: "missing-base", location: "cli", severity: "fail" }],
      output: "fail missing-base cli\n",
    };
  }
  const log = git(["log", `${base}..${head}`, "--format=%B"], cwd);
  const diff = git(["diff", "--unified=0", "--no-color", `${base}..${head}`], cwd);
  if (log.status !== 0 || diff.status !== 0) {
    return { findings: [{ rule: "git-range", location: "cli", severity: "fail" }], output: "fail git-range cli\n" };
  }
  const findings = collectFindings({
    title: options.title ?? "",
    body: options.body ?? "",
    commits: log.stdout,
    diff: diff.stdout,
    head,
    cwd,
  });
  const output = findings.map(formatFinding).join("\n") + (findings.length ? "\n" : "");
  return { findings, output };
}

function isMain() {
  const self = fileURLToPath(import.meta.url);
  const invoked = process.argv[1] ? resolve(process.argv[1]) : "";
  return self === invoked;
}

if (isMain()) {
  const result = runHygiene(parseArgs(process.argv.slice(2)));
  if (result.output) process.stdout.write(result.output);
  process.exit(exitCodeFor(result.findings));
}
