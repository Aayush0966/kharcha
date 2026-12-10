import { CATEGORY } from '../domain/categories';
import type {
  Account,
  Confidence,
  Flow,
  Id,
  SmsObservation,
  Transaction,
  TransactionKind,
} from '../domain/models';
import { DAY, HOUR, MINUTE } from '../domain/time';
import { parseSanitizedEvent, type SanitizedSmsEvent } from '../parser/contract';
import { repos, type Repos } from '../storage/repositories';
import { categoryForKind } from './categorizer';
import type { EngineContext } from './context';
import {
  flagUnmatchedTransfer,
  linkOffset,
  resolveMerchant,
  tryCashTransfer,
  tryInferOwnedTransfer,
  tryMatchTransfer,
  type Ops,
} from './links';
import { hintsMatch, institutionsMentioned } from './text';

export type IngestResult =
  | { status: 'rejected'; reason: string }
  /** The exact message is already stored (re-import, or redelivery after a crash). Nothing written. */
  | { status: 'replay' }
  | { status: 'duplicate'; observationId: Id; duplicateOf: Id }
  | { status: 'unresolved_account'; observationId: Id }
  | {
      status: 'linked';
      observationId: Id;
      transactionId: Id;
      flow: Flow;
      mergedWith: 'manual' | 'inferred' | null;
    };

const DUPLICATE_WINDOW = 15 * MINUTE;
const MANUAL_MATCH_WINDOW = 36 * HOUR;
const INFERRED_MATCH_WINDOW = 3 * HOUR;

/** Routing hints from the native queue envelope. Neither is proof of ownership. */
export interface IngestHints {
  /** Android subscription id of the receiving SIM. */
  subscriptionId?: number | null;
  /** Provider whose VERIFIED sender alias sent the message. */
  providerId?: string | null;
}

/**
 * Ingests one sanitized SMS event: validates it, de-duplicates it, resolves the
 * owned account, then creates or merges a transaction and runs transfer,
 * refund and merchant classification. Runs in one database transaction.
 */
export async function ingestEvent(ctx: EngineContext, payload: unknown, hints: IngestHints = {}): Promise<IngestResult> {
  let event: SanitizedSmsEvent;
  try {
    event = parseSanitizedEvent(payload);
  } catch (e) {
    return { status: 'rejected', reason: e instanceof Error ? e.message : 'invalid' };
  }
  return ingestValidatedEvent(ctx, event, hints);
}

/** For callers that already validated the event (the SMS queue drain). */
export function ingestValidatedEvent(ctx: EngineContext, event: SanitizedSmsEvent, hints: IngestHints = {}): Promise<IngestResult> {
  return ctx.db.transaction(async (tx) => {
    const o: Ops = { r: repos(tx), newId: ctx.newId, now: ctx.now };
    return ingestValidated(o, event, hints);
  });
}

