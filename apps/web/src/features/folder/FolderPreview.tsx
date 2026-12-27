import { isLoopbackPreviewUrl } from "@p10ns11y/sdk";

/**
 * The opened folder's own dev server, framed on its own loopback origin. Allowing same-origin here gives the
 * dev server its own origin (a different port), never Visualizer's, so its module scripts and HMR load.
 */
export function FolderPreview({ src, title }: { src: string; title: string }) {
  if (!isLoopbackPreviewUrl(src)) return null;
  // Never frame Visualizer's own origin with same-origin rights: that would lift the sandbox.
  if (typeof window !== "undefined" && new URL(src).port === window.location.port) return null;
  return (
    <iframe
      title={title}
      src={src}
      sandbox="allow-scripts allow-same-origin allow-forms"
      className="min-h-0 w-full flex-1 border-0 bg-background"
      data-slot="folder-preview"
    />
  );
}
