export const handoffFileName = "handoff.json";
export const skeletonFileName = "skeleton.html";

function fileHref(content: string, type: string): { href: string; release: () => void } {
  const blob = new Blob([content], { type });
  if (typeof URL.createObjectURL === "function") {
    const href = URL.createObjectURL(blob);
    return { href, release: () => URL.revokeObjectURL(href) };
  }
  return {
    href: `data:${type};charset=utf-8,${encodeURIComponent(content)}`,
    release: () => undefined,
  };
}

function save(file: { href: string; release: () => void }, name: string, doc: Document): void {
  const link = doc.createElement("a");
  link.href = file.href;
  link.download = name;
  doc.body.append(link);
  link.click();
  link.remove();
  file.release();
}

export function downloadHandoff(json: string, doc: Document = document): void {
  save(fileHref(json, "application/json"), handoffFileName, doc);
}

export function downloadSkeleton(html: string, doc: Document = document): void {
  save(fileHref(html, "text/html"), skeletonFileName, doc);
}

export async function copyHandoff(json: string, writeText: (value: string) => Promise<void>): Promise<void> {
  await writeText(json);
}
