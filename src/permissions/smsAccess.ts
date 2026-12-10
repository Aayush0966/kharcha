import { PermissionsAndroid, Platform } from 'react-native';

/**
 * SMS access.
 *
 * Three independent layers must all agree before a message is read:
 *   1. Build: READ_SMS/RECEIVE_SMS are declared by plugins/withSmsIntake.js;
 *      SEND_SMS, MMS, contacts and phone state stay blocked (app.config.ts).
 *   2. User: Kharcha's own disclosure is accepted, then Android's runtime
 *      prompt is granted. The app never prompts before the disclosure.
 *   3. Switch: tracking is on (stored natively, so the receiver can check it
 *      without JavaScript). Turning it off stops new ingestion and keeps
 *      everything already recorded.
 *
 * Revoking the permission in Android settings is detected on the next
 * foreground; the receiver and importer also re-check it themselves.
 */
export type SmsIntakePhase = 'deferred' | 'enabled';
export const SMS_INTAKE_PHASE: SmsIntakePhase = 'enabled';

export interface PermissionSnapshot {
  readSmsDeclared: boolean;
  receiveSmsDeclared: boolean;
  readSmsGranted: boolean;
  receiveSmsGranted: boolean;
  restrictedSettings?: 'not_applicable' | 'allowed' | 'restricted' | 'unknown';
}

export type SmsAccessState =
  /** Feature not built into this release. */
  | { kind: 'deferred' }
  /** Running without the native module (Expo Go, tests, web). */
  | { kind: 'unavailable' }
  /** Build does not declare the permissions (misconfiguration). */
  | { kind: 'not_declared' }
  /** User has not yet seen and accepted Kharcha's disclosure. */
  | { kind: 'needs_disclosure' }
  | { kind: 'needs_permission' }
  /** Only one of the two permissions is granted. */
  | { kind: 'partial'; canImport: boolean; canReceive: boolean }
  | { kind: 'granted' };

export function deriveSmsAccessState(input: {
  phase: SmsIntakePhase;
  snapshot: PermissionSnapshot | null;
  disclosureAccepted: boolean;
}): SmsAccessState {
  if (input.phase === 'deferred') return { kind: 'deferred' };
  const s = input.snapshot;
  if (!s) return { kind: 'unavailable' };
  // A runtime grant is also evidence of a declaration when package metadata is unavailable.
  if ((!s.readSmsDeclared && !s.readSmsGranted) || (!s.receiveSmsDeclared && !s.receiveSmsGranted)) return { kind: 'not_declared' };
  if (!input.disclosureAccepted) return { kind: 'needs_disclosure' };
  if (!s.readSmsGranted && !s.receiveSmsGranted) return { kind: 'needs_permission' };
  if (!s.readSmsGranted || !s.receiveSmsGranted) {
    return { kind: 'partial', canImport: s.readSmsGranted, canReceive: s.receiveSmsGranted };
  }
  return { kind: 'granted' };
}

export class SmsAccessDeferredError extends Error {
  override name = 'SmsAccessDeferredError';
  constructor() {
    super('SMS access is not part of this release.');
  }
}

/** 'blocked' means Android will not show the prompt again; only system settings can grant it. */
export type SmsPermissionResult = 'granted' | 'partial' | 'denied' | 'blocked';

/**
 * Shows Android's permission prompt for READ_SMS and RECEIVE_SMS. Call only
 * after the user accepted Kharcha's disclosure. Never asks for anything else.
 */
export async function requestSmsAccess(phase: SmsIntakePhase = SMS_INTAKE_PHASE): Promise<SmsPermissionResult> {
  if (phase === 'deferred') throw new SmsAccessDeferredError();
  if (Platform.OS !== 'android') return 'denied';
  const { READ_SMS, RECEIVE_SMS } = PermissionsAndroid.PERMISSIONS;
  const res = await PermissionsAndroid.requestMultiple([READ_SMS, RECEIVE_SMS]);
  const values = [res[READ_SMS], res[RECEIVE_SMS]];
  const granted = values.filter((v) => v === PermissionsAndroid.RESULTS.GRANTED).length;
  if (granted === 2) return 'granted';
  if (values.some((v) => v === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN)) return 'blocked';
  return granted === 1 ? 'partial' : 'denied';
}
