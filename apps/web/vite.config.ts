import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

function preloadFontLinks(): Plugin {
  return {
    name: "preload-font-links",
    transformIndexHtml: {
      order: "post",
      handler(_html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return;
        const hrefs = Object.values(bundle)
          .flatMap((item) => (item.type === "asset" ? [item.fileName] : []))
          .filter(
            (fileName) =>
              /inter-latin-500-normal.*\.woff2$/.test(fileName) ||
              /newsreader-latin-500-normal.*\.woff2$/.test(fileName),
          );
        return hrefs.map((fileName) => ({
          tag: "link",
          injectTo: "head" as const,
          attrs: {
            rel: "preload",
            as: "font",
            type: "font/woff2",
            crossorigin: "anonymous",
            href: `/${fileName}`,
          },
        }));
      },
    },
  };
}

const vendoredFiles = ["**/repos/**"];

export default defineConfig({
  plugins: [react(), preloadFontLinks()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    watch: { ignored: vendoredFiles },
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem,key,p12,pfx,cer,der}",
        ".npmrc",
        ".yarnrc.yml",
        "**/.git/**",
        ...vendoredFiles,
      ],
    },
  },
  preview: { host: "127.0.0.1", port: 4173 },
});