async function ingestValidated(o: Ops, e: SanitizedSmsEvent, hints: IngestHints): Promise<IngestResult> {
  const { r } = o;
  // 0. Exact replay: the same message (keyed fingerprint + sender timestamp)
  // was stored before. Re-imports and queue redelivery end here silently.
  if (await r.observations.isReplay(e.contentFingerprint, e.receivedAt)) return { status: 'replay' };

  // A sender the user confirmed wins; otherwise a VERIFIED provider alias.
  const institutionId =
    (await r.institutions.institutionForSender(e.sender)) ??
    (hints.providerId && (await r.institutions.get(hints.providerId)) ? hints.providerId : null);
  const simSubscriptionId = hints.subscriptionId ?? null;

  const obs: SmsObservation = {
    id: o.newId(),
    contentFingerprint: e.contentFingerprint,
    sender: e.sender.toUpperCase(),
    receivedAt: e.receivedAt,
    institutionId,
    accountId: null,
    kind: e.kind,
    direction: e.direction,
    amountMinor: e.amountMinor,
    currency: 'NPR',
    feeMinor: e.feeMinor,
    balanceMinor: e.balanceMinor,
    accountHint: e.accountHint,
    referenceFingerprint: e.referenceFingerprint,
    referenceTail: e.referenceTail,
    counterparty: e.counterparty,
    channel: e.channel,
    templateId: e.templateId,
    templateVersion: e.templateVersion,
    parserVersion: e.parserVersion,
    parseConfidence: e.confidence,
    simSubscriptionId,
    status: 'linked',
    transactionId: null,
    createdAt: o.now(),
  };

  // 1. De-duplication -------------------------------------------------------
  const dup = await findDuplicate(r, obs);
  if (dup) {
    await r.observations.insert({ ...obs, status: 'duplicate', transactionId: dup.transactionId });
    await r.reconciliation.create(o.newId(), 'duplicate', dup.reason, o.now(), [
      { observationId: dup.original.id, role: 'canonical' },
      { observationId: obs.id, role: 'duplicate' },
    ]);
    if (dup.needsReview) {
      await r.reviews.open({
        id: o.newId(),
        kind: 'possible_duplicate',
        transactionId: dup.transactionId,
        observationId: obs.id,
        relatedTransactionId: null,
        message: 'Two identical messages arrived close together and were counted once. Undo if they were separate payments.',
        createdAt: o.now(),
      });
    }
    return { status: 'duplicate', observationId: obs.id, duplicateOf: dup.original.id };
  }

  // 2. Owned-account resolution --------------------------------------------
  const account = await resolveAccount(r, institutionId, e.accountHint, simSubscriptionId);
  if (!account) {
    await r.observations.insert({ ...obs, status: 'unresolved_account' });
    await r.reviews.open({
      id: o.newId(),
      kind: 'unknown_account',
      transactionId: null,
      observationId: obs.id,
      relatedTransactionId: null,
      message: `A message from ${obs.sender} could not be matched to one of your accounts.`,
      createdAt: o.now(),
    });
    return { status: 'unresolved_account', observationId: obs.id };
  }

  await r.observations.insert({ ...obs, accountId: account.id, status: 'unresolved_account' });
  return processObservation(o, { ...obs, accountId: account.id }, account);
}

/**
 * Steps after the account is known. Also used when the user assigns an account
 * to an observation that could not be resolved automatically.
 */
