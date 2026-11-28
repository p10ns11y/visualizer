export function GemMark({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 12 12" width={size} height={size} aria-hidden="true" focusable="false">
      <polygon points="6,0.7 11,3.5 11,8.5 6,11.3 1,8.5 1,3.5" fill="currentColor" />
      <polygon points="6,0.7 11,3.5 6,6 1,3.5" fill="var(--card)" opacity="0.55" />
    </svg>
  );
}
