import { useEffect, useState } from "react";

export type Role = "tablet" | "desktop" | "mobile";

export type Pointer = { coarse: boolean; anyFine: boolean; width: number };

export const MOBILE_MAX = 599;
export const DESKTOP_MIN = 1024;

export function deviceRole({ coarse, anyFine, width }: Pointer): Role {
  if (width <= MOBILE_MAX) return "mobile";
  if (coarse) return "tablet";
  return width >= DESKTOP_MIN || anyFine ? "desktop" : "tablet";
}

function readPointer(): Pointer {
  const query = (q: string) => typeof window.matchMedia === "function" && window.matchMedia(q).matches;
  return { coarse: query("(pointer: coarse)"), anyFine: query("(any-pointer: fine)"), width: window.innerWidth };
}

export function useDeviceRole(): Role {
  const [role, setRole] = useState<Role>(() => deviceRole(readPointer()));
  useEffect(() => {
    const update = () => setRole(deviceRole(readPointer()));
    const lists = ["(pointer: coarse)", "(any-pointer: fine)"]
      .filter(() => typeof window.matchMedia === "function")
      .map((q) => window.matchMedia(q));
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
