import { CATEGORY } from '../domain/categories';
import type {
  Account,
  CategorySource,
  Confidence,
  Flow,
  Id,
  Institution,
  ObservationSource,
  SmsObservation,
  Transaction,
  TransactionKind,
} from '../domain/models';
import { minor } from '../domain/money';
import { DAY, HOUR, MINUTE } from '../domain/time';
import { institutionForSenderId } from '../institutions/profiles';
import { parseSanitizedEvent, type SanitizedSmsEvent } from '../parser/contract';
import { repos, type Repos } from '../storage/repositories';
import { categoryForKind } from './categorizer';
import type { EngineContext } from './context';
import {
  flagUnmatchedTransfer,
  inferCounterpart,
  linkOffset,
  resolveMerchant,
  shortAmount,
  tryCashTransfer,
  tryInferOwnedTransfer,
  tryMatchTransfer,
  type Ops,
} from './links';
import { FLAT_FEE_ALLOWANCE_MINOR } from './transferMatcher';
import { walletDestination, type Destination } from './walletRecipient';
import { hintsMatch, institutionsMentioned } from './text';

export type IngestResult =
  | { status: 'rejected'; reason: string }
  /** The exact message is already stored (re-import, or redelivery after a crash). No new transaction. */
  | { status: 'replay'; enriched?: boolean }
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
/** Two channels (SMS, app notification) reporting one payment: how far apart they may arrive. */
const CROSS_SOURCE_WINDOW = 30 * MINUTE;
/** Inside this, a unique match with no conflicting fields is merged without asking. */
const CROSS_SOURCE_TIGHT = 10 * MINUTE;
/** With the same transaction reference on both sides, the gap may be this long. */
const CROSS_SOURCE_REFERENCE_WINDOW = 7 * DAY;

/** Metadata from the native queue envelope. None of it is proof of account ownership. */
export interface IngestHints {
  /** Android subscription id of the receiving SIM (SMS only). */
  subscriptionId?: number | null;
  /**
   * SMS: provider whose sender alias sent the message.
   * Notification: provider whose allowlisted app (of one of the user's accounts) posted it.
   */
  providerId?: string | null;
  /** Defaults to 'sms', so existing callers keep their behaviour. */
  source?: ObservationSource;
  /** Notification only: Android package that posted it. */
  packageName?: string | null;
  /** Notification only: keyed hash of one posting, for replay detection. */
  sourceFingerprint?: string | null;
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
  const sourceType: ObservationSource = hints.source ?? 'sms';
  const isNotification = sourceType === 'notification';
  if (isNotification && (!hints.providerId || !hints.packageName || !hints.sourceFingerprint)) {
    return { status: 'rejected', reason: 'notification without source metadata' };
  }
  // 0. Exact replay: the same message (keyed fingerprint + sender timestamp),
  // or the same notification posting, was stored before.
  if (isNotification && (await r.observations.isSourceReplay(hints.sourceFingerprint!))) return { status: 'replay' };
  const replay = await r.observations.replay(e.contentFingerprint, e.receivedAt);
  if (replay) {
    // An explicit rescan can restore fields discarded by older builds.
    if ((!replay.reference && e.reference) || (!replay.recipientPhone && e.recipientPhone) ||
        (!replay.counterpartyHint && e.counterpartyHint)) {
      await r.observations.fillDetails(replay.id, e);
      if (replay.transactionId && replay.status === 'linked') {
        const tx = await r.transactions.get(replay.transactionId);
        if (tx) await applyRecipient(o, tx, { ...replay, ...e });
      }
      return { status: 'replay', enriched: true };
    }
    return { status: 'replay' };
  }

  // Notification: the provider of the approved app; never a sender mapping.
  // SMS: a sender the user confirmed wins; otherwise a provider sender alias, if the user has an account there.
  const knownProvider = hints.providerId && (await r.institutions.get(hints.providerId)) ? hints.providerId : null;
  const institutionId = isNotification ? knownProvider : await institutionForSms(r, e.sender, knownProvider);
  const simSubscriptionId = isNotification ? null : (hints.subscriptionId ?? null);

