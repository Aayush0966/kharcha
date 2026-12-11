import type { InstitutionKind } from '../domain/models';

/**
 * The SMS providers Kharcha supports in this release: Global IME Bank, eSewa
 * and Khalti. Ids equal the institution ids in profiles.ts AND the provider
 * ids in the Kotlin registry
 * (modules/kharcha-sms-parser/parser-core/.../providers/Providers.kt), which
 * is the source of truth for sender aliases, templates and verification.
 * This list is the fallback shown when the native module is absent.
 *
 * Other banks still work: their messages go through the generic parser and
 * the user confirms the sender, exactly like a PROVISIONAL provider. Adding a
 * provider here is optional and only changes what the Sources screen shows.
 */
export interface SmsProviderListing {
  id: string;
  type: Extract<InstitutionKind, 'bank' | 'wallet'>;
  verification: 'verified' | 'provisional' | 'unsupported';
  note: string;
}

export const SUPPORTED_SMS_PROVIDERS: readonly SmsProviderListing[] = [
  {
    id: 'gibl',
    type: 'bank',
    verification: 'provisional',
    note: 'Read by the generic parser. Confirm the sender once; no Global IME message format is verified yet.',
  },
  {
    id: 'esewa',
    type: 'wallet',
    verification: 'provisional',
    note: 'Read by the generic parser. Confirm the sender once; no eSewa message format is verified yet.',
  },
  {
    id: 'khalti',
    type: 'wallet',
    verification: 'provisional',
    note: 'Read by the generic parser. Confirm the sender once; no Khalti message format is verified yet.',
  },
];

export function isSupportedSmsProvider(institutionId: string | null): boolean {
  return institutionId !== null && SUPPORTED_SMS_PROVIDERS.some((p) => p.id === institutionId);
}
