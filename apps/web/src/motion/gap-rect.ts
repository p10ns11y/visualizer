let rect: DOMRect | null = null;

export function rememberGapRect(node: HTMLElement): void {
  rect = node.getBoundingClientRect();
}

export function takeGapRect(): DOMRect | null {
  const current = rect;
  rect = null;
  return current;
}
