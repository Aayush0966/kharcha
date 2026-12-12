import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState as RNAppState } from 'react-native';

import type { NativeNotificationStatus } from '../../modules/kharcha-sms-parser';
import {
  getNativeNotificationStatus,
  onNativeListenerState,
  openNativeNotificationAccess,
  setNativeNotificationApp,
  setNativeNotificationTracking,
} from '../parser/native';
import { deriveNotificationState, type NotificationTrackingState } from '../permissions/notificationAccess';
import { setSetting, SETTING } from '../services/manage';
import { useLedger } from './LedgerProvider';

interface NotificationValue {
  status: NativeNotificationStatus | null;
  state: NotificationTrackingState;
  refresh: () => Promise<void>;
  setTracking: (on: boolean) => Promise<void>;
  /** False when the app is not installed or its signer does not qualify. */
  setAppSelected: (packageName: string, selected: boolean) => Promise<boolean>;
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
  const { ctx } = useLedger();
  const [status, setStatus] = useState<NativeNotificationStatus | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await getNativeNotificationStatus());
    } catch {
      // Keep the last known status; the next foreground retries.
    }
  }, []);

  useEffect(() => {
    void refresh();
    const off = onNativeListenerState(() => void refresh());
    const sub = RNAppState.addEventListener('change', (st) => {
      if (st === 'active') void refresh();
    });
    return () => {
      off();
      sub.remove();
    };
  }, [refresh]);

  const setTracking = useCallback(
    async (on: boolean) => {
      if (on) await setSetting(ctx, SETTING.notificationDisclosureAt, String(ctx.now()));
      await setNativeNotificationTracking(on);
      await refresh();
    },
    [ctx, refresh],
  );

  const setAppSelected = useCallback(
    async (packageName: string, selected: boolean) => {
      const ok = await setNativeNotificationApp(packageName, selected);
      await refresh();
      return ok;
    },
    [refresh],
  );

  const openAccessSettings = useCallback(() => openNativeNotificationAccess(), []);

  const value = useMemo<NotificationValue>(
    () => ({ status, state: deriveNotificationState(status), refresh, setTracking, setAppSelected, openAccessSettings }),
    [status, refresh, setTracking, setAppSelected, openAccessSettings],
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}
