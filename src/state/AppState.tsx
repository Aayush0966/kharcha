import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { getSetting, setSetting, SETTING, type Appearance, type SmsChoice } from '../services/manage';
import { isFamilyId, type FamilyId } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { useLedger } from './LedgerProvider';

interface AppStateValue {
  onboarded: boolean;
  completeOnboarding: (sms: SmsChoice) => Promise<void>;
  setAppearance: (a: Appearance) => Promise<void>;
  setThemeFamily: (f: FamilyId) => Promise<void>;
}

const AppStateContext = createContext<AppStateValue | null>(null);

export function useAppState(): AppStateValue {
  const v = useContext(AppStateContext);
  if (!v) throw new Error('useAppState must be used inside AppStateProvider');
  return v;
}

/** App-level settings kept in the encrypted ledger: onboarding, appearance and theme family. */
export function AppStateProvider({ children }: { children: ReactNode }) {
  const { ctx } = useLedger();
  const { setPreference, setFamily } = useTheme();
  const [state, setState] = useState<{ loaded: boolean; onboarded: boolean }>({ loaded: false, onboarded: false });

  useEffect(() => {
    let live = true;
    Promise.all([getSetting(ctx, SETTING.onboardedAt), getSetting(ctx, SETTING.appearance), getSetting(ctx, SETTING.themeFamily)])
      .then(([onboardedAt, appearance, themeFamily]) => {
        if (!live) return;
        if (appearance === 'light' || appearance === 'dark' || appearance === 'system') setPreference(appearance);
        if (isFamilyId(themeFamily)) setFamily(themeFamily);
        setState({ loaded: true, onboarded: onboardedAt !== null });
      })
      .catch(() => live && setState({ loaded: true, onboarded: false }));
    return () => {
      live = false;
    };
    // The setters below own these settings. A replacement ledger loads its own settings.
  }, [ctx, setPreference, setFamily]);

  const completeOnboarding = useCallback(
    async (sms: SmsChoice) => {
      await setSetting(ctx, SETTING.smsChoice, sms);
      await setSetting(ctx, SETTING.onboardedAt, String(ctx.now()));
      setState({ loaded: true, onboarded: true });
    },
    [ctx],
  );

  const setAppearance = useCallback(
    async (a: Appearance) => {
      setPreference(a);
      await setSetting(ctx, SETTING.appearance, a);
    },
    [ctx, setPreference],
  );

  const setThemeFamily = useCallback(
    async (f: FamilyId) => {
      setFamily(f);
      await setSetting(ctx, SETTING.themeFamily, f);
    },
    [ctx, setFamily],
  );

  // Stable across theme changes, so the navigator and screens do not re-render for it.
  const value = useMemo(
    () => ({ onboarded: state.onboarded, completeOnboarding, setAppearance, setThemeFamily }),
    [state.onboarded, completeOnboarding, setAppearance, setThemeFamily],
  );
  if (!state.loaded) return null;
  return (
    <AppStateContext.Provider value={value}>
      {children}
    </AppStateContext.Provider>
  );
}
