// Second boundary for server-rendered stage markup. The runner already refuses anything outside the catalog;
// this rebuilds the DOM from an allowlist so even a compromised runner response cannot add script, handlers,
// links, styles or unknown classes. Nothing is ever assigned to innerHTML.
const TAGS = new Set(["SECTION", "H3", "P", "DIV", "SPAN", "HR"]);
const DATA = new Set(["data-slot", "data-step", "data-variant", "data-tone"]);
const CLASS_TOKEN = /^(?:stage|type)-[a-z-]{1,32}$/;
const DATA_VALUE = /^[a-z0-9-]{1,32}$/;

function copy(source: Node, into: Node, doc: Document, depth: number): void {
  if (depth > 8) return;
  for (const child of Array.from(source.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      into.appendChild(doc.createTextNode(child.textContent ?? ""));
      continue;
    }
    if (!(child instanceof Element) || !TAGS.has(child.tagName)) continue;
    const el = doc.createElement(child.tagName.toLowerCase());
    const classes = (child.getAttribute("class") ?? "").split(/\s+/).filter((t) => CLASS_TOKEN.test(t));
    if (classes.length > 0) el.setAttribute("class", classes.join(" "));
    for (const name of DATA) {
      const value = child.getAttribute(name);
      if (value !== null && DATA_VALUE.test(value)) el.setAttribute(name, value);
    }
    if (child.getAttribute("role") === "note") el.setAttribute("role", "note");
    copy(child, el, doc, depth + 1);
    into.appendChild(el);
  }
}

export function stageFragment(html: string, doc: Document = document): DocumentFragment {
  const parsed = new DOMParser().parseFromString(`<!doctype html><body>${html}`, "text/html");
  const out = doc.createDocumentFragment();
  copy(parsed.body, out, doc, 0);
  return out;
}
