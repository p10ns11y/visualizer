import { lstatSync, mkdirSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { createSandboxBoundary, isPathWithinBoundary, type SandboxBoundary } from "./sandboxBoundary";

export type CwdOk = { ok: true; cwd: string };
export type CwdErr = { ok: false; error: string };
export type CwdResult = CwdOk | CwdErr;

const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

function fail(error: string): CwdErr {
  return { ok: false, error };
}

function hasNul(value: string): boolean {
  return value.includes("\0");
}

function segments(value: string): string[] {
  return value.split(/[/\\]/).filter((part) => part.length > 0);
}

function hasTraversal(value: string): boolean {
  return segments(value).includes("..");
}

export function isInsideRoot(root: string, target: string): boolean {
  return isPathWithinBoundary(root, target);
}

function readRealDir(resolved: string): CwdResult {
  let real: string;
  try {
    real = realpathSync(resolved);
  } catch {
    return fail("cwd folder was not found");
  }
  try {
    if (!statSync(real).isDirectory()) return fail("cwd must be a folder");
  } catch {
    return fail("cwd folder was not found");
  }
  return { ok: true, cwd: real };
}

export function resolveWorkspaceDir(input: unknown, root?: string): CwdResult {
  if (typeof input !== "string" || input.trim().length === 0) return fail("cwd must be a folder path");
  if (hasNul(input)) return fail("cwd path is invalid");
  if (hasTraversal(input)) return fail("cwd path is invalid");
  let resolved: string;
  try {
    resolved = resolve(input);
  } catch {
    return fail("cwd path is invalid");
  }
  const found = readRealDir(resolved);
  if (!found.ok) return found;
  if (root !== undefined) {
    let boundary: SandboxBoundary;
    try {
      boundary = createSandboxBoundary(root, { origin: "cwd.resolveWorkspaceDir" });
    } catch {
      return fail("cwd is outside the workspace root");
    }
    const checked = boundary.checkPath(resolved, { origin: "cwd.resolveWorkspaceDir" });
    if (!checked.ok) return fail("cwd is outside the workspace root");
  }
  return found;
}

export function resolveWorkspaceRoot(input: unknown = process.cwd()): CwdResult {
  return resolveWorkspaceDir(input);
}

function cleanName(name: string): boolean {
  if (hasNul(name) || name.includes("/") || name.includes("\\")) return false;
  if (name === "." || name === "..") return false;
  return SEGMENT.test(name);
}

function confinedRelative(path: string): boolean {
  if (hasNul(path) || isAbsolute(path) || hasTraversal(path)) return false;
  const parts = segments(path);
  return parts.length > 0 && parts.every((part) => SEGMENT.test(part));
}

export function createWorkspaceFolder(parentInput: unknown, nameInput: unknown, root: string): CwdResult {
  if (typeof nameInput !== "string" || nameInput.length === 0) return fail("folder name is required");
  let boundary: SandboxBoundary;
  try {
    boundary = createSandboxBoundary(root, { origin: "cwd.createWorkspaceFolder" });
  } catch {
    return fail("cwd is outside the workspace root");
  }
  const parent = resolveWorkspaceDir(parentInput, root);
  if (!parent.ok) return parent;
  const relative = nameInput.includes("/") || nameInput.includes("\\");
  if (relative ? !confinedRelative(nameInput) : !cleanName(nameInput)) return fail("folder name is invalid");
  const parts = relative ? segments(nameInput) : [nameInput];
  if (parts.length === 0 || parts.some((part) => !cleanName(part))) return fail("folder name is invalid");
  let current = parent.cwd;
  for (const part of parts) {
    const next = resolve(current, part);
    const checked = boundary.checkPath(next, {
      origin: "cwd.createWorkspaceFolder",
      rejectSymlinks: true,
    });
    if (!checked.ok || !isInsideRoot(parent.cwd, next) || !isInsideRoot(current, next)) {
      return fail("folder name is invalid");
    }
    try {
      const listed = lstatSync(next);
      if (listed.isSymbolicLink()) return fail("folder name is invalid");
      if (!listed.isDirectory()) return fail("cwd must be a folder");
    } catch {
      try {
        mkdirSync(next);
      } catch {
        return fail("folder could not be created");
      }
    }
    const descended = readRealDir(next);
    if (!descended.ok) return descended;
    const verified = boundary.checkPath(descended.cwd, {
      origin: "cwd.createWorkspaceFolder",
      rejectSymlinks: true,
    });
    if (!verified.ok || !isInsideRoot(current, descended.cwd)) {
      return fail("cwd is outside the workspace root");
    }
    current = descended.cwd;
  }
  return { ok: true, cwd: current };
}
