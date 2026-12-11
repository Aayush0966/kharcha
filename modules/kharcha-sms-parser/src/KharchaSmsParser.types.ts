/**
 * Raw bridge types. Queued events are untrusted until validated by
 * `parseQueuedEnvelope` in src/parser/contract.ts.
 */
export type KharchaSmsParserModuleEvents = {
  /** Sanitized events are waiting in the native queue. Carries no data. */
  onPendingSmsEvents: () => void;
  onImportProgress: (state: NativeImportState) => void;
};

export type ProviderVerification = 'verified' | 'provisional' | 'unsupported';

export interface NativeProviderInfo {
  id: string;
  displayName: string;
  type: 'bank' | 'wallet';
  parserVersion: number;
  verification: ProviderVerification;
  senderCount: number;
  templateCount: number;
  accountIdentifier: 'account_number' | 'wallet_id' | 'card_number';
  rails: string[];
  supportNote: string;
}

export interface ParserInfo {
  parserVersion: string;
  schemaVersion: number;
  smsIntakeEnabled: boolean;
  templates: { id: string; version: number; institutionId: string | null; verified: boolean }[];
  /** Absent in builds older than Phase 3. */
  providers?: NativeProviderInfo[];
}

export interface NativeSmsPermissionStatus {
  readSmsDeclared: boolean;
  receiveSmsDeclared: boolean;
  readSmsGranted: boolean;
  receiveSmsGranted: boolean;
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
