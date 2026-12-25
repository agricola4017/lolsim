/** A line from one bracket slot to the next, with rounded corners. */
export function buildElbowPath(x1: number, y1: number, x2: number, y2: number, radius = 8): string {
  if (Math.abs(y1 - y2) < 0.5) {
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }
  const mx = (x1 + x2) / 2;
  const dy = y2 > y1 ? 1 : -1;
  const r = Math.min(radius, Math.abs(y2 - y1) / 2, (x2 - x1) / 2);
  return [
    `M ${x1} ${y1}`,
    `L ${mx - r} ${y1}`,
    `Q ${mx} ${y1} ${mx} ${y1 + dy * r}`,
    `L ${mx} ${y2 - dy * r}`,
    `Q ${mx} ${y2} ${mx + r} ${y2}`,
    `L ${x2} ${y2}`,
  ].join(' ');
}
