import { afterEach } from "vite-plus/test";
import { resetDraftsForTests } from "./lib/draftSurfaces";
import { forgetRunnerLink } from "./lib/runner-link";

// jsdom has no layout. ui-sdk's caret-anchored menus measure text ranges, so give ranges an empty box.
if (typeof Range !== "undefined" && !Range.prototype.getBoundingClientRect) {
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
  Range.prototype.getClientRects = () =>
    ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
}

// jsdom lacks the observer and Web Animations APIs ui-sdk touch sheets use.
if (typeof globalThis.IntersectionObserver === "undefined") {
  globalThis.IntersectionObserver = class IntersectionObserver {
    readonly root = null;
    readonly rootMargin = "0px";
    readonly thresholds = [0];
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof globalThis.IntersectionObserver;
}

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof globalThis.ResizeObserver;
}

if (typeof Element !== "undefined" && !Element.prototype.animate) {
  Element.prototype.animate = () =>
    ({
      finished: Promise.resolve(),
      playState: "finished",
      onfinish: null,
      oncancel: null,
      cancel() {},
      finish() {},
      pause() {},
      play() {},
      commitStyles() {},
      addEventListener() {},
      removeEventListener() {},
    }) as unknown as Animation;
}

// Node 25 and later have their own Web Storage, empty without --localstorage-file, and it hides jsdom's.
const dom = (globalThis as unknown as { jsdom?: { window: Window } }).jsdom;
for (const key of ["localStorage", "sessionStorage"] as const) {
  if (dom && !globalThis[key]?.getItem)
    Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true });
}

beforeEach(() => {
  try {
    localStorage.removeItem("visualizer:current:v1");
    localStorage.removeItem("visualizer:projects:v1");
    sessionStorage.removeItem("visualizer:session-rev:v1");
  } catch {
    /* storage unavailable */
  }
});

afterEach(() => {
  resetDraftsForTests();
  // An ended session is sticky by design (INV-022), so each test starts with no runner link.
  forgetRunnerLink();
});
