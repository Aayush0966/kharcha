import { CATEGORY } from '../../domain/categories';
import type { Category } from '../../domain/models';
import { PIE_DEAD_RADIUS, pieOuterRadius, pieSliceIndex, pieSlicePath, shortCategoryLabel } from '../categoryPie';

const R = 160;

describe('pieSliceIndex', () => {
  it('maps directions to slices starting at the top, clockwise', () => {
    // 4 slices: up=0, right=1, down=2, left=3
    expect(pieSliceIndex(4, 0, -100, PIE_DEAD_RADIUS, R)).toBe(0);
    expect(pieSliceIndex(4, 100, 0, PIE_DEAD_RADIUS, R)).toBe(1);
    expect(pieSliceIndex(4, 0, 100, PIE_DEAD_RADIUS, R)).toBe(2);
    expect(pieSliceIndex(4, -100, 0, PIE_DEAD_RADIUS, R)).toBe(3);
  });

  it('returns null in the dead zone and far outside', () => {
    expect(pieSliceIndex(11, 0, 0, PIE_DEAD_RADIUS, R)).toBeNull();
    expect(pieSliceIndex(11, 10, -10, PIE_DEAD_RADIUS, R)).toBeNull();
    expect(pieSliceIndex(11, 0, -(R + 100), PIE_DEAD_RADIUS, R)).toBeNull();
  });

  it('still selects slightly past the rim, so a throw can overshoot', () => {
    expect(pieSliceIndex(4, 0, -(R + 30), PIE_DEAD_RADIUS, R)).toBe(0);
  });

  it('handles the builtin eleven and a single slice', () => {
    expect(pieSliceIndex(11, 0, -100, PIE_DEAD_RADIUS, R)).toBe(0);
    expect(pieSliceIndex(1, 100, 100, PIE_DEAD_RADIUS, R)).toBe(0);
    expect(pieSliceIndex(0, 100, 100, PIE_DEAD_RADIUS, R)).toBeNull();
  });
});

describe('pieSlicePath', () => {
  it('draws a wedge from the centre', () => {
    const d = pieSlicePath(100, 100, 80, 0, Math.PI / 2);
    expect(d.startsWith('M 100 100 L 100 20')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
  });

  it('draws a full circle for one slice', () => {
    const d = pieSlicePath(100, 100, 80, 0, Math.PI * 2);
    expect(d).toContain('A 80 80');
  });
});

describe('shortCategoryLabel', () => {
  const cat = (id: string, name: string): Category => ({ id, name, kind: 'expense', isBuiltin: false });
  it('uses builtin short names', () => {
    expect(shortCategoryLabel(cat(CATEGORY.food, 'Food & dining'))).toBe('Food');
    expect(shortCategoryLabel(cat(CATEGORY.otherExpense, 'Other expense'))).toBe('Other');
    expect(shortCategoryLabel(cat(CATEGORY.mobileInternet, 'Mobile & internet'))).toBe('Mobile');
  });
  it('uses the first word of custom names, truncated', () => {
    expect(shortCategoryLabel(cat('x', 'Bike repairs'))).toBe('Bike');
    expect(shortCategoryLabel(cat('y', 'Extraordinarily long name'))).toBe('Extraordin…');
  });
});

describe('pieOuterRadius', () => {
  it('fits the smaller screen side with margin', () => {
    expect(pieOuterRadius(390, 840)).toBe(167);
    expect(pieOuterRadius(840, 390)).toBe(167);
  });
});
