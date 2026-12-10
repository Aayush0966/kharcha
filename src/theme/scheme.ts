import { DEFAULT_FAMILY, variantOf, type FamilyId, type Mode } from './themes';
import type { SchemeName } from './tokens';

export type AppearancePreference = 'system' | 'light' | 'dark';

/** Light or dark for a stored preference and the current system setting. */
export function resolveMode(preference: AppearancePreference, system: 'light' | 'dark' | 'unspecified' | null | undefined): Mode {
  return preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;
}

/** Which palette to use for a stored preference, the current system setting and the chosen family. */
export function resolveScheme(
  preference: AppearancePreference,
  system: 'light' | 'dark' | 'unspecified' | null | undefined,
  familyId: FamilyId = DEFAULT_FAMILY,
): SchemeName {
  return variantOf(familyId, resolveMode(preference, system));
}
