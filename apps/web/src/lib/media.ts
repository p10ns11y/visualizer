import { useEffect, useState } from "react";

export type Role = "tablet" | "desktop" | "mobile";
export type Pointer = { coarse: boolean; anyFine: boolean; width: number };
export const [MOBILE_MAX, DESKTOP_MIN] = [599, 1024] as const;

const hasMM = () => typeof window.matchMedia === "function";
const match = (q: string) => hasMM() && window.matchMedia(q).matches;

export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => match(query));
  useEffect(() => {
    if (!hasMM()) return undefined;
    const list = window.matchMedia(query);
    const update = () => setOn(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return on;
}

export const useNarrow = () => useMedia("(max-width: 767px)");

export const deviceRole = ({ coarse, anyFine, width }: Pointer): Role =>
  width <= MOBILE_MAX ? "mobile" : coarse ? "tablet" : width >= DESKTOP_MIN || anyFine ? "desktop" : "tablet";

const readPointer = (): Pointer => ({
  coarse: match("(pointer: coarse)"),
  anyFine: match("(any-pointer: fine)"),
  width: window.innerWidth,
});

export function useDeviceRole(): Role {
  const [role, setRole] = useState<Role>(() => deviceRole(readPointer()));
  useEffect(() => {
    const update = () => setRole(deviceRole(readPointer()));
    const lists = hasMM() ? ["(pointer: coarse)", "(any-pointer: fine)"].map((q) => window.matchMedia(q)) : [];
    window.addEventListener("resize", update);
    for (const l of lists) l.addEventListener("change", update);
    return () => {
      window.removeEventListener("resize", update);
      for (const l of lists) l.removeEventListener("change", update);
    };
  }, []);
  useEffect(() => void (document.documentElement.dataset.role = role), [role]);
  return role;
}

export function downloadText(filename: string, text: string, mimeType = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  Object.assign(document.createElement("a"), { href: url, download: filename }).click();
  URL.revokeObjectURL(url);
}
