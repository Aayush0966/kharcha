import type { Palette, SchemeName } from './tokens';

/**
 * Theme families. A family is chosen independently of light/dark; each owns a
 * light and a dark palette (tokens.ts), a display face and a shape. Navigation,
 * layout and the meaning of every colour stay the same across families.
 */
export type FamilyId = 'kharcha' | 'editorial' | 'atelier' | 'botanical' | 'terracotta' | 'modernist';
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
    id: 'kharcha',
    name: 'Kharcha',
    blurb: 'Cool grey cards, one clear blue and a rounded sans. The app theme.',
    light: 'day',
    dark: 'night',
    look: { face: 'sans', radius: { control: 14, card: 20 } },
    pigment: { light: '#2563EB', dark: '#5B93F7', amount: 0 },
  },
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
  day: 'Kharcha Day',
  night: 'Kharcha Night',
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

/**
 * Colour themes for the Kharcha family: one accent swapped into the day and
 * night palettes. Light accents carry white text at 4.5:1 or more; dark
 * accents balance white text on the fill against text on dark cards (about
 * 4.1-4.5:1 each), and `bright` is the lighter tone for the tab bar and art.
 */
export interface AccentTheme {
  id: AccentId;
  name: string;
  light: { accent: string; tint: string; selected: string };
  dark: { accent: string; bright: string; tint: string; selected: string };
}

export type AccentId = 'blue' | 'emerald' | 'violet' | 'rose' | 'amber' | 'teal';

export const ACCENTS: readonly AccentTheme[] = [
  {
    id: 'blue',
    name: 'Ocean',
    light: { accent: '#2563EB', tint: '#DCE7FD', selected: '#E3ECFD' },
    dark: { accent: '#3374EE', bright: '#5B93F7', tint: '#16264A', selected: '#1A2A4D' },
  },
  {
    id: 'emerald',
    name: 'Emerald',
    light: { accent: '#047857', tint: '#D3F2E5', selected: '#E0F5EC' },
    dark: { accent: '#0A8A5F', bright: '#34C48B', tint: '#0F2E23', selected: '#12362A' },
  },
  {
    id: 'violet',
    name: 'Violet',
    light: { accent: '#6D28D9', tint: '#EBE2FC', selected: '#F0E9FD' },
    dark: { accent: '#8A5CF0', bright: '#A78BFA', tint: '#231A42', selected: '#2A1F4E' },
  },
  {
    id: 'rose',
    name: 'Rose',
    light: { accent: '#BE123C', tint: '#FBE0E6', selected: '#FCE8EC' },
    dark: { accent: '#E0305A', bright: '#FB7193', tint: '#3A1520', selected: '#441826' },
  },
  {
    id: 'amber',
    name: 'Amber',
    light: { accent: '#B45309', tint: '#FBEBD6', selected: '#FCF1E2' },
    dark: { accent: '#B8650A', bright: '#F5A524', tint: '#33230C', selected: '#3D2A0E' },
  },
  {
    id: 'teal',
    name: 'Teal',
    light: { accent: '#0F766E', tint: '#D3F0EC', selected: '#DFF5F2' },
    dark: { accent: '#0D857D', bright: '#2DD4BF', tint: '#0E2E2B', selected: '#113633' },
  },
];

export const DEFAULT_ACCENT: AccentId = 'blue';

export function isAccentId(v: unknown): v is AccentId {
  return typeof v === 'string' && ACCENTS.some((a) => a.id === v);
}

/** The day or night palette with an accent theme applied. */
export function withAccent(base: Palette, id: AccentId, mode: Mode): Palette {
  const a = ACCENTS.find((x) => x.id === id) ?? ACCENTS[0]!;
  const bright = mode === 'light' ? a.light.accent : a.dark.bright;
  const t = mode === 'light' ? a.light : a.dark;
  return {
    ...base,
    accent: t.accent,
    accentTint: t.tint,
    selected: t.selected,
    navActive: bright,
    navIndicator: bright,
    artAccent: bright,
    artFill: t.tint,
  };
}
