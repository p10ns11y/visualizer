export const handoffFileName = "handoff.json";

export function handoffHref(json: string): { href: string; release: () => void } {
  const blob = new Blob([json], { type: "application/json" });
  if (typeof URL.createObjectURL === "function") {
    const href = URL.createObjectURL(blob);
    return { href, release: () => URL.revokeObjectURL(href) };
  }
  return {
    href: `data:application/json;charset=utf-8,${encodeURIComponent(json)}`,
    release: () => undefined,
  };
}

export function downloadHandoff(json: string, doc: Document = document): void {
  const file = handoffHref(json);
  const link = doc.createElement("a");
  link.href = file.href;
  link.download = handoffFileName;
  doc.body.append(link);
  link.click();
  link.remove();
  file.release();
}

export async function copyHandoff(json: string, writeText: (value: string) => Promise<void>): Promise<void> {
  await writeText(json);
}
