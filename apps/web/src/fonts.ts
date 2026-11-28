import inter500 from "@fontsource/inter/files/inter-latin-500-normal.woff2?url";
import newsreader500 from "@fontsource/newsreader/files/newsreader-latin-500-normal.woff2?url";

export const preloadFonts = [inter500, newsreader500] as const;

export function mountFontPreloads(doc: Document = document) {
  for (const href of preloadFonts) {
    if (doc.head.querySelector(`link[rel="preload"][href="${href}"]`)) continue;
    const link = doc.createElement("link");
    link.rel = "preload";
    link.as = "font";
    link.type = "font/woff2";
    link.crossOrigin = "anonymous";
    link.href = href;
    doc.head.append(link);
  }
}
