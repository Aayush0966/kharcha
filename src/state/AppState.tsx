import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { getSetting, setSetting, SETTING, type Appearance, type SmsChoice } from '../services/manage';
import { isAccentId, type AccentId } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { useLedger } from './LedgerProvider';

interface AppStateValue {
  firstSetup: boolean;
  onboarded: boolean;
  completeOnboarding: (sms: SmsChoice) => Promise<void>;
  setAppearance: (a: Appearance) => Promise<void>;
  setThemeAccent: (a: AccentId) => Promise<void>;
}

const AppStateContext = createContext<AppStateValue | null>(null);

export function useAppState(): AppStateValue {
  const v = useContext(AppStateContext);
  if (!v) throw new Error('useAppState must be used inside AppStateProvider');
  return v;
}

/** App-level settings kept in the encrypted ledger: onboarding, appearance and colour theme. */
export function AppStateProvider({ children }: { children: ReactNode }) {
  const { ctx } = useLedger();
  const { setPreference, setAccent } = useTheme();
  const [firstSetup, setFirstSetup] = useState(false);
  const [state, setState] = useState<{ loaded: boolean; onboarded: boolean }>({ loaded: false, onboarded: false });

  useEffect(() => {
    let live = true;
    Promise.all([getSetting(ctx, SETTING.onboardedAt), getSetting(ctx, SETTING.appearance), getSetting(ctx, SETTING.themeAccent), getSetting(ctx, SETTING.setupHistory)])
      .then(([onboardedAt, appearance, accent, history]) => {
        if (!live) return;
        setFirstSetup(history !== 'manual' && onboardedAt === null);
        if (appearance === 'light' || appearance === 'dark' || appearance === 'system') setPreference(appearance);
        if (isAccentId(accent)) setAccent(accent);
        setState({ loaded: true, onboarded: onboardedAt !== null });
      })
      .catch(() => live && setState({ loaded: true, onboarded: false }));
    return () => {
      live = false;
    };
    // Changes go through the setters below. A replacement ledger loads its own settings.
  }, [ctx, setPreference, setAccent]);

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

  const setThemeAccent = useCallback(
    async (a: AccentId) => {
      setAccent(a);
      await setSetting(ctx, SETTING.themeAccent, a);
    },
    [ctx, setAccent],
  );

  // Stable, so the navigator and screens do not re-render for it.
  const value = useMemo(
    () => ({ firstSetup, onboarded: state.onboarded, completeOnboarding, setAppearance, setThemeAccent }),
    [firstSetup, state.onboarded, completeOnboarding, setAppearance, setThemeAccent],
  );
  if (!state.loaded) return null;
  return (
    <AppStateContext.Provider value={value}>
      {children}
    </AppStateContext.Provider>
  );
}
