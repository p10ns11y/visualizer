import { forwardRef } from "react";

export const GemLayer = forwardRef<HTMLDivElement>(function GemLayer(_props, ref) {
  return <div ref={ref} data-slot="gem-layer" aria-hidden="true" />;
});
