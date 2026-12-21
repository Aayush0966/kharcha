import type { NativeNotificationStatus } from '../../modules/kharcha-sms-parser';

/**
 * App-notification tracking.
 *
 * This is not the POST_NOTIFICATIONS runtime permission (which lets an app
 * SHOW notifications). Reading them needs "Notification access", which only
 * the user can grant, in Android settings. Android grants that access for
 * every app's notifications; it cannot be limited to chosen apps. Kharcha
 * limits itself: its listener ignores, without reading, every notification
 * that is not from an allowlisted provider app the user selected here.
 *
 * Layers that must all agree before a notification is read:
 *   1. Switch: notification tracking is on (stored natively; the listener
 *      component is disabled while it is off).
 *   2. Android: the user granted Notification access to Kharcha.
 *   3. Source: the package is in the provider registry, the user selected it,
 *      and it is signed by the certificate pinned when it was selected.
 */
export type NotificationTrackingState =
  /** No native module, or a build older than Phase 3.5. */
  | { kind: 'unavailable' }
  | { kind: 'checking' }
  | { kind: 'check_failed' }
  | { kind: 'off' }
  /** Switch on, Android access not granted (never granted, or revoked). */
  | { kind: 'needs_access' }
  /** None of the supported apps is installed. */
  | { kind: 'no_apps_installed' }
  /** Supported apps installed but none selected. */
  | { kind: 'no_apps_selected' }
  /** A selected app's signer no longer matches the pin; its notifications are ignored. */
  | { kind: 'signer_changed'; packages: string[] }
  /** Access granted but Android has not bound the listener (yet), or unbound it. */
  | { kind: 'disconnected' }
  | { kind: 'active' };

export function deriveNotificationState(s: NativeNotificationStatus | null): NotificationTrackingState {
  if (!s || !s.supported || s.listenerDeclared === false) return { kind: 'unavailable' };
  if (!s.trackingEnabled) return { kind: 'off' };
  if (!s.accessGranted) return { kind: 'needs_access' };
  const eligible = s.apps.filter((a) => a.allowed ?? a.selected);
  if (!eligible.length) return { kind: 'no_apps_selected' };
  const installed = eligible.filter((a) => a.installed);
  if (!installed.length) return { kind: 'no_apps_installed' };
  const selected = installed.filter((a) => a.selected);
  if (!selected.length) return { kind: 'no_apps_selected' };
  const changed = selected.filter((a) => a.signerMatches === false).map((a) => a.packageName);
  if (changed.length) return { kind: 'signer_changed', packages: changed };
  if (!s.listenerConnected) return { kind: 'disconnected' };
  return { kind: 'active' };
}

/** Polls native status until the listener reports connected or attempts run out. */
export async function waitForListenerConnected(
  fetchStatus: () => Promise<NativeNotificationStatus | null>,
  attempts = 10,
  delayMs = 1000,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<boolean> {
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await sleep(delayMs);
    const s = await fetchStatus().catch(() => null);
    if (s?.listenerConnected) return true;
  }
  return false;
}

export const NOTIFICATION_STATE_LABEL: Record<NotificationTrackingState['kind'], string> = {
  checking: 'Checking access…',
  check_failed: 'Could not check access',
  unavailable: 'Not in the installed build',
  off: 'Off',
  needs_access: 'Notification access not granted',
  no_apps_installed: 'Install the app for your account',
  no_apps_selected: 'No matching account and verified app',
  signer_changed: 'An app changed; check it',
  disconnected: 'Listener not connected',
  active: 'On',
};
