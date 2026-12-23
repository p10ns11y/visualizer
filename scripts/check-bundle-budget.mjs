import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const DIST = join(ROOT, "apps/web/dist");

export const BUDGETS = {
  jsRaw: 16_000_000,
  jsGzip: 5_500_000,
  cssRaw: 600_000,
  cssGzip: 96_000,
};

function walk(dir, files = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path, files);
    else files.push(path);
  }
  return files;
}

function measure(files) {
  let raw = 0;
  let gzip = 0;
  for (const file of files) {
    const buf = readFileSync(file);
    raw += buf.length;
    gzip += gzipSync(buf).length;
  }
  return { count: files.length, raw, gzip };
}

function report(label, measured, budget) {
  const line = `${label}: measured ${measured} budget ${budget}`;
  process.stdout.write(`${line}\n`);
  if (measured > budget) {
    process.stdout.write(`::warning::${label} ${measured} exceeds warning budget ${budget}\n`);
    return true;
  }
  return false;
}

function main() {
  if (!existsSync(join(DIST, "index.html"))) {
    process.stderr.write("apps/web/dist is missing; run pnpm exec vp run build first\n");
    process.exit(1);
  }
  const files = walk(DIST);
  const js = measure(files.filter((file) => file.endsWith(".js")));
  const css = measure(files.filter((file) => file.endsWith(".css")));
  if (js.count === 0 || css.count === 0) {
    process.stderr.write("built JS or CSS output is missing\n");
    process.exit(1);
  }
  process.stdout.write(
    `bundle js ${js.count} files raw ${js.raw} gzip ${js.gzip}; css ${css.count} files raw ${css.raw} gzip ${css.gzip}\n`,
  );
  report("js raw", js.raw, BUDGETS.jsRaw);
  report("js gzip", js.gzip, BUDGETS.jsGzip);
  report("css raw", css.raw, BUDGETS.cssRaw);
  report("css gzip", css.gzip, BUDGETS.cssGzip);
}

const invoked = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (invoked) main();
