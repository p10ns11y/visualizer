import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findBrowser } from "./capture";

function bin(name: string): { dir: string; file: string } {
  const dir = mkdtempSync(join(tmpdir(), "visualizer-browser-"));
  const file = join(dir, name);
  writeFileSync(file, "");
  return { dir, file };
}

describe("findBrowser", () => {
  it("tries CHROME_PATH, then google-chrome, chromium, chromium-browser, brave, then the mac Chrome app", () => {
    const chrome = bin("google-chrome");
    const chromium = bin("chromium");
    const chosen = bin("chosen");
    const mac = bin("Google Chrome");
    expect(findBrowser({ CHROME_PATH: chosen.file, PATH: chromium.dir }, "linux", mac.file)).toBe(chosen.file);
    expect(findBrowser({ PATH: `${chrome.dir}:${chromium.dir}` }, "linux", mac.file)).toBe(chrome.file);
    expect(findBrowser({ PATH: chromium.dir }, "linux", mac.file)).toBe(chromium.file);
    const named = bin("chromium-browser");
    expect(findBrowser({ PATH: named.dir }, "linux", mac.file)).toBe(named.file);
    const brave = bin("brave");
    expect(findBrowser({ PATH: brave.dir }, "darwin", mac.file)).toBe(brave.file);
    expect(findBrowser({ PATH: "" }, "darwin", mac.file)).toBe(mac.file);
    expect(findBrowser({ PATH: "", CHROME_PATH: join(chrome.dir, "missing") }, "linux", mac.file)).toBeUndefined();
  });
});
