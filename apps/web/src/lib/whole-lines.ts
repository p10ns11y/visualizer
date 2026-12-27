import { useLayoutEffect, type RefObject } from "react";

/** A text line box, in px from the top of its scroll container's visible box. */
export type Line = { top: number; bottom: number };

const crosses = (l: Line, top: number, bottom: number) => l.bottom > top + 0.5 && l.top < bottom - 0.5;

/**
 * The visible band of a box `height` px tall that slices no text line (INV-023). A line cut by the
 * top edge moves the band's top below it; a line cut by the bottom edge moves the band's bottom
 * above it, until no line crosses either edge. An empty band means no whole line fits.
 */
export function wholeLineBand(lines: readonly Line[], height: number): Line {
  let top = 0;
  let bottom = height;
  for (let moved = true; moved && top < bottom;) {
    moved = false;
    for (const l of lines) {
      if (!crosses(l, top, bottom)) continue;
      if (l.top < top - 0.5) {
        top = Math.min(bottom, l.bottom);
        moved = true;
      }
      if (l.bottom > bottom + 0.5) {
        bottom = Math.max(top, l.top);
        moved = true;
      }
    }
  }
  return { top, bottom };
}

/** Controls whose border box counts as one line, so a row's border never peeks without its text. */
const WHOLE_BOXES = 'button, [role="radio"], [data-whole-box]';

function measureLines(el: HTMLElement): Line[] {
  const box = el.getBoundingClientRect();
  const lines: Line[] = [];
  for (const node of Array.from(el.querySelectorAll(WHOLE_BOXES))) {
    if (node.closest(".sr-only")) continue;
    const r = node.getBoundingClientRect();
    if (r.height >= 1 && r.width >= 1) lines.push({ top: r.top - box.top, bottom: r.bottom - box.top });
  }
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim() || node.parentElement?.closest(".sr-only")) continue;
    range.selectNodeContents(node);
    for (const r of Array.from(range.getClientRects?.() ?? [])) {
      if (r.height >= 1 && r.width >= 1) lines.push({ top: r.top - box.top, bottom: r.bottom - box.top });
    }
  }
  return lines;
}

/**
 * Masks any text line or control box that a scroll container's top or bottom edge would slice, so rows show whole
 * or not at all, and reports the band in data-cut-top / data-cut-bottom plus data-more="below"
 * while content continues past the bottom edge. jsdom has no layout, so this is a no-op there.
 */
export function useWholeLines(ref: RefObject<HTMLElement | null>, deps: readonly unknown[]) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let frame = 0;
    const apply = () => {
      frame = 0;
      const height = el.clientHeight;
      if (!height) return;
      const band = wholeLineBand(measureLines(el), height);
      const masked = band.top < band.bottom && (band.top > 0 || band.bottom < height);
      el.style.maskImage = masked
        ? `linear-gradient(to bottom, transparent ${band.top}px, black ${band.top}px, black ${band.bottom}px, transparent ${band.bottom}px)`
        : "";
      if (masked) {
        el.setAttribute("data-cut-top", String(band.top));
        el.setAttribute("data-cut-bottom", String(band.bottom));
      } else {
        el.removeAttribute("data-cut-top");
        el.removeAttribute("data-cut-bottom");
      }
      const more = el.scrollHeight - el.scrollTop - height > 1;
      if (more) el.setAttribute("data-more", "below");
      else el.removeAttribute("data-more");
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(apply);
    };
    apply();
    const resize = new ResizeObserver(schedule);
    resize.observe(el);
    for (const child of Array.from(el.children)) resize.observe(child);
    el.addEventListener("scroll", schedule, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      resize.disconnect();
      el.removeEventListener("scroll", schedule);
    };
  }, deps);
}
