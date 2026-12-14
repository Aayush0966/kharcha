import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState as RNAppState } from 'react-native';

import { threeMonthsAgoNpt } from '../domain/time';
import type { NativeImportState } from '../../modules/kharcha-sms-parser';
import {
  cancelNativeImport,
  getNativeImportState,
  getNativePermissionSnapshot,
  isNativeTrackingEnabled,
  nativeSmsAvailable,
  onNativeImportProgress,
  onNativePending,
  resumeNativeImport,
  setNativeTrackingEnabled,
  startNativeImport,
} from '../parser/native';
import {
  deriveSmsAccessState,
  requestSmsAccess,
  SMS_INTAKE_PHASE,
  type SmsAccessState,
  type SmsPermissionResult,
} from '../permissions/smsAccess';
import { getSetting, setSetting, SETTING } from '../services/manage';
import { drainSmsQueue } from '../sms/drain';
import { useLedger } from './LedgerProvider';

export const DAY_MS = 86_400_000;

interface SmsValue {
  available: boolean;
  refresh: () => Promise<void>;
  access: SmsAccessState;
  tracking: boolean;
  /** Tracking was switched off because Android permission was removed. */
  pausedByRevocation: boolean;
  importState: NativeImportState | null;
  /** Events are being moved into the ledger right now. */
  syncing: boolean;
  acceptDisclosure: () => Promise<void>;
  requestPermission: () => Promise<SmsPermissionResult>;
  setTracking: (on: boolean) => Promise<void>;
  /** Imports messages received in the last `days` days. Returns false if one is already running. */
  startImport: (days: number) => Promise<boolean>;
  scanDuringSetup: () => Promise<boolean>;
  resumeImport: () => Promise<boolean>;
  cancelImport: () => Promise<void>;
}

const SmsContext = createContext<SmsValue | null>(null);

export function useSms(): SmsValue {
  const v = useContext(SmsContext);
  if (!v) throw new Error('useSms must be used inside SmsProvider');
  return v;
}

/** Screens refresh at most this often while a large import is being stored. */
const RELOAD_THROTTLE_MS = 1500;

/**
 * Connects the native SMS pipeline to the ledger. It drains sanitized events
 * when the app starts, when it returns to the foreground, and whenever native
 * code reports new ones, one drain at a time. Screens are told to reload in
 * throttled steps, so a long import never blocks taps or re-renders the app
 * per message. Holds no message data itself.
 */
