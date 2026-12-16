import { File, Paths } from 'expo-file-system';

export const APP_EVENTS = {
  app_started: 'App started',
  fonts_failed: 'App fonts could not load; using system fonts',
  ledger_ready: 'Local ledger opened',
  ledger_open_failed: 'Local ledger could not open',
  ledger_read_failed: 'Could not read from the local ledger',
  ledger_save_failed: 'Could not save to the local ledger',
  notification_check_failed: 'Could not check notification access',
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

type Code = keyof typeof APP_EVENTS;
type Entry = { at: number; code: Code };
const LIMIT = 80;
const logFile = () => new File(Paths.document, 'app-diagnostics-v1.json');
let pending: Promise<void> = Promise.resolve();

async function read(): Promise<Entry[]> {
  const file = logFile();
  if (!file.exists || file.size > 16_384) return [];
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
  if (!Object.hasOwn(APP_EVENTS, code)) return;
  const at = Date.now();
  pending = pending.then(async () => {
    const rows = await read().catch(() => []);
    if (rows.slice(-8).some((row) => row.code === code && at - row.at >= 0 && at - row.at < 30_000)) return;
    const file = logFile();
    if (!file.exists) file.create();
    await file.write(JSON.stringify([...rows, { at, code }].slice(-LIMIT)));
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
