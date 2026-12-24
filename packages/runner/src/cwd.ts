import { lstatSync, mkdirSync, realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, resolve, sep } from "node:path";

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
  if (target === root) return true;
  const prefix = root.endsWith(sep) ? root : root + sep;
  return target.startsWith(prefix);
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
  if (root !== undefined && !isInsideRoot(root, found.cwd)) return fail("cwd is outside the workspace root");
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
  const parent = resolveWorkspaceDir(parentInput, root);
  if (!parent.ok) return parent;
  const relative = nameInput.includes("/") || nameInput.includes("\\");
  if (relative ? !confinedRelative(nameInput) : !cleanName(nameInput)) return fail("folder name is invalid");
  const target = resolve(parent.cwd, nameInput);
  if (!isInsideRoot(root, target) || !isInsideRoot(parent.cwd, target)) return fail("folder name is invalid");
  const existingParent = relative ? dirname(target) : parent.cwd;
  const parentReal = resolveWorkspaceDir(existingParent, root);
  if (!parentReal.ok) return fail("parent folder was not found");
  try {
    const listed = lstatSync(target);
    if (listed.isSymbolicLink()) {
      const real = realpathSync(target);
      if (!isInsideRoot(root, real)) return fail("cwd is outside the workspace root");
    }
    if (!statSync(target).isDirectory()) return fail("cwd must be a folder");
    return resolveWorkspaceDir(target, root);
  } catch {
    try {
      mkdirSync(target);
    } catch {
      return fail("folder could not be created");
    }
  }
  const created = resolveWorkspaceDir(target, root);
  if (!created.ok) return created;
  if (!isInsideRoot(root, created.cwd)) return fail("cwd is outside the workspace root");
  return created;
}
