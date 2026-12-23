// jsdom has no layout. ui-sdk's caret-anchored menus measure text ranges, so give ranges an empty box.
if (typeof Range !== "undefined" && !Range.prototype.getBoundingClientRect) {
  Range.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 0, 0);
  Range.prototype.getClientRects = () =>
    ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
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
  } catch {
    /* storage unavailable */
  }
});
