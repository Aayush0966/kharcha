import type { InstitutionKind } from '../domain/models';

/**
 * The providers Kharcha supports in this release: Global IME Bank and Laxmi
 * Sunrise Bank (SMS and app notifications), eSewa and Khalti (app
 * notifications only). Ids equal the institution ids in profiles.ts AND the
 * provider ids in the Kotlin registry
 * (modules/kharcha-sms-parser/parser-core/.../providers/Providers.kt), which
 * is the source of truth for sender aliases, notification apps, templates and
 * verification. This list is the fallback shown when the native module is absent.
 *
 * Automatic intake reads only the sources of institutions the user has an
 * active account with (loadIntakeSources): a provider's senders and apps are
 * ignored until its account is added. Every other sender is dropped unparsed.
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
    note: 'SMS from GBIME_ALERT and Global Smart Plus notifications, read by the generic parser. No Global IME message format is verified yet.',
  },
  {
    id: 'laxmi-sunrise',
    type: 'bank',
    verification: 'provisional',
    note: 'SMS from LAXMI and Laxmi Sunrise app notifications, read by the generic parser. No Laxmi message format is verified yet.',
  },
  {
    id: 'esewa',
    type: 'wallet',
    verification: 'provisional',
    note: 'App notifications only (eSewa sends no SMS), read by the generic parser. No eSewa notification format is verified yet.',
  },
  {
    id: 'khalti',
    type: 'wallet',
    verification: 'provisional',
    note: 'App notifications only (Khalti sends no SMS), read by the generic parser. No Khalti notification format is verified yet.',
  },
];

export function isSupportedSmsProvider(institutionId: string | null): boolean {
  return institutionId !== null && SUPPORTED_SMS_PROVIDERS.some((p) => p.id === institutionId);
}
