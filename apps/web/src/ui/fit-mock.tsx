import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

const narrow = "(max-width: 720px)";
const phone = "(max-width: 339px)";
const phoneZoomFloor = 0.8;
const scrollKeys = new Set(["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "PageDown", "PageUp", "Home", "End"]);

function keepFocusedNodeInFrame(event: KeyboardEvent<HTMLDivElement>) {
  if (!scrollKeys.has(event.key) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const target = event.target;
  if (!(target instanceof HTMLElement) || target.closest(".board [data-element]") === null) return;
  const host = event.currentTarget;
  if (host.scrollHeight <= host.clientHeight || host.closest(".edit") === null) return;
  event.preventDefault();
}

export function FitMockup({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = ref.current;
    if (host === null || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(narrow);
    const contentOf = () => host.querySelector(".board-card, .page-stub, [data-slot='preview-frame']");
    const apply = () => {
      const content = contentOf();
      if (!(content instanceof HTMLElement)) return;
      if (!media.matches || host.clientWidth < 1 || host.clientHeight < 1) {
        content.style.removeProperty("zoom");
        return;
      }
      content.style.zoom = "1";
      const scale = Math.min(
        1,
        host.clientWidth / Math.max(content.scrollWidth, 1),
        host.clientHeight / Math.max(content.scrollHeight, 1),
      );
      const floor = window.matchMedia(phone).matches && host.closest(".edit") !== null ? phoneZoomFloor : 0;
      const fitted = Math.max(scale, floor);
      if (fitted >= 0.999) {
        content.style.removeProperty("zoom");
        return;
      }
      content.style.zoom = String(fitted);
      const used = content.getBoundingClientRect();
      const room = host.getBoundingClientRect();
      const fix = Math.min(1, room.width / Math.max(used.width, 1), room.height / Math.max(used.height, 1));
      if (fix < 0.999) content.style.zoom = String(Math.max(fitted * fix, floor));
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(host);
    media.addEventListener("change", apply);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", apply);
      const content = contentOf();
      if (content instanceof HTMLElement) content.style.removeProperty("zoom");
    };
  }, []);
  return (
    <div className="fit-mock" ref={ref} onKeyDown={keepFocusedNodeInFrame}>
      {children}
    </div>
  );
}
