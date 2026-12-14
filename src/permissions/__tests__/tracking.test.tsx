import type { NativeNotificationApp, NativeNotificationStatus } from '../../../modules/kharcha-sms-parser';
import { deriveNotificationState } from '../notificationAccess';
import { deriveSmsAccessState } from '../smsAccess';

test('runtime grants count as declarations without bypassing SMS disclosure', () => {
  const snapshot = { readSmsDeclared: false, receiveSmsDeclared: false, readSmsGranted: true, receiveSmsGranted: true };
  const input = { phase: 'enabled' as const, snapshot, disclosureAccepted: false };
  expect(deriveSmsAccessState(input).kind).toBe('needs_disclosure');
  expect(deriveSmsAccessState({ ...input, disclosureAccepted: true }).kind).toBe('granted');
  expect(deriveSmsAccessState({ ...input, snapshot: { ...snapshot, readSmsGranted: false } }).kind).toBe('not_declared');
});

test('an unrelated installed app cannot make a missing or changed account app appear active', () => {
  const app = { allowed: true, selected: true, installed: false, signerMatches: null, packageName: 'wallet' } as NativeNotificationApp;
  const status = { supported: true, trackingEnabled: true, listenerConnected: true, accessGranted: true,
    apps: [app, { ...app, allowed: false, installed: true, selected: false }] } as NativeNotificationStatus;
  expect(deriveNotificationState(status).kind).toBe('no_apps_installed');
  app.installed = true;
  app.signerMatches = false;
  expect(deriveNotificationState(status).kind).toBe('signer_changed');
  app.signerMatches = true;
  expect(deriveNotificationState(status).kind).toBe('active');
  expect(deriveNotificationState({ ...status, accessGranted: false }).kind).toBe('needs_access');
  expect(deriveNotificationState({ ...status, listenerConnected: false }).kind).toBe('disconnected');
});
