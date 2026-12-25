import { requireOptionalNativeModule } from 'expo';

export type WidgetKind = 'budget' | 'week' | 'goal' | 'quick';

interface KharchaWidgetsModule {
  /** Stores what the widgets show (a WidgetSnapshot as JSON), encrypted, and redraws them. */
  update(snapshot: string): Promise<void>;
  /** Forgets it. The widgets then ask the user to open Kharcha. */
  clear(): Promise<void>;
  /** Asks the launcher to add a widget. False when the launcher cannot. */
  pin(kind: WidgetKind): Promise<boolean>;
}

/** Null where the native module is not built in (tests, other platforms). */
export default requireOptionalNativeModule<KharchaWidgetsModule>('KharchaWidgets');
