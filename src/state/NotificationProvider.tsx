import { noteAppEvent } from '../diagnostics/appLog';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState as RNAppState } from 'react-native';

import type { NativeNotificationStatus } from '../../modules/kharcha-sms-parser';
import {
  getNativeNotificationStatus,
  onNativeListenerState,
  openNativeNotificationAccess,
  recoverNativeCapture,
  setNativeIntakeSources,
  setNativeNotificationTracking,
  UnsupportedSourceSync,
} from '../parser/native';
import { deriveNotificationState, waitForListenerConnected, type NotificationTrackingState } from '../permissions/notificationAccess';
import { loadIntakeSources, setSetting, SETTING } from '../services/manage';
import { useLedger } from './LedgerProvider';

interface NotificationValue {
  status: NativeNotificationStatus | null;
  state: NotificationTrackingState;
  refresh: () => Promise<NativeNotificationStatus | null>;
  /** Forces a native listener rebind and waits for it to connect. */
  reconnect: () => Promise<boolean>;
  sourceError: string | null;
  retrySources: () => void;
  setTracking: (on: boolean) => Promise<void>;
  openAccessSettings: () => Promise<boolean>;
}

const NotificationContext = createContext<NotificationValue | null>(null);

export function useNotificationTracking(): NotificationValue {
  const v = useContext(NotificationContext);
  if (!v) throw new Error('useNotificationTracking must be used inside NotificationProvider');
  return v;
}

/**
 * Status and switches for app-notification tracking. Events themselves reach
 * the ledger through the shared native queue, drained by SmsProvider. Holds
 * only flags, counts and package names. Refreshes on start, on return to the
 * foreground (for example from Android's notification-access screen), and
 * when the listener reports a change; only screens that read it re-render.
 */
export function NotificationProvider({ children }: { children: ReactNode }) {
  const { ctx, version } = useLedger();
  const [status, setStatus] = useState<NativeNotificationStatus | null>(null);
  const [foreground, setForeground] = useState(0);
  const [sourceError, setSourceError] = useState<string | null>(null);
  const retrySources = useCallback(() => setForeground((f) => f + 1), []);

  const [check, setCheck] = useState<'checking' | 'ready' | 'check_failed'>('checking');
  const latest = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++latest.current;
    try {
      const next = await getNativeNotificationStatus();
      if (id !== latest.current) return next;
      setStatus(next);
      setCheck('ready');
      return next;
    } catch {
      if (id === latest.current) {
        noteAppEvent('notification_check_failed');
        setCheck('check_failed');
      }
      return null;
    }
  }, []);

  useEffect(() => {
    // Self-heal a listener Android/HyperOS unbound while we were away;
    // the user should never need the manual Reconnect button.
    void recoverNativeCapture().then(refresh);
    void Promise.resolve().then(refresh);
    const off = onNativeListenerState(() => void refresh());
    const sub = RNAppState.addEventListener('change', (st) => {
      if (st !== 'active') return;
      void recoverNativeCapture().then(refresh);
      void refresh();
      setForeground((f) => f + 1);
    });
    return () => {
      off();
      sub.remove();
    };
  }, [refresh]);

  // SMS and notification intake read only the sources of the user's own accounts.
  // Re-synced after every ledger write (account added, archived, sender mapped,
  // erase-all) and on return to the foreground (a provider app installed since).
  const synced = useRef<string | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const src = await loadIntakeSources(ctx);
        const key = `${foreground}|${JSON.stringify(src)}`;
        if (!live || synced.current === key) return;
        await setNativeIntakeSources(src.providerIds, src.smsSenders);
        if (live) {
          synced.current = key;
          setSourceError(null);
          await refresh();
        }
      } catch (error) {
        if (live) {
          noteAppEvent('tracking_sync_failed');
          synced.current = null;
          setSourceError(error instanceof UnsupportedSourceSync
            ? error.message
            : 'Could not update Android’s list of banks and wallets. Tracking may still use your previous accounts.');
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [ctx, version, foreground, refresh]);

  const setTracking = useCallback(
    async (on: boolean) => {
      if (on) await setSetting(ctx, SETTING.notificationDisclosureAt, String(ctx.now()));
      await setNativeNotificationTracking(on);
      noteAppEvent(on ? 'notification_enabled' : 'notification_disabled');
      await refresh();
    },
    [ctx, refresh],
  );

  const reconnect = useCallback(async () => {
    await setTracking(true);
    const connected = await waitForListenerConnected(refresh);
    noteAppEvent(connected ? 'notification_reconnected' : 'notification_reconnect_failed');
    return connected;
  }, [refresh, setTracking]);

  const openAccessSettings = useCallback(() => openNativeNotificationAccess(), []);

  const value = useMemo<NotificationValue>(
    () => ({ status, sourceError, retrySources, state: check === 'ready' ? deriveNotificationState(status) : { kind: check }, refresh, reconnect, setTracking, openAccessSettings }),
    [status, check, sourceError, retrySources, refresh, reconnect, setTracking, openAccessSettings],
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}