export async function processObservation(o: Ops, obs: SmsObservation, account: Account): Promise<IngestResult> {
  const { r } = o;
  const at = o.now();

  // 3. Merge with a leg the engine inferred earlier --------------------------
  const inferred = (
    await r.transactions.find({
      accountId: account.id,
      direction: obs.direction,
      amountMinor: obs.amountMinor,
      sources: ['inferred'],
      from: obs.receivedAt - INFERRED_MATCH_WINDOW,
      to: obs.receivedAt + INFERRED_MATCH_WINDOW,
    })
  )[0];
  if (inferred) {
    await r.transactions.update(inferred.id, { source: 'sms', confidence: 'confirmed', occurredAt: obs.receivedAt }, at);
    if (inferred.transferId) {
      await r.transfers.setStatus(inferred.transferId, 'matched');
      const t = await r.transfers.get(inferred.transferId);
      const otherLeg = t && (t.debitTransactionId === inferred.id ? t.creditTransactionId : t.debitTransactionId);
      if (otherLeg) {
        const other = await r.transactions.get(otherLeg);
        if (other && other.confidence !== 'user_verified') {
          await r.transactions.update(other.id, { confidence: 'confirmed' }, at);
        }
        await r.reviews.closeForTransaction(otherLeg, ['inferred_transfer'], at);
      }
    }
    await r.observations.link(obs.id, account.id, inferred.id);
    return { status: 'linked', observationId: obs.id, transactionId: inferred.id, flow: inferred.flow, mergedWith: 'inferred' };
  }

  // 4. Merge with a manual entry for the same money --------------------------
  const manualCandidates = [];
  for (const m of await r.transactions.find({
    accountId: account.id,
    direction: obs.direction,
    amountMinor: obs.amountMinor,
    sources: ['manual'],
    from: obs.receivedAt - MANUAL_MATCH_WINDOW,
    to: obs.receivedAt + MANUAL_MATCH_WINDOW,
  })) {
    if (!(await r.transactions.hasObservation(m.id))) manualCandidates.push(m);
  }
  if (manualCandidates.length === 1) {
    const manual = manualCandidates[0]!;
    await r.observations.link(obs.id, account.id, manual.id);
    await r.reconciliation.create(o.newId(), 'manual_sms_merge', 'amount+account+window', at, [
      { transactionId: manual.id, role: 'canonical' },
      { observationId: obs.id, role: 'duplicate' },
    ]);
    return { status: 'linked', observationId: obs.id, transactionId: manual.id, flow: manual.flow, mergedWith: 'manual' };
  }

  // 5. New transaction ------------------------------------------------------
  const kind = mapKind(obs);
  const flow = initialFlow(obs);
  const institutions = await r.institutions.list();
  // Payment rails (Fonepay, connectIPS) are not institutions the money went to:
  // "paid X via Fonepay" still names a merchant.
  const namesInstitution = institutionsMentioned(obs.counterparty, institutions).some((i) => i.kind !== 'payment_network');

  let merchantId: Id | null = null;
  let categoryId: Id | null = categoryForKind(kind, obs.channel);
  if (flow === 'expense' && categoryId === null && obs.counterparty && !namesInstitution) {
    const m = await resolveMerchant(o, obs.counterparty);
    merchantId = m.merchantId;
    categoryId = m.categoryId;
  }
  if (flow === 'refund' || flow === 'reversal') categoryId = null;

  let confidence: Confidence = obs.parseConfidence >= 80 ? 'confirmed' : 'probable';
  if (obs.parseConfidence < 50) confidence = 'needs_review';

  const tx: Transaction = {
    id: o.newId(),
    accountId: account.id,
    direction: obs.direction,
    amountMinor: obs.amountMinor,
    currency: 'NPR',
    occurredAt: obs.receivedAt,
    flow,
    kind,
    categoryId: categoryId ?? (flow === 'expense' ? CATEGORY.otherExpense : flow === 'income' ? CATEGORY.otherIncome : null),
    merchantId,
    counterparty: obs.counterparty,
    note: null,
    source: 'sms',
    confidence,
    linkedTransactionId: null,
    transferId: null,
    deleted: false,
    createdAt: at,
    updatedAt: at,
  };
  await r.transactions.insert(tx);
  await r.observations.link(obs.id, account.id, tx.id);

  if (manualCandidates.length > 1) {
    await r.reviews.open({
      id: o.newId(),
      kind: 'possible_duplicate',
      transactionId: tx.id,
      observationId: obs.id,
      relatedTransactionId: manualCandidates[0]!.id,
      message: 'This message matches more than one entry you added by hand. It was recorded separately; merge if needed.',
      createdAt: at,
    });
  }
  if (confidence === 'needs_review') {
    await r.reviews.open({
      id: o.newId(),
      kind: 'low_confidence',
      transactionId: tx.id,
      observationId: obs.id,
      relatedTransactionId: null,
      message: 'The message was hard to read. Check the amount and type.',
      createdAt: at,
    });
  }

  // 6. Relationships --------------------------------------------------------
  if (flow === 'refund' || flow === 'reversal') {
    await linkOffset(o, tx);
  } else if (!(await tryMatchTransfer(o, tx))) {
    if (!(await tryInferOwnedTransfer(o, tx))) {
      if (!(await tryCashTransfer(o, tx))) await flagUnmatchedTransfer(o, tx);
    }
  }

  const final = await r.transactions.get(tx.id);
  return { status: 'linked', observationId: obs.id, transactionId: tx.id, flow: final?.flow ?? flow, mergedWith: null };
}

