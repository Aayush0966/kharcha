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
  if (!s || !s.supported) return { kind: 'unavailable' };
  if (!s.trackingEnabled) return { kind: 'off' };
  if (!s.accessGranted) return { kind: 'needs_access' };
  if (!s.apps.some((a) => a.installed)) return { kind: 'no_apps_installed' };
  if (!s.apps.some((a) => a.selected)) return { kind: 'no_apps_selected' };
  const changed = s.apps.filter((a) => a.selected && a.signerMatches === false).map((a) => a.packageName);
  if (changed.length) return { kind: 'signer_changed', packages: changed };
  if (!s.listenerConnected) return { kind: 'disconnected' };
  return { kind: 'active' };
}

export const NOTIFICATION_STATE_LABEL: Record<NotificationTrackingState['kind'], string> = {
  unavailable: 'Not available in this build',
  off: 'Off',
  needs_access: 'Notification access not granted',
  no_apps_installed: 'No supported app installed',
  no_apps_selected: 'No app selected',
  signer_changed: 'An app changed; check it',
  disconnected: 'Listener not connected',
  active: 'On',
};
