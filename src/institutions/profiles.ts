import type { InstitutionKind } from '../domain/models';
import { SUPPORTED } from './supported.generated';

export interface InstitutionProfile {
  id: string;
  name: string;
  kind: InstitutionKind;
  /** Names used for it in other institutions' messages. Lower case. */
  aliases: readonly string[];
  /** SMS sender IDs. Read only while the user has an account there. Always empty for a wallet. */
  senderIds: readonly string[];
}

const named = (kind: InstitutionKind, id: string, name: string, ...aliases: string[]): InstitutionProfile =>
  ({ id, name, kind, aliases, senderIds: [] });

/**
 * Institutions the user can add an account for, but whose messages Kharcha
 * cannot read yet. To support one, add banks/<id>.json with the same id: it
 * then replaces the entry here (docs/ADDING_A_BANK.md).
 *
 * Bank names change with mergers; check them against Nepal Rastra Bank's list
 * of licensed institutions before a release.
 */
const NOT_READ_YET: readonly InstitutionProfile[] = [
  named('wallet', 'imepay', 'IME Pay', 'ime pay', 'imepay'),
  named('bank', 'nabil', 'Nabil Bank', 'nabil'),
  named('bank', 'nimb', 'Nepal Investment Mega Bank', 'nimb', 'investment mega'),
  named('bank', 'nicasia', 'NIC Asia Bank', 'nic asia'),
  named('bank', 'hbl', 'Himalayan Bank', 'himalayan bank'),
  named('bank', 'sbi-nepal', 'Nepal SBI Bank', 'nepal sbi'),
  named('bank', 'everest', 'Everest Bank', 'everest bank'),
  named('bank', 'scb-nepal', 'Standard Chartered Bank Nepal', 'standard chartered'),
  named('bank', 'kumari', 'Kumari Bank', 'kumari bank'),
  named('bank', 'prabhu', 'Prabhu Bank', 'prabhu bank'),
  named('bank', 'siddhartha', 'Siddhartha Bank', 'siddhartha bank'),
  named('bank', 'nmb', 'NMB Bank', 'nmb bank'),
  named('bank', 'prime', 'Prime Commercial Bank', 'prime commercial'),
  named('bank', 'sanima', 'Sanima Bank', 'sanima'),
  named('bank', 'mbl', 'Machhapuchchhre Bank', 'machhapuchchhre'),
  named('bank', 'citizens', 'Citizens Bank International', 'citizens bank'),
  named('bank', 'nbl', 'Nepal Bank', 'nepal bank'),
  named('bank', 'rbb', 'Rastriya Banijya Bank', 'rastriya banijya'),
  named('bank', 'adbl', 'Agricultural Development Bank', 'agricultural development bank'),
  // Payment rails. No money is kept there.
  named('payment_network', 'fonepay', 'Fonepay', 'fonepay'),
  named('payment_network', 'nchl-connectips', 'connectIPS (NCHL)', 'connectips', 'connect ips'),
  named('payment_network', 'nchl-nepalpay', 'NEPALPAY (NCHL)', 'nepalpay'),
  named('payment_network', 'sct', 'SCT Network', 'sct'),
  named('cash', 'cash', 'Cash'),
];

export const ALL_PROFILES: readonly InstitutionProfile[] = [
  ...SUPPORTED,
  ...NOT_READ_YET.filter((p) => !SUPPORTED.some((s) => s.id === p.id)),
];

/** The institution whose listed sender ID this is (case-insensitive), or null. Never a wallet. */
export function institutionForSenderId(sender: string): string | null {
  const s = sender.trim().toUpperCase();
  return ALL_PROFILES.find((p) => p.kind !== 'wallet' && p.senderIds.includes(s))?.id ?? null;
}
