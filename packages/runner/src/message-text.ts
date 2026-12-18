const PATH_LINE = "Next on path:";

export function stripTrailingNextOnPath(text: string): string {
  const lines = text.split("\n");
  let end = lines.length;
  while (end > 0 && (lines[end - 1] ?? "").trim() === "") end -= 1;
  const last = (lines[end - 1] ?? "").trim();
  if (end > 0 && last.startsWith(PATH_LINE))
    return lines
      .slice(0, end - 1)
      .join("\n")
      .replace(/\s+$/, "");
  return text;
}

export function mightBePathLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length === 0) return false;
  if (trimmed.startsWith(PATH_LINE)) return true;
  return PATH_LINE.startsWith(trimmed);
}
