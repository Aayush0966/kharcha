import { NativeModule, requireOptionalNativeModule } from 'expo';

import type {
  KharchaSmsParserModuleEvents,
  NativeImportState,
  NativeNotificationStatus,
  NativeQueuedEvent,
  NativeSmsPermissionStatus,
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
  resetSmsState(): Promise<boolean>;
  /** Absent in builds older than Phase 3.5. */
  getNotificationStatus?(): Promise<NativeNotificationStatus>;
  setNotificationTrackingEnabled?(enabled: boolean): Promise<boolean>;
  setNotificationAppSelected?(packageName: string, selected: boolean): Promise<boolean>;
  openNotificationAccessSettings?(): Promise<boolean>;
}

/** Null in Expo Go, on web, and in Jest: the app must work without it. */
export default requireOptionalNativeModule<KharchaSmsParserModule>('KharchaSmsParser');
