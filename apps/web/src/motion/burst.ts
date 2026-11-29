import { burstTokens, gems, type GemId } from "@visualizer/core";
import { reducedMotion } from "./reduce.js";

export type BurstMoment = "firstAnswer" | "lastGapClosed" | "done" | "agentTouch";

const fired = new Set<BurstMoment>();

const gemForMoment: Record<BurstMoment, GemId> = {
  firstAnswer: "citrine",
  lastGapClosed: "peridot",
  done: "pearl",
  agentTouch: "aquamarine",
};

export function clearBursts(): void {
  fired.clear();
}

function drift(index: number): [number, number] {
  const side = index % 2 === 0 ? -1 : 1;
  return [side * (10 + index * 7), -14 - index * 5];
}

function chip(layer: HTMLElement, gem: GemId, size: number, left: number, top: number): HTMLElement {
  const tone = gems[gem];
  const el = document.createElement("span");
  el.dataset.gemChip = gem;
  el.style.position = "absolute";
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
  el.style.width = `${size}px`;
  el.style.height = `${size}px`;
  el.style.marginLeft = `${-size / 2}px`;
  el.style.marginTop = `${-size / 2}px`;
  el.style.pointerEvents = "none";
  el.innerHTML = `<svg viewBox="0 0 12 12" width="${size}" height="${size}" aria-hidden="true"><polygon points="6,0.7 11,3.5 11,8.5 6,11.3 1,8.5 1,3.5" fill="${tone.mid}"></polygon><polygon points="6,0.7 11,3.5 6,6 1,3.5" fill="${tone.light}"></polygon></svg>`;
  layer.append(el);
  return el;
}

export function burst(layer: HTMLElement, from: DOMRect, moment: BurstMoment): void {
  if (document.hidden || fired.has(moment)) return;
  if (typeof HTMLElement.prototype.animate !== "function") return;
  fired.add(moment);
  const reduce = reducedMotion();
  const gem = gemForMoment[moment];
  const sizes = burstTokens.sizePx[moment];
  const count = reduce ? 1 : burstTokens.count[moment];
  const duration = reduce
    ? burstTokens.reducedMs
    : moment === "agentTouch"
      ? burstTokens.agentDurationMs
      : burstTokens.durationMs;
  for (let index = 0; index < count; index += 1) {
    const size = sizes[index] ?? sizes[sizes.length - 1] ?? 10;
    const spread = (index - (count - 1) / 2) * 16;
    const el = chip(layer, gem, size, from.left + from.width / 2 + spread, from.top + 8);
    const [dx, dy] = drift(index);
    const animation = el.animate(
      reduce
        ? [{ opacity: 1 }, { opacity: 1, offset: 0.7 }, { opacity: 0 }]
        : [
            { transform: `translate(${dx}px, ${dy}px) scale(0) rotate(-12deg)`, opacity: 0 },
            {
              transform: `translate(${dx}px, ${dy - 8}px) scale(1) rotate(0deg)`,
              opacity: 1,
              offset: 0.35,
            },
            { transform: `translate(${dx}px, ${dy - 18}px) scale(0.7) rotate(10deg)`, opacity: 0 },
          ],
      {
        duration,
        delay: index * burstTokens.staggerMs,
        easing: "cubic-bezier(0.16, 1, 0.3, 1)",
        fill: "both",
      },
    );
    void animation.finished.then(
      () => el.remove(),
      () => el.remove(),
    );
  }
}
