import type { FontRole, FontWeight } from './fonts';

/**
 * Type scale (sp; follows the system font-size setting). Mapped to Material
 * roles so sizes are never hand-picked per screen.
 */
export interface TypeStyle {
  role: FontRole;
  weight: FontWeight;
  size: number;
  lineHeight: number;
  letterSpacing?: number;
  /** Cap for very large system font scales on display sizes. */
  maxScale?: number;
  tabular?: boolean;
}

export const type = {
  /** The month's total in an editorial sentence. */
  display: { role: 'display', weight: 'semibold', size: 44, lineHeight: 50, letterSpacing: -0.9, maxScale: 1.4, tabular: true },
  headline: { role: 'display', weight: 'regular', size: 30, lineHeight: 36, letterSpacing: -0.4, maxScale: 1.6 },
  title: { role: 'display', weight: 'semibold', size: 21, lineHeight: 27, letterSpacing: -0.2 },
  lede: { role: 'display', weight: 'regular', size: 19, lineHeight: 27 },
  body: { role: 'ui', weight: 'regular', size: 16, lineHeight: 24 },
  bodyStrong: { role: 'ui', weight: 'semibold', size: 16, lineHeight: 24 },
  label: { role: 'ui', weight: 'semibold', size: 14, lineHeight: 20, letterSpacing: 0.1 },
  caption: { role: 'ui', weight: 'medium', size: 13, lineHeight: 18 },
  section: { role: 'ui', weight: 'bold', size: 13, lineHeight: 18, letterSpacing: 0.6 },
  amount: { role: 'mono', weight: 'medium', size: 15, lineHeight: 20, tabular: true },
  amountLarge: { role: 'mono', weight: 'medium', size: 19, lineHeight: 24, tabular: true },
  meta: { role: 'mono', weight: 'regular', size: 12, lineHeight: 16, letterSpacing: 0.2, tabular: true },
} as const satisfies Record<string, TypeStyle>;

export type TypeVariant = keyof typeof type;
