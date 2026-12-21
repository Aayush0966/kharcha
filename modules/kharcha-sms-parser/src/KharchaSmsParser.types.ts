/**
 * Raw bridge types. Queued events are untrusted until validated by
 * `parseQueuedEnvelope` in src/parser/contract.ts.
 */
export type KharchaSmsParserModuleEvents = {
  /** Sanitized events are waiting in the native queue. Carries no data. */
  onPendingSmsEvents: () => void;
  onImportProgress: (state: NativeImportState) => void;
  /** Notification listener connected, disconnected, or processed something. Carries no data. */
  onNotificationListenerState: () => void;
};

export interface ParserInfo {
  parserVersion: string;
  schemaVersion: number;
  smsIntakeEnabled: boolean;
}

/** Android 13+ "Allow restricted settings" state for this app; absent from older native builds. */
export type RestrictedSettingsState = 'not_applicable' | 'allowed' | 'restricted' | 'unknown';

export interface NativeSmsPermissionStatus {
  readSmsDeclared: boolean;
  receiveSmsDeclared: boolean;
  readSmsGranted: boolean;
  receiveSmsGranted: boolean;
  restrictedSettings?: RestrictedSettingsState;
}

export type ImportJobState = 'running' | 'interrupted' | 'cancelled' | 'done' | 'failed';

/** Counts and dates only. */
export interface NativeImportState {
  state: ImportJobState;
  fromMs: number;
  toMs: number;
  total: number;
  scanned: number;
  accepted: number;
  ignored: number;
  failure: 'permission' | 'error' | null;
  startedAt: number;
  updatedAt: number;
}

/** One queued event: `json` holds the sanitized envelope, never message text. */
export interface NativeQueuedEvent {
  id: string;
  json: string;
}

// ---------------------------------------------------------------------------
// App notifications (Phase 3.5)
// ---------------------------------------------------------------------------

export type NotificationOutcome =
  | 'processed'
  | 'duplicate'
  | 'ignored'
  | 'unsupported_format'
  | 'redacted'
  | 'rejected_source';

export interface NativeNotificationApp {
  providerId: string;
  displayName: string;
  packageName: string;
  installed: boolean;
  /** Read now: derived from the user's accounts, never chosen per app. */
  selected: boolean;
  /** The user has an account with this provider (absent from older native builds). */
  allowed?: boolean;
  /** Null until the app is selected and its signer pinned. False means the installed app's signer changed. */
  signerMatches: boolean | null;
}

/** Flags, dates, counts and package names only. Never notification text. */
export interface NativeNotificationStatus {
  supported: boolean;
  /** The installed APK contains the listener service (absent from older native builds). */
  listenerDeclared?: boolean;
  restrictedSettings?: RestrictedSettingsState;
  accessGranted: boolean;
  listenerConnected: boolean;
  trackingEnabled: boolean;
  lastProcessedAt: number | null;
  lastOutcome: NotificationOutcome | null;
  lastOutcomeAt: number | null;
  lastConnectedAt: number | null;
  lastDisconnectedAt: number | null;
  counts: Record<NotificationOutcome, number>;
  apps: NativeNotificationApp[];
}

/** Device-supplied hints, never a full number or proof of account ownership. */
export interface NativeSimSuggestion {
  slot: 1 | 2;
  carrier: 'ntc' | 'ncell' | 'other';
  carrierName: string;
  numberHint: string | null;
  numberFingerprint?: string | null;
  subscriptionId: number;
}

/** Local, bounded tracking status with no underlying messages or transaction fields. */
export interface NativeSmsDiagnostics {
  receiverEnabled: boolean;
  pending: number | null;
  live?: 'checking' | 'queued' | 'source_not_approved' | 'filtered' | 'unrecognized' | 'failed';
  liveAt?: number;
  drainAt?: number;
  stored?: number;
  duplicate?: number;
  rejected?: number;
  failed?: boolean;
}
