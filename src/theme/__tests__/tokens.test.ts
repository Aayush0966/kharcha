import { allCategoryPigments } from '../categoryColors';
import { ACCENTS, withAccent } from '../themes';
import { scenic, palettes, type Palette } from '../tokens';
import { resolveScheme } from '../scheme';

function luminance(hex: string): number {
  const c = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrast(a: string, b: string): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1! + 0.05) / (l2! + 0.05);
}

const TEXT_ROLES: (keyof Palette)[] = ['ink', 'inkSoft', 'inkMuted', 'accent', 'income', 'transfer', 'review', 'danger'];

describe.each(['day', 'night', 'ivory', 'graphite'] as const)('%s palette', (name) => {
  const p = palettes[name];

  test.each(TEXT_ROLES)('%s text meets WCAG AA (4.5:1) on paper, raised and sunk surfaces', (role) => {
    for (const bg of [p.paper, p.raised, p.sunk]) expect(contrast(p[role], bg)).toBeGreaterThanOrEqual(4.5);
  });

  test('tinted badges keep their text readable', () => {
    expect(contrast(p.review, p.reviewTint)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.danger, p.dangerTint)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.transfer, p.transferTint)).toBeGreaterThanOrEqual(4.5);
  });

  test('primary button label and inverted chips are readable', () => {
    expect(contrast(p.onAccent, p.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.paper, p.ink)).toBeGreaterThanOrEqual(4.5);
  });

  test('input rules and outlines meet the 3:1 non-text contrast minimum', () => {
    for (const bg of [p.paper, p.raised]) expect(contrast(p.ruleStrong, bg)).toBeGreaterThanOrEqual(3);
  });

  test('every category pigment is distinguishable from the page (3:1)', () => {
    for (const [, pair] of Object.entries(allCategoryPigments())) {
      expect(contrast(pair[name === 'day' || name === 'ivory' ? 0 : 1], p.paper)).toBeGreaterThanOrEqual(3);
    }
  });
});

test('system preference resolves to the matching scheme, defaulting to light', () => {
  expect(resolveScheme('system', 'dark')).toBe('graphite');
  expect(resolveScheme('system', 'light')).toBe('ivory');
  expect(resolveScheme('system', null)).toBe('ivory');
  expect(resolveScheme('dark', 'light')).toBe('graphite');
  expect(resolveScheme('light', 'dark')).toBe('ivory');
});

test.each(ACCENTS)('$name actions, selected controls and navigation stay legible', ({ id }) => {
  for (const mode of ['light', 'dark'] as const) {
    const p = withAccent(mode === 'light' ? palettes.day : palettes.night, id, mode);
    for (const surface of [p.paper, p.raised, p.sunk, p.selected, p.accentTint]) {
      expect(contrast(p.accent, surface)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(p.onAccent, p.accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.navInactive, p.navBar)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(p.navActive, p.navBar)).toBeGreaterThanOrEqual(4.5);
  }
});

test('summary text on solid panels', () => {
  for (const color of [scenic.text, scenic.secondary, scenic.income, scenic.negative, scenic.spending]) {
    expect(contrast(color, scenic.shade)).toBeGreaterThanOrEqual(4.5);
  }
});
