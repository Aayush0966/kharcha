import { CATEGORY } from '../domain/categories';
import { mix } from './color';
import { describeVariant } from './themes';
import type { SchemeName } from './tokens';

/**
 * Mineral-pigment palette for categories. Each category keeps its hue in every
 * theme; dark values are lifted for contrast on dark paper, and each family
 * tempers them toward its own light (themes.ts `pigment`). Colour is never
 * the only signal: category names are always shown next to marks.
 */
const PIGMENTS: Record<string, readonly [light: string, dark: string]> = {
  [CATEGORY.emi]: ['#3D4F8C', '#8C9EDB'],
  [CATEGORY.food]: ['#B4533C', '#E08A72'],
  [CATEGORY.groceries]: ['#3E7C6B', '#79B9A6'],
  [CATEGORY.fuel]: ['#7A4E2D', '#C49470'],
  [CATEGORY.mobileInternet]: ['#2C6E8F', '#6FB2D3'],
  [CATEGORY.rent]: ['#5A5F6B', '#A4AAB6'],
  [CATEGORY.shopping]: ['#6E4A86', '#B394CC'],
  [CATEGORY.entertainment]: ['#B85A24', '#EE9A66'],
  [CATEGORY.family]: ['#B07617', '#E9B65A'],
  [CATEGORY.cash]: ['#6A5A44', '#B5A386'],
  [CATEGORY.otherExpense]: ['#857B6E', '#A89E90'],
  [CATEGORY.salary]: ['#2C5E4D', '#8CC2AB'],
  [CATEGORY.interest]: ['#2C5E4D', '#8CC2AB'],
  [CATEGORY.otherIncome]: ['#2C5E4D', '#8CC2AB'],
  [CATEGORY.transfer]: ['#3D4C72', '#9AABD3'],
};

const FALLBACK: readonly [string, string] = ['#857B6E', '#A89E90'];

const cache = new Map<string, string>();

export function categoryColor(categoryId: string | null, scheme: SchemeName): string {
  const pigment = categoryId && Object.hasOwn(PIGMENTS, categoryId) ? categoryId : null;
  const key = `${scheme}:${pigment}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const pair = pigment ? PIGMENTS[pigment]! : FALLBACK;
  const { family, mode } = describeVariant(scheme);
  const base = mode === 'light' ? pair[0] : pair[1];
  const out = family.pigment.amount > 0 ? mix(base, family.pigment[mode], family.pigment.amount) : base;
  cache.set(key, out);
  return out;
}

export function allCategoryPigments(): Record<string, readonly [string, string]> {
  return PIGMENTS;
}
