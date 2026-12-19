import type { Account, Institution, Transaction } from '../domain/models';
import { HOUR, MINUTE } from '../domain/time';
import { institutionsMentioned } from './text';

/**
 * Scores whether a debit on one owned account and a credit on another are the
 * two legs of one transfer. Pure; tested in isolation.
 *
 * Equal amount and close timing are never enough on their own: paying a shop
 * Rs 500 from the bank while a friend sends Rs 500 to your wallet must not be
 * merged. A match also needs transfer evidence: one leg names the other
 * account's institution, or both legs are transfer-type messages.
 */

export const AUTO_LINK_THRESHOLD = 70;
/** Max fee the sending side may be charged inside the same debit (Rs 100). */
export const MAX_INLINE_FEE_MINOR = 10_000;
/** Flat interbank fees (about Rs 10-25) stay plausible even on a small transfer. */
export const FLAT_FEE_ALLOWANCE_MINOR = 2_500;

const INTERBANK = /\b(?:ibft|interbank|connectips|fonepay|nchl|ips)\b/i;

/** Long reference tokens (IBFT numbers etc.) shared by both legs' remarks. */
function referenceTokens(tx: Transaction): Set<string> {
  const text = `${tx.counterparty ?? ''} ${tx.note ?? ''}`.toUpperCase();
  const out = new Set<string>();
  for (const token of text.match(/[A-Z0-9]+(?:[/:_-][A-Z0-9]+)*/g) ?? []) {
    for (const part of token.split(/[/:_-]/)) {
      if (/^\d{6,}$/.test(part)) out.add(part);
    }
    if (token.length >= 8 && /\d/.test(token) && /[A-Z]/.test(token)) out.add(token);
  }
  return out;
}

function remarks(tx: Transaction): string {
  return `${tx.counterparty ?? ''} ${tx.note ?? ''}`;
}

const TRANSFER_KINDS_OUT = new Set<Transaction['kind']>(['wallet_load', 'bank_transfer', 'p2p_transfer']);
const TRANSFER_KINDS_IN = new Set<Transaction['kind']>(['wallet_load', 'bank_transfer', 'p2p_transfer']);

export interface LegContext {
  tx: Transaction;
  account: Account;
}

export interface PairScore {
  score: number;
  feeMinor: number;
  evidence: string[];
}

function windowFor(debit: LegContext, credit: LegContext): number {
  const walletInvolved = debit.account.kind === 'wallet' || credit.account.kind === 'wallet';
  return walletInvolved ? 2 * HOUR : 24 * HOUR;
}

export function scoreTransferPair(
  debit: LegContext,
  credit: LegContext,
  institutions: readonly Institution[],
): PairScore | null {
  const d = debit.tx;
  const c = credit.tx;
  if (d.direction !== 'debit' || c.direction !== 'credit') return null;
  if (d.externalRecipient) return null;
  if (d.accountId === c.accountId) return null;
  if (d.transferId !== null || c.transferId !== null) return null;
  // Statement imports were stored as user_verified; two imported legs may
  // still be linked to each other. A hand-checked entry is never overridden.
  const bothImported = [d, c].every((t) => t.note?.startsWith('Imported from'));
  if ((d.confidence === 'user_verified' || c.confidence === 'user_verified') && !bothImported) return null;
  if (d.deleted || c.deleted) return null;

  const fee = d.amountMinor - c.amountMinor;
  if (fee < 0 || fee > MAX_INLINE_FEE_MINOR || fee > Math.max(Math.floor(c.amountMinor / 50), FLAT_FEE_ALLOWANCE_MINOR)) return null;

  // Credit may be recorded slightly before the debit (message ordering).
  const dt = c.occurredAt - d.occurredAt;
  if (dt < -30 * MINUTE || dt > windowFor(debit, credit)) return null;

  const evidence: string[] = [];
  const debitNamesCredit =
    credit.account.institutionId !== null &&
    institutionsMentioned(remarks(d), institutions).some((i) => i.id === credit.account.institutionId);
  const creditNamesDebit =
    debit.account.institutionId !== null &&
    institutionsMentioned(remarks(c), institutions).some((i) => i.id === debit.account.institutionId);
  const kindsAgree = TRANSFER_KINDS_OUT.has(d.kind) && TRANSFER_KINDS_IN.has(c.kind);
  const creditRefs = referenceTokens(c);
  const sharedReference = [...referenceTokens(d)].some((t) => creditRefs.has(t));
  const interbankBoth = INTERBANK.test(remarks(d)) && INTERBANK.test(remarks(c));

  if (debitNamesCredit) evidence.push('debit_names_credit_institution');
  if (creditNamesDebit) evidence.push('credit_names_debit_institution');
  if (kindsAgree) evidence.push('transfer_kinds');
  if (sharedReference) evidence.push('shared_reference');
  if (interbankBoth) evidence.push('interbank_remarks');
  if (evidence.length === 0) return null;

  let score = 40;
  if (debitNamesCredit) score += 25;
  if (creditNamesDebit) score += 25;
  if (kindsAgree) score += 15;
  if (sharedReference) score += 35;
  if (interbankBoth) score += 10;
  if (fee === 0) score += 15;
  else evidence.push('inline_fee');
  const adt = Math.abs(dt);
  if (adt <= 10 * MINUTE) score += 15;
  else if (adt <= HOUR) score += 5;
  // A merchant-style payment is weaker evidence of a self-transfer.
  if (d.kind === 'merchant_payment' || d.kind === 'purchase') score -= 20;

  return { score, feeMinor: fee, evidence };
}

export interface MatchDecision<T> {
  best: T | null;
  ambiguous: boolean;
  score: number;
}

/** Picks the best candidate above threshold; flags ties within 5 points. */
export function pickBest<T>(scored: readonly { item: T; score: PairScore }[]): MatchDecision<T> {
  const ranked = [...scored].sort((a, b) => b.score.score - a.score.score);
  const top = ranked[0];
  if (!top || top.score.score < AUTO_LINK_THRESHOLD) return { best: null, ambiguous: false, score: top?.score.score ?? 0 };
  const second = ranked[1];
  const ambiguous = second !== undefined && top.score.score - second.score.score < 5;
  return { best: ambiguous ? null : top.item, ambiguous, score: top.score.score };
}
