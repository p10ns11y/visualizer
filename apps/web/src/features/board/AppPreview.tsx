export function AppPreview({ src, title, appearance }: { src: string; title: string; appearance: "light" | "dark" }) {
  const theme = appearance === "dark" ? "dark" : "light";
  const framed = `${src}?theme=${theme}`;
  return (
    <iframe
      title={title}
      key={framed}
      src={framed}
      sandbox="allow-scripts"
      className="min-h-0 w-full flex-1 border-0 bg-background"
      data-slot="app-preview"
    />
  );
}
