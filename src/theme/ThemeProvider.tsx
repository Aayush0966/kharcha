import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, useColorScheme } from 'react-native';

import { resolveMode, type AppearancePreference } from './scheme';
import { DEFAULT_ACCENT, family as familyOf, variantOf, withAccent, type AccentId, type Look, type Mode } from './themes';
import { palettes, type Palette, type SchemeName } from './tokens';

export type { AppearancePreference } from './scheme';

/**
 * The app uses the Kharcha family only: a light and a dark variant, chosen by
 * the user or following the system. The other families in themes.ts are kept,
 * unused, so a theme picker can return.
 */
const FAMILY = 'kharcha';
const LOOK: Look = familyOf(FAMILY).look;

export interface Theme {
  scheme: SchemeName;
  mode: Mode;
  palette: Palette;
  look: Look;
  preference: AppearancePreference;
  setPreference: (p: AppearancePreference) => void;
  accent: AccentId;
  setAccent: (a: AccentId) => void;
  /** True when the system asks for reduced motion. Animations must honour it. */
  reducedMotion: boolean;
}

const ThemeContext = createContext<Theme | null>(null);

/** Tracks the system "Remove animations" / reduce-motion setting, live. */
export function useSystemReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => live && setReduced(v))
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduced;
}

export function ThemeProvider({
  children,
  initialPreference = 'system',
  initialAccent = DEFAULT_ACCENT,
  forceReducedMotion,
}: {
  children: ReactNode;
  initialPreference?: AppearancePreference;
  initialAccent?: AccentId;
  /** Tests only. */
  forceReducedMotion?: boolean;
}) {
  const system = useColorScheme();
  const [preference, setPreference] = useState<AppearancePreference>(initialPreference);
  const [accent, setAccent] = useState<AccentId>(initialAccent);
  const systemReduced = useSystemReducedMotion();
  const reducedMotion = forceReducedMotion ?? systemReduced;
  const value = useMemo<Theme>(() => {
    const mode = resolveMode(preference, system);
    const scheme = variantOf(FAMILY, mode);
    const palette = withAccent(palettes[scheme], accent, mode);
    return { scheme, mode, palette, look: LOOK, preference, setPreference, accent, setAccent, reducedMotion };
  }, [preference, system, accent, reducedMotion]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const t = useContext(ThemeContext);
  if (!t) throw new Error('useTheme must be used inside ThemeProvider');
  return t;
}

/** Controls drawn over artwork always sit on dark blue, even in day mode.
 * Keep the user's preferences and reduced-motion setting outside this surface. */
const overArt: Palette = {
  ...palettes.night,
  paper: '#071628',
  raised: '#142C48DA',
  sunk: '#233B56',
  ink: '#FFFFFF',
  inkSoft: '#EBF1FA',
  inkMuted: '#CDD9E8',
  accent: '#FFE2AA',
  onAccent: '#102034',
  accentTint: '#374351',
  selected: '#334154EB',
  income: '#81F0CF',
  rule: '#FFFFFF38',
  ruleStrong: '#FFFFFF80',
};

export function ArtworkTheme({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const value = useMemo<Theme>(() => ({ ...theme, mode: 'dark', scheme: 'night', palette: overArt }), [theme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
