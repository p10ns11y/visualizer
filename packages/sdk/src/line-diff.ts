export type DiffKind = "same" | "add" | "remove";

export type DiffLine = { kind: DiffKind; text: string };

export function lineDiff(before: string, after: string): DiffLine[] {
  const left = before.replace(/\r\n/g, "\n").split("\n");
  const right = after.replace(/\r\n/g, "\n").split("\n");
  const width = right.length + 1;
  const scores = Array.from({ length: (left.length + 1) * width }, () => 0);
  const at = (row: number, col: number) => scores[row * width + col] ?? 0;
  const set = (row: number, col: number, value: number) => {
    scores[row * width + col] = value;
  };
  for (let row = left.length - 1; row >= 0; row -= 1) {
    for (let col = right.length - 1; col >= 0; col -= 1) {
      const same = left[row] === right[col];
      set(row, col, same ? at(row + 1, col + 1) + 1 : Math.max(at(row + 1, col), at(row, col + 1)));
    }
  }
  const lines: DiffLine[] = [];
  let row = 0;
  let col = 0;
  while (row < left.length && col < right.length) {
    const removed = left[row];
    const added = right[col];
    if (removed === undefined || added === undefined) break;
    if (removed === added) {
      lines.push({ kind: "same", text: removed });
      row += 1;
      col += 1;
    } else if (at(row + 1, col) >= at(row, col + 1)) {
      lines.push({ kind: "remove", text: removed });
      row += 1;
    } else {
      lines.push({ kind: "add", text: added });
      col += 1;
    }
  }
  while (row < left.length) {
    const text = left[row];
    if (text !== undefined) lines.push({ kind: "remove", text });
    row += 1;
  }
  while (col < right.length) {
    const text = right[col];
    if (text !== undefined) lines.push({ kind: "add", text });
    col += 1;
  }
  return lines;
}

export function diffCounts(lines: readonly DiffLine[]): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const line of lines) {
    if (line.kind === "add") added += 1;
    if (line.kind === "remove") removed += 1;
  }
  return { added, removed };
}