export function SmsProvider({ children }: { children: ReactNode }) {
  const { ctx, changed } = useLedger();
  const [snapshot, setSnapshot] = useState(() => getNativePermissionSnapshot());
  const [disclosureAccepted, setDisclosureAccepted] = useState(false);
  const [tracking, setTrackingState] = useState(() => isNativeTrackingEnabled());
  const [pausedByRevocation, setPaused] = useState(false);
  const [importState, setImportState] = useState<NativeImportState | null>(null);
  const [syncing, setSyncing] = useState(false);

  const draining = useRef<Promise<boolean> | null>(null);
  const again = useRef(false);
  const lastReload = useRef(0);

  const drain = useCallback(() => {
    if (!nativeSmsAvailable) return Promise.resolve(false);
    if (draining.current) {
      again.current = true;
      return draining.current;
    }
    async function processQueue() {
      setSyncing(true);
      try {
        do {
          again.current = false;
          let storedBefore = 0;
          const sum = await drainSmsQueue(ctx, (s) => {
            const now = Date.now();
            if (s.stored > storedBefore && now - lastReload.current > RELOAD_THROTTLE_MS) {
              storedBefore = s.stored;
              lastReload.current = now;
              changed();
            }
          }, Infinity);
          if (sum.stored > storedBefore) {
            lastReload.current = Date.now();
            changed();
          }
          if (sum.interrupted) return false;
        } while (again.current);
        return true;
      } catch {
        return false;
      } finally {
        draining.current = null;
        setSyncing(false);
      }
    }
    draining.current = processQueue();
    return draining.current;
  }, [ctx, changed]);

  /** Re-reads permission state; pauses tracking if RECEIVE_SMS was revoked. */
  const refresh = useCallback(async () => {
    const snap = getNativePermissionSnapshot();
    setSnapshot(snap);
    const on = isNativeTrackingEnabled();
    if (on && snap && !snap.receiveSmsGranted) {
      await setNativeTrackingEnabled(false);
      setTrackingState(false);
      setPaused(true);
    } else {
      setTrackingState(on);
    }
    setImportState(await getNativeImportState());
  }, []);

  useEffect(() => {
    let live = true;
    getSetting(ctx, SETTING.smsDisclosureAt)
      .then((v) => live && setDisclosureAccepted(v !== null))
      .catch(() => undefined);
    const refreshAndDrain = async () => {
      await refresh();
      if (live) await drain();
    };
    void Promise.resolve().then(async () => { if (live) await refreshAndDrain(); }).catch(() => undefined);
    const offPending = onNativePending(() => void drain());
    const offProgress = onNativeImportProgress((s) => {
      setImportState(s);
      if (s.state !== 'running') void drain();
    });
    const appSub = RNAppState.addEventListener('change', (st) => {
      if (st === 'active') void refreshAndDrain().catch(() => undefined);
    });
    return () => {
      live = false;
      offPending();
      offProgress();
      appSub.remove();
    };
  }, [ctx, refresh, drain]);

  const acceptDisclosure = useCallback(async () => {
    await setSetting(ctx, SETTING.smsDisclosureAt, String(ctx.now()));
    setDisclosureAccepted(true);
  }, [ctx]);

  const requestPermission = useCallback(async () => {
    const result = await requestSmsAccess();
    await refresh();
    return result;
  }, [refresh]);

  const setTracking = useCallback(
    async (on: boolean) => {
      const snap = getNativePermissionSnapshot();
      if (on && !snap?.receiveSmsGranted) throw new Error('Allow SMS access first.');
      await setNativeTrackingEnabled(on);
      setTrackingState(on);
      if (on) setPaused(false);
    },
    [],
  );

  const startImport = useCallback(
    async (days: number) => {
      const to = Date.now();
      const started = await startNativeImport(Math.max(0, to - days * DAY_MS), to);
      setImportState(await getNativeImportState());
      return started;
    },
    [],
  );

  // The protected tabs (including Review) stay closed until the final batch is stored.
  const scanDuringSetup = useCallback(async () => {
    const previous = await getSetting(ctx, SETTING.setupHistory);
    if (previous === 'manual') return true;
    if (!previous) {
      await setSetting(ctx, SETTING.setupHistory, 'attempted');
      const to = ctx.now();
      if (!await startNativeImport(threeMonthsAgoNpt(to), to)) return false;
    }
    let job = await getNativeImportState();
    while (job?.state === 'running') {
      await new Promise(resolve => setTimeout(resolve, 350));
      job = await getNativeImportState();
    }
    setImportState(job);
    const stored = await drain();
    return job?.state === 'done' && stored;
  }, [ctx, drain]);

  const resumeImport = useCallback(async () => {
    const ok = await resumeNativeImport();
    setImportState(await getNativeImportState());
    return ok;
  }, []);

  const cancelImport = useCallback(async () => {
    await cancelNativeImport();
  }, []);

  const access = useMemo(
    () => deriveSmsAccessState({ phase: SMS_INTAKE_PHASE, snapshot, disclosureAccepted }),
    [snapshot, disclosureAccepted],
  );

  const value = useMemo<SmsValue>(
    () => ({
      available: nativeSmsAvailable && snapshot !== null,
      refresh,
      access,
      tracking,
      pausedByRevocation,
      importState,
      syncing,
      acceptDisclosure,
      requestPermission,
      setTracking,
      scanDuringSetup,
      startImport,
      resumeImport,
      cancelImport,
    }),
    [access, snapshot, refresh, tracking, pausedByRevocation, importState, syncing, acceptDisclosure, requestPermission, setTracking, scanDuringSetup, startImport, resumeImport, cancelImport],
  );

  return <SmsContext.Provider value={value}>{children}</SmsContext.Provider>;
}
