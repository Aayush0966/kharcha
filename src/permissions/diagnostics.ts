import KharchaSmsParser from '../../modules/kharcha-sms-parser';
import type { NativeNotificationStatus, RestrictedSettingsState } from '../../modules/kharcha-sms-parser';

/**
 * Plain reasons for "this doesn't work", told apart so the screen never
 * guesses (for example, never says "Expo Go" to someone on a dev build):
 *   - the installed app lacks the native feature (module, listener, manifest),
 *   - Android has not granted the permission or access,
 *   - Android's restricted settings block granting it,
 *   - the user turned tracking off in Kharcha (shown by the switches).
 */
export type BuildProblem = 'module_missing' | 'outdated_build' | 'listener_missing' | 'sms_not_declared';

export const BUILD_PROBLEM_TEXT: Record<BuildProblem, string> = {
  module_missing:
    'The installed app could not load the Kharcha tracking module. Install a current Kharcha development or release build.',
  outdated_build: 'The installed Kharcha build is older than app-notification tracking. Rebuild the app and reinstall it.',
  listener_missing: 'The installed Kharcha build has no notification listener in its manifest. Rebuild the app and reinstall it.',
  sms_not_declared:
    'Android could not confirm both SMS permissions in this build. Check again, then update the installed app if needed.',
};

export function notificationBuildProblem(status: NativeNotificationStatus | null): BuildProblem | null {
  if (!KharchaSmsParser) return 'module_missing';
  if (!KharchaSmsParser.getNotificationStatus) return 'outdated_build';
  if (status?.listenerDeclared === false) return 'listener_missing';
  return null;
}

export const RESTRICTED_TEXT =
  'Android is blocking this for Kharcha because it was installed from a file ("restricted settings"). Open App info for Kharcha, tap ⋮ at the top right, choose "Allow restricted settings", then try again.';

export function isRestricted(state: RestrictedSettingsState | undefined): boolean {
  return state === 'restricted';
}
