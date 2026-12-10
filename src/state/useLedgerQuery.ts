import { useCallback, useEffect, useEffectEvent, useState, type DependencyList } from 'react';

import type { EngineContext } from '../engine/context';
import { useLedger } from './LedgerProvider';

export type Query<T> =
  | { status: 'loading'; data: null; error: null; reload: () => void }
  | { status: 'ready'; data: T; error: null; reload: () => void }
  | { status: 'error'; data: T | null; error: string; reload: () => void };

/**
 * Loads data from the ledger and reloads after every write. Keeps the
 * previous data while reloading so values animate from old to new instead of
 * flashing to a spinner.
 */
export function useLedgerQuery<T>(load: (ctx: EngineContext) => Promise<T>, deps: DependencyList): Query<T> {
  const { ctx, version } = useLedger();
  const [state, setState] = useState<{ data: T | null; error: string | null; loaded: boolean }>({
    data: null,
    error: null,
    loaded: false,
  });
  const [nonce, setNonce] = useState(0);
  const run = useEffectEvent(() => load(ctx));

  useEffect(() => {
    let live = true;
    run()
      .then((data) => live && setState({ data, error: null, loaded: true }))
      .catch((e: unknown) => {
        if (!live) return;
        setState((s) => ({ ...s, error: e instanceof Error ? e.message : 'Could not load.', loaded: true }));
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, version, nonce, ...deps]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  if (state.error !== null) return { status: 'error', data: state.data, error: state.error, reload };
  if (!state.loaded || state.data === null) return { status: 'loading', data: null, error: null, reload };
  return { status: 'ready', data: state.data, error: null, reload };
}

/** Runs a ledger write, then tells every screen to reload. Returns the error message, if any. */
export function useLedgerAction() {
  const { ctx, changed } = useLedger();
  return useCallback(
    async <R>(fn: (ctx: EngineContext) => Promise<R>): Promise<{ ok: true; value: R } | { ok: false; error: string }> => {
      try {
        const value = await fn(ctx);
        changed();
        return { ok: true, value };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : 'Something went wrong.' };
      }
    },
    [ctx, changed],
  );
}
