export function inspectorPosition(anchor, manual, { width, height }, viewportWidth, top, bottom) {
  const margin = 12;
  const gap = 18;
  const maxLeft = viewportWidth - width - margin;
  const leftSide = anchor.x - width - gap;
  const rightSide = anchor.x + gap;
  const preferLeft = anchor.x < viewportWidth / 2;
  const preferred = preferLeft ? leftSide : rightSide;
  const alternate = preferLeft ? rightSide : leftSide;
  const x = manual?.left ?? (preferred >= margin && preferred <= maxLeft ? preferred : alternate);
  const y = manual?.top ?? (anchor.y - 14);
  return {
    left: Math.max(margin, Math.min(maxLeft, x)),
    top: Math.max(top, Math.min(bottom - height, y)),
    maxHeight: Math.max(80, bottom - top),
  };
}