  const obs: SmsObservation = {
    id: o.newId(),
    sourceType,
    sourcePackage: isNotification ? hints.packageName! : null,
    sourceFingerprint: isNotification ? hints.sourceFingerprint! : null,
    providerId: hints.providerId ?? null,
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
    reference: e.reference ?? null,
    recipientPhone: e.recipientPhone ?? null,
    recipientFingerprint: e.recipientFingerprint ?? null,
    counterparty: e.counterparty,
    counterpartyHint: e.recipientPhone?.slice(-4) ?? e.counterpartyHint ?? null,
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
    const inst = institutionId ? await r.institutions.get(institutionId) : null;
    await r.reviews.open({
      id: o.newId(),
      kind: 'unknown_account',
      transactionId: null,
      observationId: obs.id,
      relatedTransactionId: null,
      message: isNotification
        ? `A ${inst?.name ?? 'bank or wallet'} app notification could not be matched to one of your accounts.`
        : `A message from ${obs.sender} could not be matched to one of your accounts.`,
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

  // 2b. The same payment, already recorded from another channel ---------------
  // (bank SMS + bank app notification, in either order). Adds evidence, not money.
  const cross = await matchAcrossSources(o, obs, account);
  if (cross) return cross;

  const institutions = await r.institutions.list();
  const destination = await walletDestination(r, obs, institutions);

  // 3. Merge with a leg the engine inferred earlier --------------------------
  const inferred = await inferredLeg(r, obs, account, institutions);
  if (inferred && destination?.own !== false) {
    await r.transactions.update(inferred.id, { source: 'sms', confidence: 'confirmed', occurredAt: obs.receivedAt }, at);
    if (inferred.transferId) {
      const fee = obs.amountMinor - inferred.amountMinor;
      if (fee > 0) {
        await r.transactions.update(inferred.id, { amountMinor: obs.amountMinor }, at);
        await r.transfers.setAmounts(inferred.transferId, inferred.amountMinor, minor(fee));
      }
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
  if (manualCandidates.length === 1 &&
      (!destination || destination.own === (manualCandidates[0]?.flow === 'internal_transfer'))) {
    const manual = manualCandidates[0]!;
    await r.observations.link(obs.id, account.id, manual.id);
    await r.reconciliation.create(o.newId(), 'manual_sms_merge', 'amount+account+window', at, [
      { transactionId: manual.id, role: 'canonical' },
      { observationId: obs.id, role: 'duplicate' },
    ]);
    return { status: 'linked', observationId: obs.id, transactionId: manual.id, flow: manual.flow, mergedWith: 'manual' };
  }

  // 5. New transaction ------------------------------------------------------
  let kind = mapKind(obs);
  let flow = initialFlow(obs);
  if (destination?.own) {
    flow = 'internal_transfer';
    kind = 'wallet_load';
  }
  // No saved number to compare with. A wallet brand alone cannot identify
  // the recipient. Leave the debit as spending pending another alert or review.
  if (!destination && flow === 'expense' && kind === 'wallet_load' && (obs.recipientPhone || obs.counterpartyHint)) {
    kind = 'p2p_transfer';
  }
  // Payment rails (Fonepay, connectIPS) are not institutions the money went to:
  // "paid X via Fonepay" still names a merchant.
  const namesInstitution = institutionsMentioned(obs.counterparty, institutions).some((i) => i.kind !== 'payment_network');

  let merchantId: Id | null = null;
  let categoryId: Id | null = categoryForKind(kind, obs.channel);
  let categorySource: CategorySource | null = categoryId ? 'kind' : null;
  if (flow === 'expense' && categoryId === null && obs.counterparty && !namesInstitution) {
    const m = await resolveMerchant(o, obs.counterparty);
    merchantId = m.merchantId;
    categoryId = m.categoryId;
    categorySource = m.categorySource;
  }
  if (flow === 'refund' || flow === 'reversal') {
    categoryId = null;
    categorySource = null;
  }
  if (flow === 'internal_transfer') {
    categoryId = CATEGORY.transfer;
    categorySource = 'kind';
  }

  let confidence: Confidence = obs.parseConfidence >= 80 ? 'confirmed' : 'probable';
  if (obs.parseConfidence < 50) confidence = 'needs_review';
  // No notification format is verified unless a provider ships a template for
  // it; generic keyword reads of notifications stay provisional until another
  // source or the user confirms them.
  if (confidence === 'confirmed' && obs.sourceType === 'notification' && isGenericTemplate(obs.templateId)) {
    confidence = 'probable';
  }

  const tx: Transaction = {
    id: o.newId(),
    accountId: account.id,
    direction: obs.direction,
    amountMinor: obs.amountMinor,
    currency: 'NPR',
    occurredAt: obs.receivedAt,
    flow,
    kind,
    externalRecipient: destination?.own === false,
    categoryId: categoryId ?? (flow === 'income' ? CATEGORY.otherIncome : null),
    categorySource: categoryId ? categorySource : flow === 'expense' || flow === 'income' ? 'fallback' : null,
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
  } else if (destination) {
    if (destination.own) await linkWallet(o, tx, destination);
  } else if (!(await tryMatchTransfer(o, tx))) {
    if (!(await tryInferOwnedTransfer(o, tx))) {
      if (!(await tryCashTransfer(o, tx))) await flagUnmatchedTransfer(o, tx);
    }
  }

  const final = await r.transactions.get(tx.id);
  return { status: 'linked', observationId: obs.id, transactionId: tx.id, flow: final?.flow ?? flow, mergedWith: null };
}

/**
 * The leg the engine added earlier for the payment this message reports. The
 * sending bank may include a small flat fee the other side never saw; that
 * counts only if the message names where the money went.
 */
async function inferredLeg(r: Repos, obs: SmsObservation, account: Account, institutions: Institution[]): Promise<Transaction | undefined> {
  const legs = await r.transactions.find({
    accountId: account.id,
    direction: obs.direction,
    sources: ['inferred'],
    from: obs.receivedAt - INFERRED_MATCH_WINDOW,
    to: obs.receivedAt + INFERRED_MATCH_WINDOW,
  });
  const exact = legs.find((l) => l.amountMinor === obs.amountMinor);
  if (exact || obs.direction !== 'debit') return exact;
  const named = institutionsMentioned(obs.counterparty, institutions);
  const withFee: Transaction[] = [];
  for (const leg of legs) {
    const fee = obs.amountMinor - leg.amountMinor;
    if (fee <= 0 || fee > FLAT_FEE_ALLOWANCE_MINOR || !leg.transferId) continue;
    const transfer = await r.transfers.get(leg.transferId);
    const to = transfer && (await r.accounts.get(transfer.toAccountId));
    if (to && named.some((i) => i.id === to.institutionId)) withFee.push(leg);
  }
  return withFee.length === 1 ? withFee[0] : undefined;
}

async function linkWallet(o: Ops, debit: Transaction, destination: Destination) {
  if (!destination.target) return;
  if (!(await tryMatchTransfer(o, debit, destination.target.id))) {
    await inferCounterpart(o, debit, destination.target, 'wallet_recipient');
  }
}

// A second alert or rescan may supply the first reliable destination.
// Preserve manual corrections, confirmed pairs and real credits.
async function applyRecipient(o: Ops, tx: Transaction, obs: SmsObservation) {
  if (tx.deleted || tx.source !== 'sms' || tx.confidence === 'user_verified' || tx.categorySource === 'user' ||
      (tx.flow !== 'expense' && tx.flow !== 'internal_transfer') || (!obs.recipientPhone && !obs.counterpartyHint)) return;
  const { r } = o;
  const destination = await walletDestination(r, obs, await r.institutions.list());
  if (!destination) return;
  const at = o.now();
  if (tx.transferId) {
    const pair = await r.transfers.get(tx.transferId);
    if (destination.own || pair?.status !== 'inferred_counterpart' || pair.debitTransactionId !== tx.id) return;
    const credit = await r.transactions.get(pair.creditTransactionId);
    if (credit?.source !== 'inferred') return;
    await r.transactions.update(credit.id, { deleted: true, transferId: null }, at);
    await r.transactions.update(tx.id, { transferId: null }, at);
    await r.reconciliation.setStatusForTransaction(tx.id, 'transfer', 'user_rejected');
    await r.transfers.delete(pair.id);
  }
  await r.reviews.closeForTransaction(tx.id, ['possible_wallet_topup', 'unmatched_transfer', 'inferred_transfer'], at);
  if (destination.own) {
    const patch = { flow: 'internal_transfer', categoryId: CATEGORY.transfer, categorySource: 'kind',
      kind: 'wallet_load', externalRecipient: false, merchantId: null, counterparty: obs.counterparty ?? tx.counterparty } as const;
    await r.transactions.update(tx.id, patch, at);
    await linkWallet(o, { ...tx, ...patch }, destination);
  } else {
    await r.transactions.update(tx.id, {
      externalRecipient: true,
      ...(tx.flow === 'internal_transfer' ? { flow: 'expense', categoryId: null, categorySource: 'fallback' } : {}),
    }, at);
  }
}

function isGenericTemplate(templateId: string): boolean {
  return templateId.startsWith('generic.');
}

type Evidence = 'strong' | 'weak' | 'conflict';

/**
 * Compares a new observation with the observations already behind a
 * transaction. Any field both carry must agree; an equal transaction
 * reference or an equal post-transaction balance makes the match strong.
 */
function compareEvidence(obs: SmsObservation, tx: Transaction, existing: readonly SmsObservation[]): Evidence {
  const isOffset = (k: SmsObservation['kind']) => k === 'refund' || k === 'reversal';
  if (isOffset(obs.kind) !== (tx.flow === 'refund' || tx.flow === 'reversal')) return 'conflict';
  let strong = false;
  for (const p of existing) {
    if (p.recipientPhone && obs.recipientPhone && p.recipientPhone !== obs.recipientPhone) return 'conflict';
    if (p.counterpartyHint && obs.counterpartyHint && p.counterpartyHint !== obs.counterpartyHint) return 'conflict';
    if (isOffset(p.kind) !== isOffset(obs.kind)) return 'conflict';
    if (obs.referenceFingerprint && p.referenceFingerprint) {
      if (obs.referenceFingerprint !== p.referenceFingerprint) return 'conflict';
      strong = true;
    }
    if (obs.accountHint && p.accountHint && !hintsMatch(obs.accountHint, p.accountHint)) return 'conflict';
    if (obs.balanceMinor !== null && p.balanceMinor !== null) {
      if (obs.balanceMinor !== p.balanceMinor) return 'conflict';
      strong = true;
    }
  }
  return strong ? 'strong' : 'weak';
}

/**
 * Financial reconciliation across capture channels: decides whether this
 * observation describes a payment another channel (SMS vs. an app's
 * notification, or two different apps) already recorded on the same account.
 *
 * Required: same owned account, direction and amount; a different channel
 * than every observation already on that transaction; no conflicting
 * reference, account digits, balance or refund/reversal status; and not a
 * pairing the user already split. Within 30 minutes (7 days when both sides
 * carry the same reference). Amount and time alone never decide it: a
 * channel can attach at most once per transaction, so two real payments of
 * the same amount each keep their own transaction.
 *
 * A match without a shared reference or balance is merged but sent to Review
 * when it is not unique, not within 10 minutes, or the same channel reported
 * the same amount more than once in the window.
 */
async function matchAcrossSources(o: Ops, obs: SmsObservation, account: Account): Promise<IngestResult | null> {
  const { r } = o;
  const channel = { channelType: obs.sourceType, channelPackage: obs.sourcePackage };
  const wide = obs.referenceFingerprint ? CROSS_SOURCE_REFERENCE_WINDOW : CROSS_SOURCE_WINDOW;
  const candidates = await r.observations.crossSourceCandidates({
    accountId: account.id,
    direction: obs.direction,
    amountMinor: obs.amountMinor,
    from: obs.receivedAt - wide,
    to: obs.receivedAt + wide,
    ...channel,
    observationId: obs.id,
  });
  const scored: { tx: Transaction; canonical: SmsObservation; evidence: Evidence; dt: number }[] = [];
  for (const tx of candidates) {
    const existing = (await r.observations.forTransaction(tx.id)).filter((p) => p.id !== obs.id);
    const canonical = existing.find((p) => p.status === 'linked');
    if (!canonical) continue;
    const evidence = compareEvidence(obs, tx, existing);
    const dt = Math.abs(tx.occurredAt - obs.receivedAt);
    if (evidence === 'conflict' || (evidence === 'weak' && dt > CROSS_SOURCE_WINDOW)) continue;
    scored.push({ tx, canonical, evidence, dt });
  }
  if (scored.length === 0) return null;
  scored.sort((a, b) => Number(a.evidence !== 'strong') - Number(b.evidence !== 'strong') || a.dt - b.dt);
  const best = scored[0]!;

  let needsReview = false;
  if (best.evidence !== 'strong') {
    const repeats = await r.observations.countSameChannelAmount({
      accountId: account.id,
      direction: obs.direction,
      amountMinor: obs.amountMinor,
      from: obs.receivedAt - CROSS_SOURCE_WINDOW,
      to: obs.receivedAt + CROSS_SOURCE_WINDOW,
      ...channel,
      excludeId: obs.id,
    });
    needsReview = best.dt > CROSS_SOURCE_TIGHT || scored.length > 1 || repeats > 0;
  }

  const at = o.now();
  await r.observations.attachDuplicate(obs.id, account.id, best.tx.id);
  await r.reconciliation.create(o.newId(), 'duplicate', `cross_source:${best.evidence}`, at, [
    { transactionId: best.tx.id, role: 'canonical' },
    { observationId: best.canonical.id, role: 'canonical' },
    { observationId: obs.id, role: 'duplicate' },
  ]);
  if (needsReview) {
    await r.reviews.open({
      id: o.newId(),
      kind: 'possible_duplicate',
      transactionId: best.tx.id,
      observationId: obs.id,
      relatedTransactionId: null,
      message: `An ${obs.sourceType === 'notification' ? 'app notification' : 'SMS'} and an earlier alert both show ${shortAmount(obs.amountMinor)}. Counted once; choose Two payments if they were separate.`,
      createdAt: at,
    });
  } else {
    await enrichFromSecondSource(o, best.tx, obs);
    if (!best.canonical.recipientPhone && (obs.recipientPhone || !best.canonical.counterpartyHint)) {
      await applyRecipient(o, best.tx, obs);
    }
  }
  return { status: 'duplicate', observationId: obs.id, duplicateOf: best.canonical.id };
}

/**
 * A second, independent channel agreeing on a payment: confirms a probable
 * transaction and fills a missing payee. Never touches what the user set,
 * and never changes the amount, account, flow or a transfer.
 */
async function enrichFromSecondSource(o: Ops, tx: Transaction, obs: SmsObservation): Promise<void> {
  if (tx.confidence === 'user_verified' || tx.transferId !== null) return;
  const patch: Parameters<Ops['r']['transactions']['update']>[1] = {};
  if (tx.confidence === 'probable') patch.confidence = 'confirmed';
  if (!tx.counterparty && obs.counterparty && tx.flow === 'expense') {
    patch.counterparty = obs.counterparty;
    const institutions = await o.r.institutions.list();
    const namesInstitution = institutionsMentioned(obs.counterparty, institutions).some((i) => i.kind !== 'payment_network');
    if (!tx.merchantId && tx.categoryId === null && !namesInstitution) {
      const m = await resolveMerchant(o, obs.counterparty);
      patch.merchantId = m.merchantId;
      if (m.categoryId) {
        patch.categoryId = m.categoryId;
        patch.categorySource = m.categorySource;
      }
    }
  }
  if (Object.keys(patch).length) await o.r.transactions.update(tx.id, patch, o.now());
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

/**
 * The institution an SMS sender belongs to: a mapping the user confirmed, or
 * else the institution whose provider sender alias it is (profiles.ts, or the
 * native registry's hint), but only while the user has an active account
 * there. Never learned from message text.
 */
async function institutionForSms(r: Repos, sender: string, providerHint: Id | null): Promise<Id | null> {
  const confirmed = await r.institutions.institutionForSender(sender);
  if (confirmed) return confirmed;
  for (const id of new Set([institutionForSenderId(sender), providerHint])) {
    if (id && (await r.accounts.listByInstitution(id)).length > 0) return id;
  }
  return null;
}

/**
 * Re-runs account resolution, with exactly the ingest rules, over messages
 * waiting in Review because no account matched. Ones that now resolve to a
 * single owned account are processed as if they had just arrived (so the
 * usual duplicate, cross-source and transfer matching applies) and their
 * review item is closed; ambiguous ones stay. Oldest first. Returns how many
 * were resolved. Run after an account is added or a sender is confirmed.
 */
export async function reresolveUnknownAccounts(o: Ops, ids?: readonly Id[]): Promise<number> {
  const { r } = o;
  const waiting = new Map<Id, { reviewIds: Id[]; obs: SmsObservation }>();
  for (const { reviewId, observation } of await r.reviews.waitingAccountAlerts(ids)) {
    const existing = waiting.get(observation.id);
    if (existing) existing.reviewIds.push(reviewId);
    else waiting.set(observation.id, { reviewIds: [reviewId], obs: observation });
  }

  // Sources, owned accounts and SIM links cannot change during this transaction.
  const institutionsBySource = new Map<string, Id | null>();
  const accountsByHint = new Map<string, Account | null>();
  let resolved = 0;
  for (const { reviewIds, obs } of waiting.values()) {
    let institutionId = obs.institutionId;
    if (obs.sourceType === 'sms') {
      const source = JSON.stringify([obs.sender, obs.providerId]);
      if (!institutionsBySource.has(source)) {
        institutionsBySource.set(source, await institutionForSms(r, obs.sender, obs.providerId));
      }
      institutionId = institutionsBySource.get(source) ?? null;
    }
    if (!institutionId) continue;
    const hint = JSON.stringify([institutionId, obs.accountHint, obs.simSubscriptionId]);
    if (!accountsByHint.has(hint)) {
      accountsByHint.set(hint, await resolveAccount(r, institutionId, obs.accountHint, obs.simSubscriptionId));
    }
    const account = accountsByHint.get(hint);
    if (!account) continue;
    if (institutionId !== obs.institutionId) await r.observations.setInstitution(obs.id, institutionId);
    await processObservation(o, { ...obs, institutionId, accountId: account.id }, account);
    for (const id of reviewIds) await r.reviews.close(id, 'resolved', o.now());
    resolved++;
  }
  return resolved;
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
