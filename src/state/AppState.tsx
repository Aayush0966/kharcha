import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { getSetting, setSetting, SETTING, type Appearance, type SmsChoice } from '../services/manage';
import { THEME_MS } from '../theme/transition';
import { isAccentId, type AccentId } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { rememberLaunchAppearance } from '../../modules/kharcha-appearance';
import { AmountVisibilityContext } from './amountVisibility';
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
  const [amountsHidden, setAmountsHidden] = useState(false);

  useEffect(() => {
    let live = true;
    Promise.all([
      getSetting(ctx, SETTING.onboardedAt),
      getSetting(ctx, SETTING.appearance),
      getSetting(ctx, SETTING.themeAccent),
      getSetting(ctx, SETTING.setupHistory),
      getSetting(ctx, SETTING.hideAmounts),
    ])
      .then(([onboardedAt, appearance, accent, history, hideAmounts]) => {
        if (!live) return;
        setFirstSetup(history !== 'manual' && onboardedAt === null);
        setAmountsHidden(hideAmounts === '1');
        if (appearance === 'light' || appearance === 'dark' || appearance === 'system') setPreference(appearance);
        // Keeps the next launch screen in step, including for choices saved before it existed.
        rememberLaunchAppearance(appearance === 'light' || appearance === 'dark' ? appearance : 'system');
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

  // Android's synchronous night-mode change can interrupt a running animation.
  // Keep the UI optimistic, serialize writes and sync only the settled choice.
  const writes = useRef(Promise.resolve());
  const launchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(launchTimer.current), []);
  const setAppearance = useCallback(
    async (a: Appearance) => {
      setPreference(a);
      clearTimeout(launchTimer.current);
      const save = writes.current.catch(() => undefined).then(() => setSetting(ctx, SETTING.appearance, a));
      writes.current = save;
      await save;
      if (writes.current === save) {
        launchTimer.current = setTimeout(() => rememberLaunchAppearance(a), THEME_MS);
      }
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

  const setHidden = useCallback(
    async (hidden: boolean) => {
      setAmountsHidden(hidden);
      try {
        await setSetting(ctx, SETTING.hideAmounts, hidden ? '1' : '0');
      } catch (e) {
        setAmountsHidden(!hidden);
        throw e;
      }
    },
    [ctx],
  );
  const amounts = useMemo(() => ({ hidden: amountsHidden, setHidden }), [amountsHidden, setHidden]);

  // Stable, so the navigator and screens do not re-render for it.
  const value = useMemo(
    () => ({ firstSetup, onboarded: state.onboarded, completeOnboarding, setAppearance, setThemeAccent }),
    [firstSetup, state.onboarded, completeOnboarding, setAppearance, setThemeAccent],
  );
  if (!state.loaded) return null;
  return (
    <AppStateContext.Provider value={value}>
      <AmountVisibilityContext.Provider value={amounts}>{children}</AmountVisibilityContext.Provider>
    </AppStateContext.Provider>
  );
}
