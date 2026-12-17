import { noteAppEvent, recordEvents } from '../diagnostics/appLog';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState as RNAppState } from 'react-native';

import type { NativeImportState } from '../../modules/kharcha-sms-parser';
import { DAY, startOfDayNpt } from '../domain/time';
import {
  cancelNativeImport,
  getNativeImportState,
  getNativePermissionSnapshot,
  recordNativeSmsDrain,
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

export type SmsImportRange = 'today' | number;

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
  /** Imports from Nepal midnight or the selected number of days back. */
  startImport: (range: SmsImportRange) => Promise<boolean>;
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
          }, Infinity, recordEvents);
          if (sum.stored > storedBefore) {
            lastReload.current = Date.now();
            changed();
          }
          if (sum.stored || sum.replays || sum.rejected || sum.interrupted) {
            void recordNativeSmsDrain(sum.stored, sum.replays, sum.rejected, sum.interrupted).catch(() => undefined);
          }
          if (sum.interrupted) {
            noteAppEvent('tracking_save_failed');
            return false;
          }
        } while (again.current);
        return true;
      } catch {
        noteAppEvent('tracking_save_failed');
        void recordNativeSmsDrain(0, 0, 0, true).catch(() => undefined);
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
      noteAppEvent('sms_permission_removed');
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
    // A status query failure must never block already queued payments.
    let retry: ReturnType<typeof setTimeout> | undefined;
    const flush = async (attempt = 0): Promise<void> => {
      if (!live) return;
      const ok = await drain();
      if (!live) return;
      clearTimeout(retry);
      if (nativeSmsAvailable && !ok) {
        // Retain failed events across restarts and keep retrying while alive.
        const next = Math.min(6, attempt + 1);
        retry = setTimeout(() => void flush(next), Math.min(120_000, 2000 * 2 ** attempt));
      }
    };
    const refreshAndDrain = async () => {
      await refresh().catch(() => noteAppEvent('sms_check_failed'));
      await flush();
    };
    void Promise.resolve().then(async () => { if (live) await refreshAndDrain(); }).catch(() => undefined);
    const offPending = onNativePending(() => void flush());
    const offProgress = onNativeImportProgress((s) => {
      setImportState(s);
      if (s.state === 'failed') noteAppEvent('sms_scan_failed');
      if (s.state === 'done') noteAppEvent('sms_scan_finished');
      if (s.state !== 'running') void flush();
    });
    const appSub = RNAppState.addEventListener('change', (st) => {
      if (st === 'active') void refreshAndDrain().catch(() => undefined);
    });
    return () => {
      live = false;
      clearTimeout(retry);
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
      noteAppEvent(on ? 'sms_enabled' : 'sms_disabled');
      if (on) setPaused(false);
    },
    [],
  );

  const startImport = useCallback(
    async (range: SmsImportRange) => {
      const to = Date.now();
      const from = range === 'today' ? startOfDayNpt(to) : to - range * DAY;
      const started = await startNativeImport(Math.max(0, from), to);
      setImportState(await getNativeImportState());
      if (started) noteAppEvent('sms_scan_started');
      return started;
    },
    [],
  );

  // History is only ever scanned when the user asks (startImport from
  // Settings), never automatically during setup or first open.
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
      startImport,
      resumeImport,
      cancelImport,
    }),
    [access, snapshot, refresh, tracking, pausedByRevocation, importState, syncing, acceptDisclosure, requestPermission, setTracking, startImport, resumeImport, cancelImport],
  );

  return <SmsContext.Provider value={value}>{children}</SmsContext.Provider>;
}
