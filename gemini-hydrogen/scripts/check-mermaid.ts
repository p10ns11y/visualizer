import fs from 'node:fs';
import path from 'node:path';

export interface MermaidCheckResult {
  file: string;
  index: number;
  kind: string;
  ok: boolean;
  error?: string;
}

const VALID_HEADERS = /^(flowchart|graph|stateDiagram-v2|stateDiagram|sequenceDiagram|classDiagram|erDiagram|journey|gantt|pie|gitGraph|mindmap|timeline)\b/;

export function validateMermaidBlock(source: string): { ok: boolean; kind: string; error?: string } {
  const lines = source
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('%%'));

  if (lines.length === 0) {
    return { ok: false, kind: 'empty', error: 'Empty mermaid fence' };
  }

  const header = lines[0];
  const headerMatch = header.match(VALID_HEADERS);
  if (!headerMatch) {
    return { ok: false, kind: 'unknown', error: `Unsupported or missing diagram header: "${header}"` };
  }

  const kind = headerMatch[1];
  let subgraphDepth = 0;
  let stateBlockDepth = 0;

  for (const line of lines.slice(1)) {
    if (/^subgraph\b/.test(line)) subgraphDepth++;
    if (/^state\s+.+\{$/.test(line)) stateBlockDepth++;
    if (line === 'end') {
      if (subgraphDepth > 0) subgraphDepth--;
      else if (stateBlockDepth > 0) stateBlockDepth--;
      else return { ok: false, kind, error: 'Unexpected "end" without open subgraph' };
    }
    if (line === '}') {
      if (stateBlockDepth > 0) stateBlockDepth--;
      else return { ok: false, kind, error: 'Unexpected "}" without open state block' };
    }
    // Validate balanced delimiters per statement
    const parens = (line.match(/\(/g)?.length ?? 0) - (line.match(/\)/g)?.length ?? 0);
    const brackets = (line.match(/\[/g)?.length ?? 0) - (line.match(/\]/g)?.length ?? 0);
    const quotes = line.match(/"/g)?.length ?? 0;
    if (parens !== 0 || brackets !== 0 || quotes % 2 !== 0) {
      return { ok: false, kind, error: `Unbalanced delimiter or quote in line: "${line}"` };
    }
  }

  if (subgraphDepth !== 0 || stateBlockDepth !== 0) {
    return { ok: false, kind, error: 'Unclosed subgraph or state block' };
  }

  return { ok: true, kind };
}

export function checkAllMermaidDocs(rootDir = process.cwd()): MermaidCheckResult[] {
  const markdownFiles: string[] = [];
  const readme = path.join(rootDir, 'README.md');
  if (fs.existsSync(readme)) markdownFiles.push(readme);

  const docsDir = path.join(rootDir, 'docs');
  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.md')) markdownFiles.push(full);
    }
  };
  walk(docsDir);

  const results: MermaidCheckResult[] = [];
  const fenceRe = /```mermaid\s*\r?\n([\s\S]*?)```/g;

  for (const file of markdownFiles) {
    const content = fs.readFileSync(file, 'utf8');
    let match: RegExpExecArray | null;
    let idx = 0;
    while ((match = fenceRe.exec(content)) !== null) {
      idx++;
      const check = validateMermaidBlock(match[1]);
      results.push({
        file: path.relative(rootDir, file),
        index: idx,
        ...check,
      });
    }
  }

  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const results = checkAllMermaidDocs();
  if (results.length === 0) {
    console.error('No mermaid fences found in README.md or docs/**');
    process.exit(1);
  }
  const failures = results.filter((r) => !r.ok);
  for (const r of results) {
    console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.file}#${r.index} (${r.kind})${r.error ? `: ${r.error}` : ''}`);
  }
  if (failures.length > 0) {
    process.exit(1);
  }
}
