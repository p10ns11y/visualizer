import { useLayoutEffect, useRef, type ReactNode } from "react";

const narrow = "(max-width: 720px)";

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
      if (scale >= 0.999) {
        content.style.removeProperty("zoom");
        return;
      }
      content.style.zoom = String(scale);
      const used = content.getBoundingClientRect();
      const room = host.getBoundingClientRect();
      const fix = Math.min(1, room.width / Math.max(used.width, 1), room.height / Math.max(used.height, 1));
      if (fix < 0.999) content.style.zoom = String(scale * fix);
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
    <div className="fit-mock" ref={ref}>
      {children}
    </div>
  );
}
