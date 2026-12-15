import { useCallback, useEffect, useEffectEvent, useRef, useState, type DependencyList } from 'react';

import { noteAppEvent } from '../diagnostics/appLog';
import type { EngineContext } from '../engine/context';
import { useLedger } from './LedgerProvider';

export type Query<T> =
  | { status: 'loading'; data: null; error: null; reload: () => void }
  | { status: 'ready'; data: T; error: null; reload: () => void }
  | { status: 'error'; data: T | null; error: string; reload: () => void };

/**
 * Results by cache key, for the ledger version they were read at. Everything
 * is local, so a screen opened again shows its last result at once: unchanged
 * since (same version) it is not read again; after a write it shows the old
 * result while the new one loads.
 */
type CachedQuery = { version: number; data: unknown };
const caches = new WeakMap<EngineContext, Map<string, CachedQuery>>();

function cacheFor(ctx: EngineContext): Map<string, CachedQuery> {
  let cache = caches.get(ctx);
  if (!cache) {
    cache = new Map();
    caches.set(ctx, cache);
  }
  return cache;
}
/** Months and detail screens each add an entry; the oldest go first. */
const CACHE_LIMIT = 60;

function remember(cache: Map<string, CachedQuery>, key: string, entry: CachedQuery) {
  cache.delete(key);
  cache.set(key, entry);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
}

/**
 * Loads data from the ledger and reloads after every write. Keeps the
 * previous data while reloading so values animate from old to new instead of
 * flashing to a spinner. With `cacheKey` (which must name everything the load
 * depends on, like the deps do) results are shared and reused across mounts.
 */
export function useLedgerQuery<T>(load: (ctx: EngineContext) => Promise<T>, deps: DependencyList, cacheKey?: string): Query<T> {
  const { ctx, version } = useLedger();
  const cache = cacheFor(ctx);
  const [state, setState] = useState<{ key: string | undefined; data: T | null; error: string | null; loaded: boolean }>(() => {
    const hit = cacheKey ? cache.get(cacheKey) : undefined;
    return hit
      ? { key: cacheKey, data: hit.data as T, error: null, loaded: true }
      : { key: cacheKey, data: null, error: null, loaded: false };
  });
  if (state.key !== cacheKey) {
    // The key changed (another month, say): show its cached result at once, otherwise wait for the requested data.
    const hit = cacheKey ? cache.get(cacheKey) : undefined;
    setState(hit ? { key: cacheKey, data: hit.data as T, error: null, loaded: true } : { key: cacheKey, data: null, error: null, loaded: false });
  }
  const [nonce, setNonce] = useState(0);
  const loadedNonce = useRef(0);
  const run = useEffectEvent(() => load(ctx));

  useEffect(() => {
    let live = true;
    const hit = cacheKey ? cache.get(cacheKey) : undefined;
    // Read again only if the ledger changed since, or a reload was asked for.
    if (hit && hit.version === version && loadedNonce.current === nonce) {
      void Promise.resolve().then(() => {
        if (live) setState((s) => s.loaded && !s.error && s.data === hit.data ? s : { key: cacheKey, data: hit.data as T, error: null, loaded: true });
      });
      return () => { live = false; };
    }
    loadedNonce.current = nonce;
    run()
      .then((data) => {
        if (!live) return;
        const prev = cacheKey ? cache.get(cacheKey) : undefined;
        if (cacheKey && (!prev || prev.version <= version)) remember(cache, cacheKey, { version, data });
        setState({ key: cacheKey, data, error: null, loaded: true });
      })
      .catch((e: unknown) => {
        if (!live) return;
        noteAppEvent('ledger_read_failed');
        setState((s) => ({ ...s, error: e instanceof Error ? e.message : 'Could not load.', loaded: true }));
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, version, nonce, cacheKey, ...deps]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  if (state.error !== null) return { status: 'error', data: state.data, error: state.error, reload };
  if (!state.loaded) return { status: 'loading', data: null, error: null, reload };
  return { status: 'ready', data: state.data as T, error: null, reload };
}

/** Runs a ledger write, then tells every screen to reload. Returns the error message, if any. */
export function useLedgerAction<T = never>(cacheKey?: string) {
  const { ctx, changed } = useLedger();
  return useCallback(
    async <R>(fn: (ctx: EngineContext) => Promise<R>, update?: (data: T, result: R) => T): Promise<{ ok: true; value: R } | { ok: false; error: string }> => {
      try {
        const value = await fn(ctx);
        const next = changed();
        // Only patch a current snapshot. An intervening import or other write
        // invalidates it and the existing query path reloads from SQLite.
        if (cacheKey && update) {
          const cache = cacheFor(ctx);
          const hit = cache.get(cacheKey);
          if (hit?.version === next - 1) {
            remember(cache, cacheKey, { version: next, data: update(hit.data as T, value) });
          }
        }
        return { ok: true, value };
      } catch (e) {
        noteAppEvent('ledger_save_failed');
        return { ok: false, error: e instanceof Error ? e.message : 'Something went wrong.' };
      }
    },
    [ctx, changed, cacheKey],
  );
}
