import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, useColorScheme } from 'react-native';

import { resolveMode, resolveScheme, type AppearancePreference } from './scheme';
import { DEFAULT_FAMILY, family as familyOf, variantOf, type FamilyId, type Look, type Mode } from './themes';
import { palettes, type Palette, type SchemeName } from './tokens';

export type { AppearancePreference } from './scheme';

export interface Theme {
  /** The palette in use (one of ten variants). */
  scheme: SchemeName;
  family: FamilyId;
  mode: Mode;
  palette: Palette;
  look: Look;
  preference: AppearancePreference;
  setPreference: (p: AppearancePreference) => void;
  setFamily: (f: FamilyId) => void;
  /** True when the system asks for reduced motion. Animations must honour it. */
  reducedMotion: boolean;
}

const ThemeContext = createContext<Theme | null>(null);

export { resolveScheme };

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
  initialFamily = DEFAULT_FAMILY,
  forceReducedMotion,
}: {
  children: ReactNode;
  initialPreference?: AppearancePreference;
  initialFamily?: FamilyId;
  /** Tests only. */
  forceReducedMotion?: boolean;
}) {
  const system = useColorScheme();
  const [preference, setPreference] = useState<AppearancePreference>(initialPreference);
  const [familyId, setFamily] = useState<FamilyId>(initialFamily);
  const systemReduced = useSystemReducedMotion();
  const reducedMotion = forceReducedMotion ?? systemReduced;
  const value = useMemo<Theme>(() => {
    const mode = resolveMode(preference, system);
    const scheme = variantOf(familyId, mode);
    return {
      scheme,
      family: familyId,
      mode,
      palette: palettes[scheme],
      look: familyOf(familyId).look,
      preference,
      setPreference,
      setFamily,
      reducedMotion,
    };
  }, [preference, system, familyId, reducedMotion]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * Renders its children in another family and mode without changing the app's
 * theme. Used by the Themes page so previews are drawn by the real components.
 */
export function ThemeScope({ family: familyId, mode, children }: { family: FamilyId; mode: Mode; children: ReactNode }) {
  const parent = useTheme();
  const value = useMemo<Theme>(() => {
    const scheme = variantOf(familyId, mode);
    return { ...parent, scheme, family: familyId, mode, palette: palettes[scheme], look: familyOf(familyId).look };
  }, [parent, familyId, mode]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const t = useContext(ThemeContext);
  if (!t) throw new Error('useTheme must be used inside ThemeProvider');
  return t;
}
