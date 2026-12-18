import { spawn } from "node:child_process";
import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { join, sep } from "node:path";

const BROWSER_NAMES = ["google-chrome", "chromium", "chromium-browser", "brave"] as const;
const MAC_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

export const RUNS_DIR_NAME = ".visualizer-runs";
export const VIEWPORT = { width: 1280, height: 800 };

export type Shoot = (html: string, file: string) => Promise<void>;

export type ShotFile = { kind: "page" | "map"; file: string; url: string; alt: string };

export type CaptureResult = { shots: ShotFile[]; warning?: string };

export function runsRoot(cwd = process.cwd()): string {
  return join(cwd, RUNS_DIR_NAME);
}

function publicReason(error: unknown): string {
  const raw = error instanceof Error ? error.message : "";
  const cleaned = raw.replace(/\/\S+/g, "").replace(/\s+/g, " ").trim();
  return cleaned;
}

function htmlForFile(html: string): string {
  const css = join(process.cwd(), "apps/web/public/fonts/faces.css");
  if (!existsSync(css)) return html;
  return html.replace('href="/fonts/faces.css"', `href="file://${css}"`);
}

function commandOnPath(name: string, env: NodeJS.ProcessEnv): string | undefined {
  const path = env.PATH ?? "";
  const divider = process.platform === "win32" ? ";" : ":";
  for (const dir of path.split(divider)) {
    if (!dir) continue;
    const file = join(dir, name);
    if (existsSync(file)) return file;
  }
  return undefined;
}

export function findBrowser(
  env: NodeJS.ProcessEnv = process.env,
  platform = process.platform,
  macChrome = MAC_CHROME,
): string | undefined {
  const fromEnv = env.CHROME_PATH;
  if (fromEnv) {
    if (existsSync(fromEnv)) return fromEnv;
    const named = commandOnPath(fromEnv, env);
    if (named) return named;
  }
  for (const name of BROWSER_NAMES) {
    const found = commandOnPath(name, env);
    if (found) return found;
  }
  if (platform === "darwin" && existsSync(macChrome)) return macChrome;
  return undefined;
}

export async function chromeShoot(html: string, file: string): Promise<void> {
  const dir = join(file, "..");
  mkdirSync(dir, { recursive: true });
  const htmlFile = file.replace(/\.png$/, ".html");
  writeFileSync(htmlFile, htmlForFile(html));
  const chrome = findBrowser();
  if (!chrome) throw new Error("No Chromium-family browser was found.");
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      chrome,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-sandbox",
        "--hide-scrollbars",
        "--force-device-scale-factor=1",
        `--window-size=${VIEWPORT.width},${VIEWPORT.height}`,
        `--screenshot=${file}`,
        `file://${htmlFile}`,
      ],
      { stdio: "ignore" },
    );
    let watch: ReturnType<typeof setInterval> | undefined;
    const timer = setTimeout(() => {
      if (watch) clearInterval(watch);
      child.kill();
      if (existsSync(file) && statSync(file).size > 0) resolve();
      else reject(new Error("The browser timed out."));
    }, 15_000);
    watch = setInterval(() => {
      if (!existsSync(file) || statSync(file).size === 0) return;
      if (watch) clearInterval(watch);
      clearTimeout(timer);
      child.kill();
      resolve();
    }, 100);
    child.on("error", (error) => {
      clearTimeout(timer);
      if (watch) clearInterval(watch);
      reject(error);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (watch) clearInterval(watch);
      if (existsSync(file) && statSync(file).size > 0) resolve();
      else reject(new Error(`The browser did not write the screenshot (${code ?? "missing"}).`));
    });
  });
}

export async function captureViews(input: {
  runId: string;
  pageHtml?: string;
  mapHtml?: string;
  root?: string;
  shoot?: Shoot;
}): Promise<CaptureResult> {
  const shoot = input.shoot ?? chromeShoot;
  const dir = join(input.root ?? runsRoot(), input.runId);
  mkdirSync(dir, { recursive: true });
  const shots: ShotFile[] = [];
  const warnings: string[] = [];
  const views: { kind: "page" | "map"; html?: string; alt: string; missing: string }[] = [
    {
      kind: "page",
      html: input.pageHtml,
      alt: "Built page at verification",
      missing: "The built page screenshot was not captured.",
    },
    { kind: "map", html: input.mapHtml, alt: "Map at verification", missing: "The map screenshot was not captured." },
  ];
  for (const view of views) {
    if (!view.html) {
      if (view.kind === "page") warnings.push(view.missing);
      continue;
    }
    const name = view.kind === "page" ? "page.png" : "map.png";
    const file = join(dir, name);
    try {
      await shoot(view.html, file);
      shots.push({ kind: view.kind, file, url: `/runner/shots/${input.runId}/${name}`, alt: view.alt });
    } catch (error) {
      const reason = publicReason(error);
      warnings.push(reason ? `${view.missing} ${reason}` : view.missing);
    }
  }
  return { shots, warning: warnings.length > 0 ? warnings.join(" ") : undefined };
}

export function shotPath(pathname: string, root = runsRoot()): string | undefined {
  const match = /^\/runner\/shots\/([a-z0-9-]+)\/(page|map)\.png$/.exec(pathname);
  if (!match?.[1] || !match[2]) return undefined;
  const file = join(root, match[1], `${match[2]}.png`);
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`;
  if (!file.startsWith(prefix)) return undefined;
  return file;
}
