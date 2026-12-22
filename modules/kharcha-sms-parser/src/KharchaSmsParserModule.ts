import { NativeModule, requireOptionalNativeModule } from 'expo';

import type {
  KharchaSmsParserModuleEvents,
  NativeImportState,
  NativeSimSuggestion,
  NativeNotificationStatus,
  NativeQueuedEvent,
  NativeSmsPermissionStatus,
  NativeSmsDiagnostics,
  ParserInfo,
} from './KharchaSmsParser.types';

declare class KharchaSmsParserModule extends NativeModule<KharchaSmsParserModuleEvents> {
  getParserInfo(): ParserInfo;
  getSmsPermissionStatus(): NativeSmsPermissionStatus;
  isTrackingEnabled(): boolean;
  setTrackingEnabled(enabled: boolean): Promise<boolean>;
  startInboxImport(fromMs: number, toMs: number): Promise<boolean>;
  resumeInboxImport(): Promise<boolean>;
  cancelInboxImport(): Promise<boolean>;
  getImportState(): Promise<NativeImportState | null>;
  drainPendingEvents(limit: number): Promise<NativeQueuedEvent[]>;
  ackPendingEvents(ids: string[]): Promise<boolean>;
  pendingEventCount(): Promise<number>;
  captureHealth?(): Promise<{
    lastScan: number; scanning: boolean; failed: boolean; lastFailure: number;
    pending: number; review: number; archived: number; damaged: number;
    scheduled: boolean; batteryOptimized: boolean;
    /** Absent in builds before alert history. */
    total?: number; samples?: number; collectSamples?: boolean;
  }>;
  nextCaptureReview?(): Promise<{ id: string; at: number; source: string; body: string } | null>;
  setSampleCollection?(enabled: boolean): Promise<void>;
  /** JSON string of every decrypted capture; user-initiated export only. */
  exportRawCaptures?(): Promise<string>;
  resolveCapture?(id: string): Promise<void>;
  dismissCaptureWarning?(at: number): Promise<void>;
  recoverNow?(): Promise<void>;
  getSmsDiagnostics?(): Promise<NativeSmsDiagnostics>;
  recordSmsDrain?(stored: number, duplicate: number, rejected: number, failed: boolean): Promise<void>;
  clearSmsDiagnostics?(): Promise<void>;
  resetSmsState(): Promise<boolean>;
  /** Absent in builds older than Phase 3.5. */
  providerIcon?(providerId: string): Promise<string | null>;
  getNotificationStatus?(): Promise<NativeNotificationStatus>;
  fingerprintPhone?(number: string): Promise<string | null>;
  getSimSuggestions?(): Promise<NativeSimSuggestion[]>;
  setNotificationTrackingEnabled?(enabled: boolean): Promise<boolean>;
  /** Provider ids of the user's active accounts, and SMS senders the user mapped to one of their banks. */
  setIntakeSources?(providerIds: string[], smsSenders: string[]): Promise<boolean>;
  openNotificationAccessSettings?(): Promise<boolean>;
}

/** Null in Expo Go, on web, and in Jest: the app must work without it. */
export default requireOptionalNativeModule<KharchaSmsParserModule>('KharchaSmsParser');
