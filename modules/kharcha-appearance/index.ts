import { requireOptionalNativeModule } from 'expo';

import type { AppearancePreference } from '../../src/theme/scheme';

interface KharchaAppearanceModule {
  /** Stores the app's own night mode (Android 12+), which the system launch screen follows. */
  setAppNightMode(mode: AppearancePreference): boolean;
}

/** Null where the native module is not built in (tests, other platforms). */
const native = requireOptionalNativeModule<KharchaAppearanceModule>('KharchaAppearance');

/** Makes the next launch screen use this appearance. Best effort: a failure only leaves the launch screen on the system setting. */
export function rememberLaunchAppearance(mode: AppearancePreference): void {
  try {
    native?.setAppNightMode(mode);
  } catch {
    // The theme inside the app is unaffected.
  }
}
