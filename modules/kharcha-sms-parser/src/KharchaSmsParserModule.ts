import { NativeModule, requireOptionalNativeModule } from 'expo';

import type {
  KharchaSmsParserModuleEvents,
  NativeImportState,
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
}

/** Null in Expo Go, on web, and in Jest: the app must work without it. */
export default requireOptionalNativeModule<KharchaSmsParserModule>('KharchaSmsParser');
