import type { Account, Institution, SmsObservation } from '../domain/models';
import type { Repos } from '../storage/repositories';
import { institutionsMentioned } from './text';

export function statementWalletRecipient(remark: string | null | undefined) {
  const match = remark?.match(
    /^\s*(?:MOS\s*[:/]\s*(eSewa|Khalti)|(eSewa|Khalti)\s+LOAD)\s*[:/]\s*(9[678]\d{8})(?!\d)/i,
  );
  return match ? { wallet: (match[1] ?? match[2]!).toLowerCase(), phone: match[3]! } : null;
}

/** Statement remarks only prove ownership with an exact, linked wallet login. */
export async function ownedStatementWallet(
  r: Repos, accountId: string, remark: string | null,
  fingerprintPhone?: (number: string) => Promise<string | null>,
  mode: 'exact' | 'suggest' = 'exact',
): Promise<Account | undefined> {
  const recipient = statementWalletRecipient(remark);
  if (!recipient) return;
  const fingerprint = await fingerprintPhone?.(recipient.phone).catch(() => null);
  if (!fingerprint && mode === 'exact') return;
  const [institutions, accounts, phones, links] = await Promise.all([
    r.institutions.list(), r.accounts.listActive(), r.phones.list(), r.phones.links(),
  ]);
  const wallet = institutionsMentioned(recipient.wallet, institutions).find(i => i.kind === 'wallet');
  if (!wallet) return;
  const targets = accounts.filter(a => a.id !== accountId && a.institutionId === wallet.id);
  const linkedTo = (account: Account) => phones.filter(p =>
    links.some(l => l.accountId === account.id && l.relation === 'wallet_login' && l.phoneId === p.id));
  const exact = fingerprint ? targets.filter(a => linkedTo(a).some(p => p.numberFingerprint === fingerprint)) : [];
  if (exact.length === 1) return exact[0];
  if (exact.length || mode === 'exact') return;
  // A linked suffix may prefill the picker, but must never classify spending automatically.
  const hint = recipient.phone.slice(-4);
  const suggested = targets.filter(a => linkedTo(a).some(p =>
    p.numberHint === hint && (!fingerprint || !p.numberFingerprint)));
  return suggested.length === 1 ? suggested[0] : undefined;
}

export type Destination = { own: boolean; target?: Account };

/** Compare the destination, never the SIM that received the bank alert. */
export async function walletDestination(
  r: Repos, obs: SmsObservation, institutions: Institution[],
): Promise<Destination | null> {
  const hint = obs.recipientPhone?.slice(-4) ?? obs.counterpartyHint;
  if (!hint || obs.direction !== 'debit' || !['wallet_load', 'transfer_out', 'payment', 'debit'].includes(obs.kind)) return null;
  const wallet = institutionsMentioned(obs.counterparty, institutions).find(i => i.kind === 'wallet');
  if (!wallet && obs.kind !== 'wallet_load' && obs.channel !== 'wallet' && !obs.recipientPhone) return null;

  const phones = await r.phones.list();
  const targets = (wallet ? await r.accounts.listByInstitution(wallet.id) : []).filter(a => a.id !== obs.accountId);
  const links = (await r.phones.links()).filter(l => l.relation === 'wallet_login' && targets.some(a => a.id === l.accountId));
  const candidates = links.length ? phones.filter(p => links.some(l => l.phoneId === p.id)) : phones;
  const matches = candidates.filter(p => p.numberFingerprint && obs.recipientFingerprint
    ? p.numberFingerprint === obs.recipientFingerprint
    : p.numberHint === hint);
  // A known full-number mismatch wins over a coincidental four-digit suffix.
  const conflicted = candidates.some(p => p.numberHint === hint && p.numberFingerprint &&
    obs.recipientFingerprint && p.numberFingerprint !== obs.recipientFingerprint);
  const linked = targets.filter(a => links.some(l => l.accountId === a.id && matches.some(p => p.id === l.phoneId)));
  const byHint = targets.filter(a => a.numberHint === hint);
  if (links.length) {
    if (linked.length === 1) return { own: true, target: linked[0] };
    return candidates.some(p => p.numberHint?.length === 4) && !matches.length ? { own: false } : null;
  }
  if (byHint.length === 1 && (!conflicted || matches.length)) return { own: true, target: byHint[0] };
  if (matches.length) {
    const target = targets.length === 1 && !targets[0]?.numberHint ? targets[0] : undefined;
    return { own: true, target };
  }
  if (candidates.some(p => p.numberHint?.length === 4) || targets.some(a => a.numberHint?.length === 4)) {
    return { own: false };
  }
  return null;
}
