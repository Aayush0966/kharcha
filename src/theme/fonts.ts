/**
 * Font registry.
 *
 * - Fraunces: editorial headlines and totals.
 * - Plus Jakarta Sans: interface text.
 * - IBM Plex Mono: financial metadata (amounts in lists, dates, digits, references).
 * - Noto Sans Devanagari: used for any string containing Devanagari, so
 *   Nepali text never falls back to whatever the device happens to have.
 *
 * Only the weights below are bundled (deep imports, not the package index).
 * All four families are SIL Open Font License 1.1.
 */
export const FONT_ASSETS = {
  'Fraunces-Regular': require('@expo-google-fonts/fraunces/400Regular/Fraunces_400Regular.ttf'),
  'Fraunces-SemiBold': require('@expo-google-fonts/fraunces/600SemiBold/Fraunces_600SemiBold.ttf'),
  'Jakarta-Regular': require('@expo-google-fonts/plus-jakarta-sans/400Regular/PlusJakartaSans_400Regular.ttf'),
  'Jakarta-Medium': require('@expo-google-fonts/plus-jakarta-sans/500Medium/PlusJakartaSans_500Medium.ttf'),
  'Jakarta-SemiBold': require('@expo-google-fonts/plus-jakarta-sans/600SemiBold/PlusJakartaSans_600SemiBold.ttf'),
  'Jakarta-Bold': require('@expo-google-fonts/plus-jakarta-sans/700Bold/PlusJakartaSans_700Bold.ttf'),
  'PlexMono-Regular': require('@expo-google-fonts/ibm-plex-mono/400Regular/IBMPlexMono_400Regular.ttf'),
  'PlexMono-Medium': require('@expo-google-fonts/ibm-plex-mono/500Medium/IBMPlexMono_500Medium.ttf'),
  'NotoDeva-Regular': require('@expo-google-fonts/noto-sans-devanagari/400Regular/NotoSansDevanagari_400Regular.ttf'),
  'NotoDeva-SemiBold': require('@expo-google-fonts/noto-sans-devanagari/600SemiBold/NotoSansDevanagari_600SemiBold.ttf'),
} as const;

export type FontName = keyof typeof FONT_ASSETS;

export type FontRole = 'display' | 'ui' | 'mono';
export type FontWeight = 'regular' | 'medium' | 'semibold' | 'bold';

const FAMILY: Record<FontRole, Record<FontWeight, FontName>> = {
  display: { regular: 'Fraunces-Regular', medium: 'Fraunces-Regular', semibold: 'Fraunces-SemiBold', bold: 'Fraunces-SemiBold' },
  ui: { regular: 'Jakarta-Regular', medium: 'Jakarta-Medium', semibold: 'Jakarta-SemiBold', bold: 'Jakarta-Bold' },
  mono: { regular: 'PlexMono-Regular', medium: 'PlexMono-Medium', semibold: 'PlexMono-Medium', bold: 'PlexMono-Medium' },
};

const DEVANAGARI = /[ऀ-ॿ꣠-ꣿ]/;

export function containsDevanagari(text: string): boolean {
  return DEVANAGARI.test(text);
}

/** The family to render `text` in. Devanagari text always uses Noto Sans Devanagari. */
export function fontFor(role: FontRole, weight: FontWeight, text?: string): FontName {
  if (text !== undefined && containsDevanagari(text)) {
    return weight === 'regular' || weight === 'medium' ? 'NotoDeva-Regular' : 'NotoDeva-SemiBold';
  }
  return FAMILY[role][weight];
}

/** Every family name referenced by the type scale (checked against FONT_ASSETS in tests). */
export function allReferencedFonts(): FontName[] {
  const names = new Set<FontName>(['NotoDeva-Regular', 'NotoDeva-SemiBold']);
  for (const role of Object.values(FAMILY)) for (const name of Object.values(role)) names.add(name);
  return [...names];
}
