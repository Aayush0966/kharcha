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
  [CATEGORY.food]: ['#B4533C', '#E08A72'],
  [CATEGORY.groceries]: ['#3E7C6B', '#79B9A6'],
  [CATEGORY.transport]: ['#3D4F8C', '#8C9EDB'],
  [CATEGORY.fuel]: ['#7A4E2D', '#C49470'],
  [CATEGORY.utilities]: ['#A07419', '#D9B060'],
  [CATEGORY.mobileInternet]: ['#2C6E8F', '#6FB2D3'],
  [CATEGORY.rent]: ['#5A5F6B', '#A4AAB6'],
  [CATEGORY.health]: ['#A2436A', '#DB86A9'],
  [CATEGORY.education]: ['#646C2B', '#B2BA6D'],
  [CATEGORY.shopping]: ['#6E4A86', '#B394CC'],
  [CATEGORY.entertainment]: ['#B85A24', '#EE9A66'],
  [CATEGORY.travel]: ['#2F5FA0', '#7EA6E0'],
  [CATEGORY.fees]: ['#4C4A46', '#A9A59D'],
  [CATEGORY.taxes]: ['#8B3A2F', '#CF7D70'],
  [CATEGORY.insurance]: ['#4F6B3E', '#97B583'],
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
  const key = `${scheme}:${categoryId}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const pair = (categoryId && PIGMENTS[categoryId]) || FALLBACK;
  const { family, mode } = describeVariant(scheme);
  const base = mode === 'light' ? pair[0] : pair[1];
  const out = family.pigment.amount > 0 ? mix(base, family.pigment[mode], family.pigment.amount) : base;
  cache.set(key, out);
  return out;
}

export function allCategoryPigments(): Record<string, readonly [string, string]> {
  return PIGMENTS;
}
