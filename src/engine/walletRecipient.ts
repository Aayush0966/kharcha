import type { Account, Institution, SmsObservation } from '../domain/models';
import type { Repos } from '../storage/repositories';
import { institutionsMentioned } from './text';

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
