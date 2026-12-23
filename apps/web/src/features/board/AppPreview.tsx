export function AppPreview({ src, title }: { src: string; title: string }) {
  return (
    <iframe
      title={title}
      key={src}
      src={src}
      sandbox="allow-scripts"
      className="min-h-0 w-full flex-1 border-0 bg-background"
      data-slot="app-preview"
    />
  );
}
