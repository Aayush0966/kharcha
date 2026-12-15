import { CATEGORY } from '../domain/categories';
import type { Category } from '../domain/models';

/**
 * Geometry for the throw-into-a-category pie in Review.
 * Slices start at the top and run clockwise in equal shares.
 * Angles are radians with 0 pointing up, growing clockwise, so a point at
 * angle `a` and radius `r` from centre (cx, cy) is
 * (cx + r·sin a, cy − r·cos a).
 */

export const PIE_DEAD_RADIUS = 58;

export function pieOuterRadius(width: number, height: number): number {
  'worklet';
  return Math.max(0, Math.min(width, height) / 2 - 28);
}

/** Slice index under a finger offset from the pie centre, or null in the dead zone / outside. */
export function pieSliceIndex(
  count: number,
  dx: number,
  dy: number,
  deadRadius: number,
  outerRadius: number,
): number | null {
  'worklet';
  if (count <= 0) return null;
  const dist = Math.sqrt(dx * dx + dy * dy);
  if (dist < deadRadius || dist > outerRadius + 40) return null;
  let angle = Math.atan2(dx, -dy);
  if (angle < 0) angle += Math.PI * 2;
  const index = Math.floor(angle / ((Math.PI * 2) / count));
  return Math.min(count - 1, index);
}

export function piePoint(cx: number, cy: number, r: number, angle: number): { x: number; y: number } {
  const x = cx + r * Math.sin(angle);
  const y = cy - r * Math.cos(angle);
  return { x, y };
}

/** Require a deliberate drag and release on the previewed slice. */
export function pieDrop(preview: number | null, release: number | null, canceled: boolean) {
  'worklet';
  return !canceled && preview === release ? preview : null;
}

export function dragSlice(count: number, x: number, y: number, startX: number, startY: number, width: number, height: number) {
  'worklet';
  if (Math.hypot(x - startX, y - startY) < 12 || x < 0 || y < 0 || x > width || y > height) return null;
  return pieSliceIndex(count, x - width / 2, y - height / 2, PIE_DEAD_RADIUS, pieOuterRadius(width, height));
}

/** SVG path for one wedge slice. */
export function pieSlicePath(cx: number, cy: number, r: number, start: number, end: number): string {
  if (end - start >= Math.PI * 2 - 0.001) {
    return `M ${cx - r} ${cy} A ${r} ${r} 0 1 1 ${cx + r} ${cy} A ${r} ${r} 0 1 1 ${cx - r} ${cy} Z`;
  }
  const p1 = piePoint(cx, cy, r, start);
  const p2 = piePoint(cx, cy, r, end);
  const largeArc = end - start > Math.PI ? 1 : 0;
  return `M ${cx} ${cy} L ${p1.x} ${p1.y} A ${r} ${r} 0 ${largeArc} 1 ${p2.x} ${p2.y} Z`;
}

const SHORT_LABELS: Record<string, string> = {
  [CATEGORY.emi]: 'EMI',
  [CATEGORY.food]: 'Food',
  [CATEGORY.groceries]: 'Groceries',
  [CATEGORY.fuel]: 'Fuel',
  [CATEGORY.mobileInternet]: 'Mobile',
  [CATEGORY.rent]: 'Rent',
  [CATEGORY.shopping]: 'Shopping',
  [CATEGORY.entertainment]: 'Fun',
  [CATEGORY.family]: 'Family',
  [CATEGORY.cash]: 'Cash',
  [CATEGORY.otherExpense]: 'Other',
};

/** Short slice label: builtin short names, else the first word of the name. */
export function shortCategoryLabel(category: Category): string {
  const short = SHORT_LABELS[category.id];
  if (short) return short;
  const first = category.name.trim().split(/\s+/)[0] ?? category.name;
  return first.length > 11 ? `${first.slice(0, 10)}…` : first;
}
