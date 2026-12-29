import { File, Paths } from 'expo-file-system';

export const APP_EVENTS = {
  sms_linked: 'SMS · Payment recorded',
  notification_linked: 'Notification · Payment recorded',
  sms_matched: 'SMS · Existing payment matched',
  notification_matched: 'Notification · Existing payment matched',
  sms_duplicate: 'SMS · Duplicate matched',
  notification_duplicate: 'Notification · Duplicate matched',
  sms_replay: 'SMS · Already processed',
  notification_replay: 'Notification · Already processed',
  sms_unresolved_account: 'SMS · Account needed in Review',
  notification_unresolved_account: 'Notification · Account needed in Review',
  sms_rejected: 'SMS · Invalid payment details',
  notification_rejected: 'Notification · Invalid payment details',
  envelope_rejected: 'Could not read a queued alert',
  sms_check_failed: 'Could not check SMS access',
  sms_enabled: 'SMS tracking enabled',
  sms_disabled: 'SMS tracking paused',
  notification_enabled: 'Notification tracking requested',
  notification_disabled: 'Notification tracking paused',
  sms_scan_started: 'SMS scan started',
  receipt_received: 'Shared receipt · Received',
  receipt_error: 'Shared receipt · Import could not finish',
  receipt_review: 'Shared receipt · Waiting for confirmation',
  receipt_saved: 'Shared receipt · Payment recorded',
  receipt_merged: 'Shared receipt · Matched existing payment',
  receipt_duplicate: 'Shared receipt · Already recorded',
  app_started: 'App started',
  fonts_failed: 'App fonts could not load; using system fonts',
  ledger_ready: 'Local ledger opened',
  ledger_open_failed: 'Local ledger could not open',
  ledger_read_failed: 'Could not read from the local ledger',
  ledger_save_failed: 'Could not save to the local ledger',
  notification_check_failed: 'Could not check notification access',
  notification_reconnected: 'Notification listener reconnected',
  notification_reconnect_failed: 'Notification listener still not connected after reconnect',
  tracking_sync_failed: 'Could not sync tracking sources',
  tracking_save_failed: 'Could not save incoming alerts; pending items can retry',
  sms_permission_removed: 'SMS tracking paused: Android permission removed',
  sms_scan_failed: 'SMS history scan stopped with an error',
  sms_scan_finished: 'SMS history scan finished',
  export_failed: 'Statement export failed',
  pdf_read_failed: 'Could not read PDF statement',
  csv_read_failed: 'Could not read CSV statement',
  statement_saved: 'Statement import saved',
} as const;

export type Code = keyof typeof APP_EVENTS;
type Entry = { at: number; code: Code };
const LIMIT = 160;
const logFile = () => new File(Paths.document, 'app-diagnostics-v1.json');
let pending: Promise<void> = Promise.resolve();

async function read(): Promise<Entry[]> {
  const file = logFile();
  if (!file.exists || file.size > 32_768) return [];
  const raw: unknown = JSON.parse(await file.text());
  if (!Array.isArray(raw)) return [];
  return raw.slice(-LIMIT).flatMap((item: Partial<Entry> | null): Entry[] => {
    const at = item?.at;
    const code = item?.code;
    return typeof at === 'number' && Number.isSafeInteger(at) && at > 0 && at <= 8.64e15
      && typeof code === 'string' && Object.hasOwn(APP_EVENTS, code) ? [{ at, code }] : [];
  });
}

/** Never pass errors or business data: only these fixed event codes are persisted. */
export function noteAppEvent(code: Code) {
  recordEvents([{ at: Date.now(), code }], true);
}

// One write per native batch. Never collapse distinct payments arriving together.
export function recordEvents(batch: readonly Entry[], coalesce = false) {
  if (!batch.length) return;
  const safe = batch.filter(e => Object.hasOwn(APP_EVENTS, e.code) && Number.isSafeInteger(e.at))
    .map(({ at, code }) => ({ at, code }));
  const first = safe[0];
  if (!first) return;
  const { at, code } = first;
  pending = pending.then(async () => {
    const rows = await read().catch(() => []);
    if (coalesce && rows.slice(-8).some((row) => row.code === code && at - row.at >= 0 && at - row.at < 30_000)) return;
    const file = logFile();
    if (!file.exists) file.create();
    await file.write(JSON.stringify([...rows, ...safe].slice(-LIMIT)));
  }).catch(() => undefined);
}

export async function readAppLog() {
  await pending;
  return (await read()).reverse();
}

export function clearAppLog() {
  const deletion = pending.then(() => {
    const file = logFile();
    if (file.exists) file.delete();
  });
  pending = deletion.catch(() => undefined);
  return deletion;
}
