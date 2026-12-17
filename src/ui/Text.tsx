import { inkTransition } from '../theme/transition';
import Animated from 'react-native-reanimated';
import { Children, isValidElement, type ReactNode } from 'react';
import { type TextProps, type TextStyle } from 'react-native';

import { fontFor } from '../theme/fonts';
import { useTheme } from '../theme/ThemeProvider';
import type { Look } from '../theme/themes';
import type { Palette } from '../theme/tokens';
import { type, type TypeVariant } from '../theme/typography';

export type InkTone = 'ink' | 'inkSoft' | 'inkMuted' | 'accent' | 'income' | 'transfer' | 'review' | 'danger' | 'onAccent';

export interface TxtProps extends TextProps {
  variant?: TypeVariant;
  tone?: InkTone;
  /** Explicit colour (for category pigments). Overrides tone. */
  color?: string;
  align?: TextStyle['textAlign'];
  children?: ReactNode;
}

/** Flattens string children so Devanagari detection sees the whole label. */
function plainText(children: ReactNode): string {
  let out = '';
  Children.forEach(children, (c) => {
    if (typeof c === 'string' || typeof c === 'number') out += String(c);
    else if (isValidElement<{ children?: ReactNode }>(c)) out += plainText(c.props.children);
  });
  return out;
}

export function textStyle(variant: TypeVariant, palette: Palette, tone: InkTone, content?: string, face: Look['face'] = 'serif'): TextStyle {
  const t = type[variant];
  // Sans families set display roles in the interface face, one weight heavier and tighter.
  const sans = face === 'sans' && t.role === 'display';
  const tracking = 'letterSpacing' in t ? t.letterSpacing : 0;
  return {
    fontFamily: sans ? fontFor('ui', t.weight === 'regular' ? 'medium' : 'bold', content) : fontFor(t.role, t.weight, content),
    fontSize: t.size,
    lineHeight: t.lineHeight,
    letterSpacing: sans ? tracking - t.size * 0.01 : tracking,
    color: palette[tone],
    ...('tabular' in t && t.tabular ? { fontVariant: ['tabular-nums'] as TextStyle['fontVariant'] } : {}),
  };
}

/**
 * The only text component. Picks family from the type scale, switches to Noto
 * Sans Devanagari for any Nepali text, and keeps system font scaling on
 * (display sizes are capped so totals never break the layout).
 */
export function Txt({ variant = 'body', tone = 'ink', color, align, style, children, ...rest }: TxtProps) {
  const { palette, look, reducedMotion } = useTheme();
  const t = type[variant];
  const base = textStyle(variant, palette, tone, plainText(children), look.face);
  return (
    <Animated.Text
      {...rest}
      maxFontSizeMultiplier={'maxScale' in t ? t.maxScale : 2}
      style={[!reducedMotion && inkTransition, base, color ? { color } : null, align ? { textAlign: align } : null, style]}
    >
      {children}
    </Animated.Text>
  );
}
