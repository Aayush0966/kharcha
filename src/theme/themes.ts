import type { SchemeName } from './tokens';

/**
 * Theme families. A family is chosen independently of light/dark; each owns a
 * light and a dark palette (tokens.ts), a display face and a shape. Navigation,
 * layout and the meaning of every colour stay the same across families.
 */
export type FamilyId = 'editorial' | 'atelier' | 'botanical' | 'terracotta' | 'modernist';
export type Mode = 'light' | 'dark';

export interface Look {
  /** Headlines and totals: Fraunces (serif) or Plus Jakarta Sans (sans). */
  face: 'serif' | 'sans';
  /** Buttons, inputs, picker cells / cards, previews and illustration frames. */
  radius: { control: number; card: number };
}

export interface ThemeFamily {
  id: FamilyId;
  name: string;
  blurb: string;
  light: SchemeName;
  dark: SchemeName;
  look: Look;
  /**
   * Category pigments are mixed toward this colour (per mode) by `amount`, so
   * charts and stacks sit in the family's light without losing their hue.
   */
  pigment: { light: string; dark: string; amount: number };
}

export const FAMILIES: readonly ThemeFamily[] = [
  {
    id: 'editorial',
    name: 'Editorial',
    blurb: 'Warm paper, forest green and a serif that reads like a well-kept ledger.',
    light: 'ivory',
    dark: 'graphite',
    look: { face: 'serif', radius: { control: 4, card: 6 } },
    pigment: { light: '#1E5A43', dark: '#8CC7A6', amount: 0 },
  },
  {
    id: 'atelier',
    name: 'Atelier',
    blurb: 'Porcelain and ink. Monochrome, sharp-edged, with one vermilion seal.',
    light: 'porcelain',
    dark: 'midnight',
    look: { face: 'sans', radius: { control: 0, card: 0 } },
    pigment: { light: '#6E6E6A', dark: '#9A9A95', amount: 0.38 },
  },
  {
    id: 'botanical',
    name: 'Botanical',
    blurb: 'Sage, linen and moss. Soft corners and earthy, unhurried colour.',
    light: 'sage',
    dark: 'forest',
    look: { face: 'serif', radius: { control: 12, card: 16 } },
    pigment: { light: '#5C6B4E', dark: '#8FA585', amount: 0.18 },
  },
  {
    id: 'terracotta',
    name: 'Terracotta',
    blurb: 'Sandstone and fired clay. Warm, tactile and a little sunburnt.',
    light: 'sandstone',
    dark: 'ember',
    look: { face: 'serif', radius: { control: 8, card: 10 } },
    pigment: { light: '#9A6A4A', dark: '#C0805A', amount: 0.14 },
  },
  {
    id: 'modernist',
    name: 'Modernist',
    blurb: 'Arctic white and deep navy. Crisp grotesk, cobalt, high contrast.',
    light: 'arctic',
    dark: 'navy',
    look: { face: 'sans', radius: { control: 2, card: 4 } },
    pigment: { light: '#0A1020', dark: '#EEF2F8', amount: 0 },
  },
];

export const DEFAULT_FAMILY: FamilyId = 'editorial';

export const VARIANT_NAME: Record<SchemeName, string> = {
  ivory: 'Editorial Ivory',
  graphite: 'Graphite Night',
  porcelain: 'Porcelain & Ink',
  midnight: 'Midnight Ink',
  sage: 'Sage & Linen',
  forest: 'Forest After Dark',
  sandstone: 'Sandstone & Clay',
  ember: 'Ember & Espresso',
  arctic: 'Arctic White',
  navy: 'Deep Navy',
};

const BY_ID = new Map(FAMILIES.map((f) => [f.id, f]));
const BY_VARIANT = new Map<SchemeName, { family: ThemeFamily; mode: Mode }>(
  FAMILIES.flatMap((f) => [
    [f.light, { family: f, mode: 'light' as const }],
    [f.dark, { family: f, mode: 'dark' as const }],
  ]),
);

export function isFamilyId(v: unknown): v is FamilyId {
  return typeof v === 'string' && BY_ID.has(v as FamilyId);
}

export function family(id: FamilyId): ThemeFamily {
  return BY_ID.get(id)!;
}

export function variantOf(id: FamilyId, mode: Mode): SchemeName {
  const f = family(id);
  return mode === 'dark' ? f.dark : f.light;
}

/** Family and mode a palette belongs to. */
export function describeVariant(scheme: SchemeName): { family: ThemeFamily; mode: Mode } {
  return BY_VARIANT.get(scheme)!;
}
