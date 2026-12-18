import { useEffect, useState } from "react";

export type Role = "tablet" | "desktop" | "mobile";
export type Pointer = { coarse: boolean; anyFine: boolean; width: number };
export const MOBILE_MAX = 599;
export const DESKTOP_MIN = 1024;

const match = (q: string) => typeof window.matchMedia === "function" && window.matchMedia(q).matches;

export function useMedia(query: string): boolean {
  const [on, setOn] = useState(() => match(query));
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return undefined;
    const list = window.matchMedia(query);
    const update = () => setOn(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, [query]);
  return on;
}

export const useNarrow = () => useMedia("(max-width: 767px)");

export function deviceRole({ coarse, anyFine, width }: Pointer): Role {
  if (width <= MOBILE_MAX) return "mobile";
  if (coarse) return "tablet";
  return width >= DESKTOP_MIN || anyFine ? "desktop" : "tablet";
}

const readPointer = (): Pointer => ({
  coarse: match("(pointer: coarse)"),
  anyFine: match("(any-pointer: fine)"),
  width: window.innerWidth,
});

export function useDeviceRole(): Role {
  const [role, setRole] = useState<Role>(() => deviceRole(readPointer()));
  useEffect(() => {
    const update = () => setRole(deviceRole(readPointer()));
    const lists =
      typeof window.matchMedia === "function"
        ? ["(pointer: coarse)", "(any-pointer: fine)"].map((q) => window.matchMedia(q))
        : [];
    window.addEventListener("resize", update);
    for (const list of lists) list.addEventListener("change", update);
    return () => {
      window.removeEventListener("resize", update);
      for (const list of lists) list.removeEventListener("change", update);
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.role = role;
  }, [role]);
  return role;
}

export function downloadText(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
