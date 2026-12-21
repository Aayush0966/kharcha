import { useCallback, useEffect } from 'react';
import { AppState } from 'react-native';

import Widgets from '../../modules/kharcha-widgets';
import { buildWidgetSnapshot } from '../services/widgets';
import { useTheme } from '../theme/ThemeProvider';
import { withAccent } from '../theme/themes';
import { palettes } from '../theme/tokens';
import { useAmountVisibility } from './amountVisibility';
import { useAppState } from './AppState';
import { useLedger } from './LedgerProvider';

/** Several writes in a row, such as an import, redraw the widgets once. */
const SETTLE_MS = 600;

/** Keeps the home screen widgets in step with the ledger, the theme and the hide-amounts choice. */
export function WidgetSync() {
  const { ctx, version } = useLedger();
  const { onboarded } = useAppState();
  const { preference, accent } = useTheme();
  const { hidden } = useAmountVisibility();

  const push = useCallback(async () => {
    if (!Widgets || !onboarded) return;
    try {
      await Widgets.update(JSON.stringify(await buildWidgetSnapshot(ctx, {
        hidden, mode: preference,
        accent: { light: withAccent(palettes.day, accent, 'light').accent, dark: withAccent(palettes.night, accent, 'dark').accent },
      })));
    } catch {
      // The widgets keep their last picture; the app itself is unaffected.
    }
  }, [ctx, onboarded, preference, accent, hidden]);

  useEffect(() => {
    const id = setTimeout(() => void push(), SETTLE_MS);
    return () => clearTimeout(id);
  }, [push, version]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void push(); });
    return () => sub.remove();
  }, [push]);

  return null;
}
