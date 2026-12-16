export function stripTrailingNextOnPath(text: string): string {
  const lines = text.split("\n");
  let end = lines.length;
  while (end > 0 && (lines[end - 1] ?? "").trim() === "") end -= 1;
  const last = (lines[end - 1] ?? "").trim();
  if (end > 0 && last.startsWith("Next on path:")) return lines.slice(0, end - 1).join("\n").replace(/\s+$/, "");
  return text;
}
