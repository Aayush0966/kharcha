import type { InstitutionKind } from '../domain/models';

/**
 * Extensible institution profiles.
 *
 * RULES (see docs/PARSER_FIXTURES.md):
 * - `senderIds` stays empty until a sender ID is verified from a primary source
 *   (the institution's own documentation or a message the user owns). Nothing
 *   here is guessed. It must equal the provider's `senderAliases` in the
 *   Kotlin registry (parser-core/.../providers). A sender ID resolves to its
 *   institution only while the user has an active account there. Wallets have
 *   none: they are read from app notifications only.
 * - `templates` lists institution-specific parser templates by id@version.
 *   None are shipped: no real SMS format has been verified. The generic
 *   keyword templates in the Kotlin parser handle all senders until then.
 * - `aliases` are brand names only, used to recognise the institution when it
 *   appears as a counterparty in message text (for example a bank message that
 *   mentions a wallet). They are not SMS formats.
 * - The bank list reflects public information and must be re-checked against
 *   Nepal Rastra Bank's current list of licensed institutions before release;
 *   mergers change it often.
 */

export type VerificationStatus = 'unverified' | 'verified';

export interface InstitutionProfile {
  id: string;
  name: string;
  kind: InstitutionKind;
  aliases: readonly string[];
  senderIds: readonly string[];
  senderIdStatus: VerificationStatus;
  templates: readonly string[];
}

function profile(
  id: string,
  name: string,
  kind: InstitutionKind,
  aliases: readonly string[],
  senderIds: readonly string[] = [],
): InstitutionProfile {
  return { id, name, kind, aliases, senderIds, senderIdStatus: senderIds.length ? 'verified' : 'unverified', templates: [] };
}

export const WALLET_PROFILES: readonly InstitutionProfile[] = [
  profile('esewa', 'eSewa', 'wallet', ['esewa', 'e-sewa', 'e sewa']),
  profile('khalti', 'Khalti', 'wallet', ['khalti']),
  profile('imepay', 'IME Pay', 'wallet', ['ime pay', 'imepay']),
];

export const PAYMENT_NETWORK_PROFILES: readonly InstitutionProfile[] = [
  profile('fonepay', 'Fonepay', 'payment_network', ['fonepay']),
  profile('nchl-connectips', 'connectIPS (NCHL)', 'payment_network', ['connectips', 'connect ips']),
  profile('nchl-nepalpay', 'NEPALPAY (NCHL)', 'payment_network', ['nepalpay']),
  profile('sct', 'SCT Network', 'payment_network', ['sct']),
];

export const BANK_PROFILES: readonly InstitutionProfile[] = [
  profile('nabil', 'Nabil Bank', 'bank', ['nabil']),
  profile('nimb', 'Nepal Investment Mega Bank', 'bank', ['nimb', 'investment mega']),
  profile('gibl', 'Global IME Bank', 'bank', ['global ime', 'glbbn', 'glbb'], ['GBIME_ALERT']),
  profile('nicasia', 'NIC Asia Bank', 'bank', ['nic asia']),
  profile('hbl', 'Himalayan Bank', 'bank', ['himalayan bank']),
  profile('sbi-nepal', 'Nepal SBI Bank', 'bank', ['nepal sbi']),
  profile('everest', 'Everest Bank', 'bank', ['everest bank']),
  profile('scb-nepal', 'Standard Chartered Bank Nepal', 'bank', ['standard chartered']),
  profile('kumari', 'Kumari Bank', 'bank', ['kumari bank']),
  profile('laxmi-sunrise', 'Laxmi Sunrise Bank', 'bank', ['laxmi sunrise', 'lxbln', 'lxbl'], ['LAXMI']),
  profile('prabhu', 'Prabhu Bank', 'bank', ['prabhu bank']),
  profile('siddhartha', 'Siddhartha Bank', 'bank', ['siddhartha bank']),
  profile('nmb', 'NMB Bank', 'bank', ['nmb bank']),
  profile('prime', 'Prime Commercial Bank', 'bank', ['prime commercial']),
  profile('sanima', 'Sanima Bank', 'bank', ['sanima']),
  profile('mbl', 'Machhapuchchhre Bank', 'bank', ['machhapuchchhre']),
  profile('citizens', 'Citizens Bank International', 'bank', ['citizens bank']),
  profile('nbl', 'Nepal Bank', 'bank', ['nepal bank']),
  profile('rbb', 'Rastriya Banijya Bank', 'bank', ['rastriya banijya']),
  profile('adbl', 'Agricultural Development Bank', 'bank', ['agricultural development bank']),
];

export const CASH_PROFILE: InstitutionProfile = profile('cash', 'Cash', 'cash', []);

export const ALL_PROFILES: readonly InstitutionProfile[] = [
  ...WALLET_PROFILES,
  ...BANK_PROFILES,
  ...PAYMENT_NETWORK_PROFILES,
  CASH_PROFILE,
];

export function findProfile(id: string): InstitutionProfile | undefined {
  return ALL_PROFILES.find((p) => p.id === id);
}

/** The institution whose listed sender ID this is (case-insensitive), or null. Never a wallet. */
export function institutionForSenderId(sender: string): string | null {
  const s = sender.trim().toUpperCase();
  return ALL_PROFILES.find((p) => p.kind !== 'wallet' && p.senderIds.includes(s))?.id ?? null;
}
