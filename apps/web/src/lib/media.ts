import { useEffect, useState, useSyncExternalStore } from "react";

export type Role = "tablet" | "desktop" | "mobile";
export type RoleOverride = "auto" | Role;
export type Pointer = { coarse: boolean; anyFine: boolean; width: number };
export const [MOBILE_MAX, DESKTOP_MIN] = [599, 1024] as const;
export const ROLE_OVERRIDE_KEY = "visualizer:role-override:v1";

const hasMM = () => typeof window.matchMedia === "function";
const match = (q: string) => hasMM() && window.matchMedia(q).matches;

function isRoleOverride(value: unknown): value is RoleOverride {
  return value === "auto" || value === "desktop" || value === "tablet" || value === "mobile";
}

function readStoredRoleOverride(): RoleOverride {
  if (typeof window === "undefined") return "auto";
  try {
    const raw = localStorage.getItem(ROLE_OVERRIDE_KEY);
    return isRoleOverride(raw) ? raw : "auto";
  } catch {
    return "auto";
  }
}

let currentRoleOverride: RoleOverride = readStoredRoleOverride();
const roleOverrideListeners = new Set<() => void>();

export function getRoleOverride(): RoleOverride {
  return currentRoleOverride;
}

export function setRoleOverride(next: RoleOverride): void {
  if (!isRoleOverride(next) || next === currentRoleOverride) return;
  currentRoleOverride = next;
  try {
    if (next === "auto") localStorage.removeItem(ROLE_OVERRIDE_KEY);
    else localStorage.setItem(ROLE_OVERRIDE_KEY, next);
  } catch {
    // Ignore storage failures in restricted browsing contexts.
  }
  for (const listener of roleOverrideListeners) listener();
}

export function subscribeRoleOverride(listener: () => void): () => void {
  roleOverrideListeners.add(listener);
  return () => roleOverrideListeners.delete(listener);
}

export function useRoleOverride(): RoleOverride {
  return useSyncExternalStore(subscribeRoleOverride, getRoleOverride, () => "auto");
}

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
  const [detected, setDetected] = useState<Role>(() => deviceRole(readPointer()));
  const override = useRoleOverride();
  useEffect(() => {
    const update = () => setDetected(deviceRole(readPointer()));
    const lists = hasMM() ? ["(pointer: coarse)", "(any-pointer: fine)"].map((q) => window.matchMedia(q)) : [];
    window.addEventListener("resize", update);
    for (const l of lists) l.addEventListener("change", update);
    return () => {
      window.removeEventListener("resize", update);
      for (const l of lists) l.removeEventListener("change", update);
    };
  }, []);
  const role: Role = override === "auto" ? detected : override;
  useEffect(() => {
    document.documentElement.dataset.role = role;
    if (override === "auto") delete document.documentElement.dataset.roleOverride;
    else document.documentElement.dataset.roleOverride = override;
  }, [role, override]);
  return role;
}

export function downloadText(filename: string, text: string, mimeType = "text/plain") {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  Object.assign(document.createElement("a"), { href: url, download: filename }).click();
  URL.revokeObjectURL(url);
}
