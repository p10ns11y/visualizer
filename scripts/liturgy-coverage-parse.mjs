export function parseCoverageReport(report) {
  const rows = [];
  const stack = [];
  for (const raw of report.split("\n")) {
    const line = raw.replace(/^(?:#|ℹ)\s?/, "");
    if (!line.includes("|")) continue;
    const [left, linePct] = line.split("|");
    if (left === undefined || linePct === undefined) continue;
    const name = left.trim();
    if (!name || name === "file" || name.startsWith("-") || name === "all files") continue;
    const indent = left.length - left.trimStart().length;
    while (stack.length > 0 && stack[stack.length - 1].indent >= indent) stack.pop();
    if (/\.(?:ts|mjs|js)$/.test(name) && /[0-9]/.test(linePct)) {
      const file = [...stack.map((entry) => entry.name), name].join("/");
      rows.push({ file, line: Number(linePct.trim()) });
      continue;
    }
    if (!/[0-9]/.test(linePct)) stack.push({ indent, name });
  }
  return rows;
}