function mapKind(obs: SmsObservation): TransactionKind {
  switch (obs.kind) {
    case 'payment':
      return obs.channel === 'pos' || obs.channel === 'qr' ? 'purchase' : 'merchant_payment';
    case 'debit':
      if (obs.channel === 'atm') return 'atm_withdrawal';
      return obs.counterparty ? 'purchase' : 'other';
    case 'transfer_out':
    case 'transfer_in':
      return 'bank_transfer';
    case 'wallet_load':
      return 'wallet_load';
    case 'fee':
      return 'fee';
    case 'refund':
      return 'refund';
    case 'reversal':
      return 'reversal';
    case 'credit':
      return 'income';
  }
}

function initialFlow(obs: SmsObservation): Flow {
  if (obs.kind === 'refund') return 'refund';
  if (obs.kind === 'reversal') return 'reversal';
  return obs.direction === 'debit' ? 'expense' : 'income';
}

async function resolveAccount(
  r: Repos,
  institutionId: Id | null,
  hint: string | null,
  subscriptionId: number | null,
): Promise<Account | null> {
  if (!institutionId) return null;
  const accounts = await r.accounts.listByInstitution(institutionId);
  if (hint) {
    const byHint = accounts.filter((a) => hintsMatch(a.numberHint, hint));
    if (byHint.length === 1) return byHint[0]!;
    if (byHint.length > 1) return pickBySim(r, byHint, subscriptionId);
    // No digits match: accept only a single account whose digits the user never entered.
    const only = accounts.length === 1 ? accounts[0]! : null;
    return only && only.numberHint === null ? only : null;
  }
  return accounts.length === 1 ? accounts[0]! : pickBySim(r, accounts, subscriptionId);
}

/**
 * Tie-break between several of the user's OWN accounts at one institution:
 * the SIM the message arrived on, if the user linked exactly one of those
 * accounts to that phone. Never makes an account owned and never picks an
 * account at another institution.
 */
async function pickBySim(r: Repos, candidates: readonly Account[], subscriptionId: number | null): Promise<Account | null> {
  if (subscriptionId === null || candidates.length < 2) return null;
  const phone = await r.phones.bySubscription(subscriptionId);
  if (!phone) return null;
  const linked = new Set((await r.phones.links()).filter((l) => l.phoneId === phone.id && l.relation === 'receives_alerts').map((l) => l.accountId));
  const hits = candidates.filter((a) => linked.has(a.id));
  return hits.length === 1 ? hits[0]! : null;
}

async function findDuplicate(
  r: Repos,
  obs: SmsObservation,
): Promise<{ original: SmsObservation; transactionId: Id | null; reason: string; needsReview: boolean } | null> {
  for (const prev of await r.observations.byFingerprint(obs.contentFingerprint)) {
    if (Math.abs(prev.receivedAt - obs.receivedAt) <= DUPLICATE_WINDOW) {
      // Messages carrying a balance or reference are unique per transaction;
      // without either, two real payments could produce identical text.
      const distinctive = obs.balanceMinor !== null || obs.referenceFingerprint !== null;
      return { original: prev, transactionId: prev.transactionId, reason: 'fingerprint', needsReview: !distinctive };
    }
  }
  if (obs.referenceFingerprint) {
    for (const prev of await r.observations.byReference(obs.referenceFingerprint)) {
      if (
        prev.sender === obs.sender &&
        prev.direction === obs.direction &&
        prev.amountMinor === obs.amountMinor &&
        Math.abs(prev.receivedAt - obs.receivedAt) <= 7 * DAY
      ) {
        return { original: prev, transactionId: prev.transactionId, reason: 'reference', needsReview: false };
      }
    }
  }
  return null;
}
