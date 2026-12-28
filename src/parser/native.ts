import KharchaSmsParser from '../../modules/kharcha-sms-parser';
import type {
  NativeImportState,
  NativeSmsDiagnostics,
  NativeSimSuggestion,
  NativeNotificationStatus,
  NativeQueuedEvent,
  ParserInfo,
} from '../../modules/kharcha-sms-parser';
import type { PermissionSnapshot } from '../permissions/smsAccess';

/**
 * Thin wrappers over the native module. Every function is safe without it
 * (Expo Go, tests): it reports "unavailable" instead of throwing.
 */

export const nativeSmsAvailable = KharchaSmsParser !== null;
export const simDiscoveryAvailable = typeof KharchaSmsParser?.getSimSuggestions === 'function';

export async function fingerprintPhone(number: string): Promise<string | null> {
  return (await KharchaSmsParser?.fingerprintPhone?.(number)) ?? null;
}

export async function listNativeSimSuggestions(): Promise<NativeSimSuggestion[]> {
  return (await KharchaSmsParser?.getSimSuggestions?.()) ?? [];
}

/** Parser metadata, or null when the native module is not in this build. */
export function getNativeParserInfo(): ParserInfo | null {
  return KharchaSmsParser?.getParserInfo?.() ?? null;
}

export function getNativePermissionSnapshot(): PermissionSnapshot | null {
  return KharchaSmsParser?.getSmsPermissionStatus?.() ?? null;
}

export function isNativeTrackingEnabled(): boolean {
  return KharchaSmsParser?.isTrackingEnabled?.() ?? false;
}

/**
 * Asks native capture to repair itself: reschedule recovery, rebind the
 * notification listener, replay still-showing notifications. Safe to call
 * on every foreground; native side no-ops when tracking is off.
 */
export async function recoverNativeCapture(): Promise<void> {
  await KharchaSmsParser?.recoverNow?.().catch(() => undefined);
}

export async function setNativeTrackingEnabled(enabled: boolean): Promise<void> {
  await KharchaSmsParser?.setTrackingEnabled?.(enabled);
}

export async function startNativeImport(fromMs: number, toMs: number): Promise<boolean> {
  return (await KharchaSmsParser?.startInboxImport?.(fromMs, toMs)) ?? false;
}

export async function resumeNativeImport(): Promise<boolean> {
  return (await KharchaSmsParser?.resumeInboxImport?.()) ?? false;
}

export async function cancelNativeImport(): Promise<void> {
  await KharchaSmsParser?.cancelInboxImport?.();
}

export async function getNativeImportState(): Promise<NativeImportState | null> {
  return (await KharchaSmsParser?.getImportState?.()) ?? null;
}

export async function drainNativeQueue(limit: number): Promise<NativeQueuedEvent[]> {
  return (await KharchaSmsParser?.drainPendingEvents?.(limit)) ?? [];
}

export async function ackNativeQueue(ids: string[]): Promise<void> {
  if (ids.length) await KharchaSmsParser?.ackPendingEvents?.(ids);
}

export async function getNativeSmsDiagnostics(): Promise<NativeSmsDiagnostics | null> {
  return (await KharchaSmsParser?.getSmsDiagnostics?.()) ?? null;
}

export async function recordNativeSmsDrain(stored: number, duplicate: number, rejected: number, failed: boolean): Promise<void> {
  await KharchaSmsParser?.recordSmsDrain?.(stored, duplicate, rejected, failed);
}

export async function clearNativeSmsDiagnostics(): Promise<void> {
  await KharchaSmsParser?.clearSmsDiagnostics?.();
}

/** Erase-all: native queue, checkpoint and tracking switch. */
export async function resetNativeSmsState(): Promise<void> {
  await KharchaSmsParser?.resetSmsState?.();
}

/** Fires when sanitized events are waiting. Carries no data. */
export function onNativePending(listener: () => void): () => void {
  const sub = KharchaSmsParser?.addListener?.('onPendingSmsEvents', listener);
  if (!sub) return () => undefined;
  return () => sub.remove();
}

export function onNativeImportProgress(listener: (s: NativeImportState) => void): () => void {
  const sub = KharchaSmsParser?.addListener?.('onImportProgress', listener);
  if (!sub) return () => undefined;
  return () => sub.remove();
}

// -- App notifications (Phase 3.5) -------------------------------------------

/** Null without the native module or in builds older than Phase 3.5. */
export async function getNativeNotificationStatus(): Promise<NativeNotificationStatus | null> {
  return (await KharchaSmsParser?.getNotificationStatus?.()) ?? null;
}

export async function setNativeNotificationTracking(enabled: boolean): Promise<void> {
  await KharchaSmsParser?.setNotificationTrackingEnabled?.(enabled);
}

export class UnsupportedSourceSync extends Error {
  constructor() {
    super('Account sync requires a newer Kharcha build.');
  }
}

/** Tells native intake which accounts' sources it may read; see loadIntakeSources. */
export async function setNativeIntakeSources(providerIds: string[], smsSenders: string[]): Promise<void> {
  if (!KharchaSmsParser) return;
  if (!KharchaSmsParser.setIntakeSources) throw new UnsupportedSourceSync();
  if (!await KharchaSmsParser.setIntakeSources(providerIds, smsSenders)) throw new Error('Account sync failed.');
}

export async function openNativeNotificationAccess(): Promise<boolean> {
  return (await KharchaSmsParser?.openNotificationAccessSettings?.()) ?? false;
}

/** Keep payment messages from any sender or app, only to improve the parser. */
export async function setNativeSampleCollection(enabled: boolean): Promise<void> {
  await KharchaSmsParser?.setSampleCollection?.(enabled);
}

/** Every decrypted raw capture as JSON, or null without native support. */
export async function exportNativeRawCaptures(): Promise<string | null> {
  return (await KharchaSmsParser?.exportRawCaptures?.()) ?? null;
}

/** Listener connected/disconnected or handled a notification. Carries no data. */
export function onNativeListenerState(listener: () => void): () => void {
  const sub = KharchaSmsParser?.addListener?.('onNotificationListenerState', listener);
  if (!sub) return () => undefined;
  return () => sub.remove();
}
