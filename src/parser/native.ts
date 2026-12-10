import KharchaSmsParser from '../../modules/kharcha-sms-parser';
import type {
  NativeImportState,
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

/** False when the app is missing or its signer does not qualify. */
export async function setNativeNotificationApp(packageName: string, selected: boolean): Promise<boolean> {
  return (await KharchaSmsParser?.setNotificationAppSelected?.(packageName, selected)) ?? false;
}

export async function openNativeNotificationAccess(): Promise<boolean> {
  return (await KharchaSmsParser?.openNotificationAccessSettings?.()) ?? false;
}

/** Listener connected/disconnected or handled a notification. Carries no data. */
export function onNativeListenerState(listener: () => void): () => void {
  const sub = KharchaSmsParser?.addListener?.('onNotificationListenerState', listener);
  if (!sub) return () => undefined;
  return () => sub.remove();
}
