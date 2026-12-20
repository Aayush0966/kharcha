import { createContext, useCallback, useContext, type ReactNode } from 'react';

import type { Direction } from '../domain/models';
import { formatMinor, type FormatOptions, type Minor } from '../domain/money';

/** Shown in place of a figure while amounts are hidden. */
export const MASKED_AMOUNT = 'Rs ••••';

export interface AmountVisibility {
  /** The saved, app-wide choice. */
  hidden: boolean;
  setHidden: (hidden: boolean) => Promise<void>;
}

/** Provided by AppStateProvider, which loads the saved choice before the app draws. */
export const AmountVisibilityContext = createContext<AmountVisibility | null>(null);

/** True inside a subtree that always shows amounts (the Activity screen). */
const RevealContext = createContext(false);

/** Amounts inside stay visible even while hidden everywhere else. */
export function RevealAmounts({ children }: { children: ReactNode }) {
  return <RevealContext.Provider value>{children}</RevealContext.Provider>;
}

const noop = async () => undefined;

/**
 * `masked` says whether this part of the app must mask amounts right now;
 * `hidden` is the saved app-wide choice, for the toggle itself.
 */
export function useAmountVisibility(): { hidden: boolean; masked: boolean; setHidden: (hidden: boolean) => Promise<void> } {
  const v = useContext(AmountVisibilityContext);
  const reveal = useContext(RevealContext);
  const hidden = v?.hidden ?? false;
  return { hidden, masked: hidden && !reveal, setHidden: v?.setHidden ?? noop };
}

/** formatMinor that respects the hide-amounts setting where it is used. */
export function useMoney(): (amount: Minor, options?: FormatOptions) => string {
  const { masked } = useAmountVisibility();
  return useCallback(
    (amount: Minor, options?: FormatOptions) => (masked ? (options?.currency === false ? '••••' : MASKED_AMOUNT) : formatMinor(amount, options)),
    [masked],
  );
}

/** displayAmount that respects the hide-amounts setting: money in keeps its "+". */
export function useSignedMoney(): (tx: { amountMinor: Minor; direction: Direction }) => string {
  const money = useMoney();
  return useCallback((tx) => `${tx.direction === 'credit' ? '+' : ''}${money(tx.amountMinor)}`, [money]);
}
