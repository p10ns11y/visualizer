import type { Page } from "@playwright/test";
import { gemIds, gems } from "../../packages/core/src/view/tokens.js";

export type Breach = { check: string; where: string; detail: string };

const rgb = (hex: string): string => `${Number.parseInt(hex.slice(1, 3), 16)},${Number.parseInt(hex.slice(3, 5), 16)},${Number.parseInt(hex.slice(5, 7), 16)}`;

export const mids = gemIds.flatMap((id) => [
  { id, key: rgb(gems[id].mid) },
  { id, key: rgb(gems[id].dark.mid) },
]);

export const spriteSelector = "[data-sprite], [data-stage-mark], .build-tick, [data-gem], .gap-pip";

export async function walk(page: Page): Promise<{ seen: number; breaches: Breach[] }> {
  return page.evaluate(
    ({ mids, spriteSelector }) => {
      const breaches: { check: string; where: string; detail: string }[] = [];
      const parse = (value: string): [number, number, number, number] => {
        const m = /rgba?\(([^)]+)\)/.exec(value);
        if (!m) return [0, 0, 0, 0];
        const p = (m[1] ?? "").split(/[,\s/]+/).filter(Boolean).map(Number);
        return [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0, p[3] ?? 1];
      };
      const over = (top: number[], under: number[]): [number, number, number, number] => {
        const a = top[3] ?? 1;
        return [0, 1, 2].map((i) => (top[i] ?? 0) * a + (under[i] ?? 0) * (1 - a)).concat(1) as [number, number, number, number];
      };
      const lin = (v: number) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      };
      const lum = (c: number[]) => 0.2126 * lin(c[0] ?? 0) + 0.7152 * lin(c[1] ?? 0) + 0.0722 * lin(c[2] ?? 0);
      const ratio = (a: number[], b: number[]) => {
        const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
        return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
      };
      const name = (el: Element) => {
        const id = el.id ? `#${el.id}` : "";
        const cls = el.classList.length ? `.${[...el.classList].slice(0, 2).join(".")}` : "";
        return `${el.tagName.toLowerCase()}${id}${cls}`;
      };
      const midOf = (c: number[]) => mids.find((m) => m.key === `${c[0]},${c[1]},${c[2]}`);
      const background = (el: Element): { colour: [number, number, number, number]; image: boolean } => {
        const chain: Element[] = [];
        for (let node: Element | null = el; node; node = node.parentElement) chain.push(node);
        let colour: [number, number, number, number] = [255, 255, 255, 1];
        let image = false;
        for (const node of chain.reverse()) {
          const style = getComputedStyle(node);
          if (style.backgroundImage !== "none") image = true;
          const bg = parse(style.backgroundColor);
          if (bg[3] > 0) colour = over(bg, colour);
        }
        return { colour, image };
      };
      const visible = (el: Element) => (el as HTMLElement).checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? true;
      let seen = 0;

      for (const el of document.body.querySelectorAll("*")) {
        if (/^(script|style|noscript|svg|path|polygon)$/i.test(el.tagName)) continue;
        const direct = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "");
        if (!direct || !visible(el)) continue;
        seen += 1;
        const style = getComputedStyle(el);
        const text = parse(style.color);
        const hit = midOf(text);
        if (hit) breaches.push({ check: "mid-as-text", where: name(el), detail: `${style.color} is the ${hit.id} mid` });
        const behind: Element[] = [];
        for (let node: Element | null = el; node; node = node.parentElement) {
          const bg = parse(getComputedStyle(node).backgroundColor);
          if (bg[3] > 0) behind.push(node);
          if (bg[3] === 1) break;
        }
        for (const node of behind) {
          const bg = parse(getComputedStyle(node).backgroundColor);
          const found = midOf(bg);
          if (found) breaches.push({ check: found.id === "citrine" ? "citrine-behind-type" : "mid-behind-type", where: `${name(el)} on ${name(node)}`, detail: `${getComputedStyle(node).backgroundColor} is the ${found.id} mid` });
        }
        const disabled = el.closest(":disabled, [aria-disabled='true']") !== null;
        const bg = background(el);
        if (!disabled && !bg.image && text[3] > 0) {
          const fg = over(text, bg.colour);
          const size = Number.parseFloat(style.fontSize);
          const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
          const r = ratio(fg, bg.colour);
          if (r < (large ? 3 : 4.5)) breaches.push({ check: "text-contrast", where: name(el), detail: `${r.toFixed(2)} (${style.color} on rgb(${bg.colour.slice(0, 3).map(Math.round).join(",")}))` });
        }
      }

      for (const el of document.body.querySelectorAll("input, textarea, select")) {
        const type = (el as HTMLInputElement).type;
        if (/^(hidden|checkbox|radio|submit|button|range|file|color)$/.test(type) || !visible(el)) continue;
        seen += 1;
        const style = getComputedStyle(el);
        const edge = parse(style.borderTopColor);
        const parent = background(el.parentElement ?? el);
        const own = over(parse(style.backgroundColor), parent.colour);
        const width = Number.parseFloat(style.borderTopWidth);
        const low = [ratio(over(edge, own), own), ratio(over(edge, parent.colour), parent.colour)].reduce((a, b) => Math.min(a, b));
        if (width === 0 || style.borderTopStyle === "none") breaches.push({ check: "control-edge", where: name(el), detail: "no border" });
        else if (low < 3) breaches.push({ check: "control-edge", where: name(el), detail: `${low.toFixed(2)} (${style.borderTopColor})` });
      }

      for (const el of document.body.querySelectorAll(spriteSelector)) {
        seen += 1;
        if ((el.textContent ?? "").trim() !== "") breaches.push({ check: "sprite-text", where: name(el), detail: JSON.stringify((el.textContent ?? "").trim().slice(0, 30)) });
      }
      return { seen, breaches };
    },
    { mids, spriteSelector },
  );
}
