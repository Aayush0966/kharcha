import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { AppLogButton } from '../diagnostics/AppLogButton';
import { clearAppLog, noteAppEvent } from '../diagnostics/appLog';
import type { EngineContext } from '../engine/context';
import { setSetting, SETTING } from '../services/manage';
import { resolveWaitingMessages } from '../services/ledger';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { LoadingRows } from '../ui/States';
import { Txt } from '../ui/Text';
import { ReleaseLaunch } from './launch';

/**
 * How the app opens and erases its ledger. The default (`./openDevice`) uses
 * the SQLCipher database keyed from the Android Keystore; tests inject an
 * in-memory node:sqlite ledger.
 */
export interface LedgerBackend {
  open: () => Promise<EngineContext>;
  /** Deletes the database and its key. The next `open` starts empty. */
  erase: () => Promise<void>;
  /** True when `open` failed because the stored key no longer matches. */
  canEraseAfter: (error: unknown) => boolean;
}

interface LedgerState {
  ctx: EngineContext;
  /** Increments after every write so screens reload. */
  version: number;
  changed: () => number;
  /** Erases all local data and reopens an empty ledger. */
  eraseAll: () => Promise<void>;
}

const LedgerContext = createContext<LedgerState | null>(null);

export function useLedger(): LedgerState {
  const value = useContext(LedgerContext);
  if (!value) throw new Error('useLedger must be used inside LedgerProvider');
  return value;
}

type Boot =
  | { state: 'loading' }
  | { state: 'ready'; ctx: EngineContext }
  | { state: 'error'; message: string; canWipe: boolean };

export function LedgerProvider({ backend, children }: { backend: LedgerBackend; children: ReactNode }) {
  const { palette } = useTheme();
  const [boot, setBoot] = useState<Boot>({ state: 'loading' });
  const [version, setVersion] = useState(0);
  // Allocate a distinct revision even when React batches several writes.
  const revision = useRef(0);
  const changed = useCallback(() => {
    const next = ++revision.current;
    setVersion(next);
    return next;
  }, []);
  const erasing = useRef(false);
  const ctxRef = useRef<EngineContext | null>(null);
  const recovery = useRef<{ controller: AbortController; done: Promise<void> } | null>(null);

  const open = useCallback((afterErase = false) => {
    backend
      .open()
      .then(async (ctx) => {
        if (afterErase) await setSetting(ctx, SETTING.setupHistory, 'manual');
        ctxRef.current = ctx;
        noteAppEvent('ledger_ready');
        setBoot({ state: 'ready', ctx });
      })
      .catch((e: unknown) => {
        noteAppEvent('ledger_open_failed');
        setBoot({
          state: 'error',
          // Messages from our own storage layer carry no financial data.
          message: e instanceof Error ? e.message : 'Could not open the encrypted database.',
          canWipe: backend.canEraseAfter(e),
        });
      });
  }, [backend]);

  useEffect(open, [open]);

  const eraseAll = useCallback(async () => {
    if (erasing.current) return;
    erasing.current = true;
    ctxRef.current = null;
    const task = recovery.current;
    task?.controller.abort();
    setBoot({ state: 'loading' });
    try {
      await task?.done;
      await backend.erase();
      await clearAppLog().catch(() => undefined);
      changed();
      open(true);
    } catch {
      setBoot({
        state: 'error',
        message: 'Could not finish erasing the ledger. Close and reopen Kharcha, or tap Try again to open your data. No erase will be retried automatically.',
        canWipe: false,
      });
    } finally {
      erasing.current = false;
    }
  }, [backend, open, changed]);

  // Stable while the ledger is unchanged, so a theme change does not re-render every ledger consumer.
  const readyCtx = boot.state === 'ready' ? boot.ctx : null;
  useEffect(() => {
    if (!readyCtx) return;
    const controller = new AbortController();
    const start = () => {
      if (controller.signal.aborted || ctxRef.current !== readyCtx) return;
      const done = resolveWaitingMessages(readyCtx, controller.signal)
        .then((resolved) => {
          if (resolved > 0 && !controller.signal.aborted) changed();
        })
        .catch(() => { /* Review still offers these alerts if recovery fails. */ })
        .finally(() => {
          if (recovery.current?.controller === controller) recovery.current = null;
        });
      recovery.current = { controller, done };
    };
    if (typeof requestIdleCallback === 'function') {
      const id = requestIdleCallback(start, { timeout: 1500 });
      return () => {
        controller.abort();
        cancelIdleCallback(id);
      };
    }
    const id = setTimeout(start, 0);
    return () => {
      controller.abort();
      clearTimeout(id);
    };
  }, [readyCtx, changed]);

  const value = useMemo(() => (readyCtx ? { ctx: readyCtx, version, changed, eraseAll } : null), [readyCtx, version, changed, eraseAll]);

  if (boot.state === 'loading') {
    return (
      <View style={[styles.center, { backgroundColor: palette.paper }]} testID="ledger-loading">
        <LoadingRows rows={3} />
      </View>
    );
  }
  if (boot.state === 'error') {
    return (
      <View style={[styles.center, { backgroundColor: palette.paper }]} accessibilityRole="alert">
        <ReleaseLaunch />
        <Txt variant="headline">Kharcha could not open your data</Txt>
        <Txt variant="body" tone="inkSoft">
          {boot.message}
        </Txt>
        <AppLogButton />
        {boot.canWipe ? (
          <Button
            kind="danger"
            label="Erase local data and start over"
            onPress={() => Alert.alert(
              'Erase local data?',
              'This permanently deletes the ledger on this phone.',
              [{ text: 'Cancel', style: 'cancel' }, { text: 'Erase', style: 'destructive', onPress: () => void eraseAll() }],
            )}
          />
        ) : (
          <Button
            kind="secondary"
            label="Try again"
            onPress={() => {
              setBoot({ state: 'loading' });
              open();
            }}
          />
        )}
      </View>
    );
  }
  return <LedgerContext.Provider value={value}>{children}</LedgerContext.Provider>;
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', padding: space.xl, gap: space.lg },
});
