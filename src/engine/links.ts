import { CATEGORY } from '../domain/categories';
import type { Account, CategorySource, Confidence, Id, Institution, ReviewKind, Transaction, TransferStatus } from '../domain/models';
import { formatMinor, minor } from '../domain/money';
import { DAY, HOUR } from '../domain/time';
import type { Repos } from '../storage/repositories';
import { categorizeByKeywords } from './categorizer';
import { institutionsMentioned, isInstitutionItself, normalizeLabel } from './text';
import { pickBest, scoreTransferPair, type LegContext } from './transferMatcher';

export interface Ops {
  r: Repos;
  newId: () => string;
  now: () => number;
}

export function shortAmount(m: number): string {
  return formatMinor(minor(m));
}

/** Turns two existing legs into a transfer between owned accounts. */
export async function linkTransfer(
  o: Ops,
  debit: Transaction,
  credit: Transaction,
  status: TransferStatus,
  confidence: Confidence,
  reason: string,
): Promise<Id> {
  const transferId = o.newId();
  const at = o.now();
  await o.r.transfers.insert({
    id: transferId,
    fromAccountId: debit.accountId,
    toAccountId: credit.accountId,
    debitTransactionId: debit.id,
    creditTransactionId: credit.id,
    amountMinor: credit.amountMinor,
    feeMinor: minor(debit.amountMinor - credit.amountMinor),
    status,
    createdAt: at,
  });
  for (const leg of [debit, credit]) {
    const keepConfidence = leg.confidence === 'user_verified';
    await o.r.transactions.update(
      leg.id,
      {
        flow: 'internal_transfer',
        categoryId: CATEGORY.transfer,
        merchantId: null,
        transferId,
        confidence: keepConfidence ? 'user_verified' : confidence,
        kind: leg.kind === 'atm_withdrawal' ? 'atm_withdrawal' : leg.kind === 'wallet_load' ? 'wallet_load' : 'bank_transfer',
      },
      at,
    );
  }
  await o.r.reconciliation.create(o.newId(), 'transfer', reason, at, [
    { transactionId: debit.id, role: 'debit_leg' },
    { transactionId: credit.id, role: 'credit_leg' },
  ]);
  // A late counterpart answers the earlier "was this your own account?" question.
  for (const leg of [debit, credit]) {
    await o.r.reviews.closeForTransaction(leg.id, ['possible_wallet_topup', 'unmatched_transfer'], at);
  }
  return transferId;
}

/**
 * Creates the missing leg of a transfer when only one side was observed (for
 * example a bank message for a wallet load, with no wallet message).
 */
export async function inferCounterpart(
  o: Ops,
  observed: Transaction,
  counterAccount: Account,
  reason: string,
): Promise<Transaction> {
  const at = o.now();
  const inferred: Transaction = {
    id: o.newId(),
    accountId: counterAccount.id,
    direction: observed.direction === 'debit' ? 'credit' : 'debit',
    amountMinor: observed.amountMinor,
    currency: 'NPR',
    occurredAt: observed.occurredAt,
    flow: 'internal_transfer',
    kind: observed.kind,
    categoryId: CATEGORY.transfer,
    merchantId: null,
    counterparty: null,
    note: null,
    source: 'inferred',
    confidence: 'probable',
    linkedTransactionId: null,
    transferId: null,
    deleted: false,
    createdAt: at,
    updatedAt: at,
  };
  await o.r.transactions.insert(inferred);
  const [debit, credit] = observed.direction === 'debit' ? [observed, inferred] : [inferred, observed];
  await linkTransfer(o, debit, credit, 'inferred_counterpart', 'probable', reason);
  return inferred;
}

/**
 * Looks for the other leg among existing transactions; links if one candidate
 * is clearly best. Returns true if linked.
 */
export async function tryMatchTransfer(o: Ops, tx: Transaction, targetId?: Id): Promise<boolean> {
  const accounts = await o.r.accounts.listActive();
  const institutions = await o.r.institutions.list();
  const self = accounts.find((a) => a.id === tx.accountId);
  if (!self) return false;

  const candidates = await o.r.transactions.find({
    direction: tx.direction === 'debit' ? 'credit' : 'debit',
    from: tx.occurredAt - 2 * DAY,
    to: tx.occurredAt + 2 * DAY,
    flows: ['expense', 'income', 'internal_transfer'],
    withoutTransfer: true,
    excludeIds: [tx.id],
  });

  const selfLeg: LegContext = { tx, account: self };
  const scored = [];
  for (const cand of candidates) {
    if (targetId && cand.accountId !== targetId) continue;
    const account = accounts.find((a) => a.id === cand.accountId);
    if (!account) continue;
    const other: LegContext = { tx: cand, account };
    const score =
      tx.direction === 'debit'
        ? scoreTransferPair(selfLeg, other, institutions)
        : scoreTransferPair(other, selfLeg, institutions);
    if (score) scored.push({ item: cand, score });
  }
  const decision = pickBest(scored);
  if (decision.ambiguous) {
    await o.r.reviews.open({
      id: o.newId(),
      kind: 'possible_duplicate',
      transactionId: tx.id,
      observationId: null,
      relatedTransactionId: null,
      message: `${shortAmount(tx.amountMinor)} could be a transfer to or from more than one of your accounts.`,
      createdAt: o.now(),
    });
    return false;
  }
  if (!decision.best) return false;
  const [debit, credit] = tx.direction === 'debit' ? [tx, decision.best] : [decision.best, tx];
  const fresh = [await o.r.transactions.get(debit.id), await o.r.transactions.get(credit.id)];
  if (!fresh[0] || !fresh[1]) return false;
  await linkTransfer(o, fresh[0], fresh[1], 'matched', 'confirmed', `matched:score=${decision.score}`);
  for (const id of [debit.id, credit.id]) {
    await o.r.reviews.closeForTransaction(id, ['possible_wallet_topup', 'unmatched_transfer'], o.now());
  }
  return true;
}

/**
 * Retroactive sweep: links already-recorded expense/income pairs that are
 * really one transfer (for example a Global IME statement debit of Rs 1,010
 * and a Laxmi Sunrise credit of Rs 1,000 imported before matching ran on
 * statement rows). Bounded and idempotent; ambiguous pairs stay unlinked.
 */
export async function cleanupInferredDuplicates(o: Ops): Promise<number> {
  const pool = await o.r.transactions.find({ flows: ['internal_transfer'], limit: 500 });
  const wording = /\b(?:ibft|interbank|connectips|fonepay|nchl|fund transfer|transfer to|transfer from)\b/i;
  let cleaned = 0;
  for (const debit of pool) {
    if (debit.direction !== 'debit' || debit.source === 'inferred' || !debit.transferId) continue;
    for (const credit of pool) {
      if (credit.direction !== 'credit' || credit.source === 'inferred' || !credit.transferId) continue;
      if (credit.accountId === debit.accountId || credit.transferId === debit.transferId) continue;
      const fee = debit.amountMinor - credit.amountMinor;
      if (fee < 0 || fee > 2500) continue;
      if (Math.abs(credit.occurredAt - debit.occurredAt) > 2 * DAY) continue;
      if (fee > 0 && !wording.test(`${debit.counterparty ?? ''} ${debit.note ?? ''} ${credit.counterparty ?? ''} ${credit.note ?? ''}`)) continue;
      const dPartner = pool.find(t => t.transferId === debit.transferId && t.id !== debit.id);
      const cPartner = pool.find(t => t.transferId === credit.transferId && t.id !== credit.id);
      if (!dPartner || !cPartner || dPartner.source !== 'inferred' || cPartner.source !== 'inferred') continue;
      // Inferred legs mirror each explicit leg exactly: they are duplicates.
      if (dPartner.amountMinor !== debit.amountMinor || cPartner.amountMinor !== credit.amountMinor) continue;
      const at = o.now();
      for (const inf of [dPartner, cPartner]) {
        await o.r.transactions.update(inf.id, { deleted: true, transferId: null }, at);
      }
      for (const leg of [debit, credit]) {
        await o.r.transactions.update(leg.id, { transferId: null }, at);
      }
      await o.r.transfers.delete(debit.transferId);
      await o.r.transfers.delete(credit.transferId);
      const freshDebit = await o.r.transactions.get(debit.id);
      const freshCredit = await o.r.transactions.get(credit.id);
      if (freshDebit && freshCredit) {
        await linkTransfer(o, freshDebit, freshCredit, 'matched', 'confirmed', 'cleanup_inferred_duplicate');
        cleaned++;
      }
      break;
    }
  }
  return cleaned;
}

export async function reconcileUnlinkedTransfers(o: Ops, limit = 200): Promise<number> {
  await cleanupInferredDuplicates(o);
  const debits = await o.r.transactions.find({
    direction: 'debit', flows: ['expense', 'internal_transfer'], withoutTransfer: true, limit,
  });
  let linked = 0;
  for (const debit of debits) {
    const fresh = await o.r.transactions.get(debit.id);
    if (!fresh || fresh.transferId !== null || (fresh.flow !== 'expense' && fresh.flow !== 'internal_transfer')) continue;
    if (await tryMatchTransfer(o, fresh)) linked++;
  }
  return linked;
}

/** Marks a transaction as unconfirmed and opens a review, unless the user already checked it. */
async function holdForReview(o: Ops, tx: Transaction, kind: 'possible_wallet_topup' | 'unmatched_transfer', message: string) {
  if (tx.confidence === 'user_verified') return;
  await o.r.transactions.update(tx.id, { confidence: 'needs_review' }, o.now());
  await o.r.reviews.open({
    id: o.newId(),
    kind,
    transactionId: tx.id,
    observationId: null,
    relatedTransactionId: null,
    message,
    createdAt: o.now(),
  });
}

/** Questions about whose account the other side of a payment is. */
export const asksWhoseAccount = (kind: ReviewKind) => kind === 'possible_wallet_topup' || kind === 'unmatched_transfer';

/** The user's one other account at a bank or wallet the message names, if there is exactly one. */
export async function ownAccountNamed(r: Repos, tx: Transaction): Promise<{ inst: Institution; account: Account } | null> {
  const institutions = await r.institutions.list();
  const self = await r.accounts.get(tx.accountId);
  for (const inst of institutionsMentioned(tx.counterparty, institutions)) {
    // Payment rails hold no money, and a message naming its own institution says nothing about a transfer.
    if (inst.kind === 'payment_network' || self?.institutionId === inst.id) continue;
    const owned = (await r.accounts.listByInstitution(inst.id)).filter((a) => a.id !== tx.accountId);
    if (owned.length === 1) return { inst, account: owned[0]! };
  }
  return null;
}

/**
 * If the observed leg names an institution where the user owns exactly one
 * other account, decide whether it moved money between the user's accounts.
 *
 * Naming a wallet or bank is NOT enough: people pay other people's eSewa or
 * Khalti IDs, and send to other people's bank accounts. The engine infers the
 * other leg only when the message itself is a wallet load, which it is when
 * - it says so, or
 * - money reached a wallet and the sender is the bank itself ("received Rs
 *   1,000 from GLOBAL IME BANK LTD."). A person's transfer carries their name.
 *   Someone else could still load the wallet from their account at the same
 *   bank, so the user is asked to confirm or undo.
 * Any other mention keeps the transaction as spending or income but marks it
 * unconfirmed and asks the user. If the other side's message arrives later,
 * the transfer matcher links the two and closes the question.
 * Returns true if the transaction was handled here.
 */
export async function tryInferOwnedTransfer(o: Ops, tx: Transaction): Promise<boolean> {
  if (tx.flow !== 'expense' && tx.flow !== 'income' && !(tx.flow === 'internal_transfer' && tx.transferId === null)) return false;
  if (tx.externalRecipient) return false;
  const named = await ownAccountNamed(o.r, tx);
  if (!named) return false;
  const { inst, account: target } = named;
  const out = tx.direction === 'debit';
  const self = await o.r.accounts.get(tx.accountId);
  const loadedByBank = !out && self?.kind === 'wallet' && inst.kind === 'bank' && isInstitutionItself(tx.counterparty, inst) &&
    // The bank already reported this amount leaving, and the matcher found it went elsewhere.
    (await o.r.transactions.find({
      accountId: target.id, direction: 'debit', amountMinor: tx.amountMinor, withoutTransfer: true,
      from: tx.occurredAt - 3 * HOUR, to: tx.occurredAt + 3 * HOUR,
    })).length === 0;
  if (tx.kind !== 'wallet_load' && !loadedByBank) {
    await holdForReview(
      o,
      tx,
      out && inst.kind === 'wallet' ? 'possible_wallet_topup' : 'unmatched_transfer',
      out
        ? `${shortAmount(tx.amountMinor)} mentions ${inst.name}. Did it go to your ${target.name}, or to someone else?`
        : `${shortAmount(tx.amountMinor)} came in mentioning ${inst.name}. Was it from your ${target.name}, or from someone else?`,
    );
    return true;
  }
  await inferCounterpart(o, { ...tx, kind: 'wallet_load' }, target, `alias:${inst.id}`);
  await o.r.reviews.open({
    id: o.newId(),
    kind: 'inferred_transfer',
    transactionId: tx.id,
    observationId: null,
    relatedTransactionId: null,
    message: `Treated ${shortAmount(tx.amountMinor)} as a transfer ${out ? 'to' : 'from'} your ${target.name} account. Confirm or undo.`,
    createdAt: o.now(),
  });
  return true;
}

/**
 * A transfer-type debit that matched none of the user's accounts: it may have
 * gone to another person (spending) or to an account the user has not added.
 * Kept as spending, but unconfirmed until the user says which.
 */
export async function flagUnmatchedTransfer(o: Ops, tx: Transaction): Promise<boolean> {
  if (tx.direction !== 'debit' || tx.flow !== 'expense' || tx.transferId !== null) return false;
  if (tx.kind !== 'bank_transfer' && tx.kind !== 'p2p_transfer') return false;
  await holdForReview(
    o,
    tx,
    'unmatched_transfer',
    `${shortAmount(tx.amountMinor)} was sent out. Was it to someone else, or to an account of yours not in Kharcha?`,
  );
  return true;
}

/** ATM withdrawals move money into the user's cash wallet, if they keep one. */
export async function tryCashTransfer(o: Ops, tx: Transaction): Promise<boolean> {
  if (tx.kind !== 'atm_withdrawal' || tx.direction !== 'debit') return false;
  const cash = await o.r.accounts.firstOfKind('cash');
  if (!cash || cash.id === tx.accountId) {
    await o.r.reviews.open({
      id: o.newId(),
      kind: 'cash_withdrawal',
      transactionId: tx.id,
      observationId: null,
      relatedTransactionId: null,
      message: `ATM withdrawal of ${shortAmount(tx.amountMinor)} counted as spending. Add a Cash account to track cash instead.`,
      createdAt: o.now(),
    });
    return false;
  }
  await inferCounterpart(o, tx, cash, 'atm_to_cash');
  return true;
}

/**
 * Links a refund or reversal to the expense it offsets. Reversals need an
 * equal amount within 7 days; refunds need a matching merchant or an equal
 * amount within 60 days, and never offset more than the expense's remainder.
 */
export async function linkOffset(o: Ops, offset: Transaction): Promise<boolean> {
  const isReversal = offset.flow === 'reversal';
  const lookback = isReversal ? 7 * DAY : 60 * DAY;
  const candidates = await o.r.transactions.find({
    accountId: offset.accountId,
    direction: 'debit',
    flows: ['expense'],
    from: offset.occurredAt - lookback,
    to: offset.occurredAt + HOUR,
  });
  const label = offset.counterparty ? normalizeLabel(offset.counterparty) : null;
  const existing = await o.r.transactions.offsetsFor(candidates.map((c) => c.id));

  let best: { tx: Transaction; score: number } | null = null;
  for (const c of candidates) {
    const already = existing.filter((e) => e.linkedTransactionId === c.id).reduce((s, e) => s + e.amountMinor, 0);
    const remaining = c.amountMinor - already;
    if (offset.amountMinor > remaining) continue;
    const sameAmount = c.amountMinor === offset.amountMinor;
    const sameMerchant =
      label !== null && c.counterparty !== null && normalizeLabel(c.counterparty) === label;
    if (isReversal && !sameAmount) continue;
    if (!isReversal && !sameAmount && !sameMerchant) continue;
    let score = 0;
    if (sameAmount) score += 2;
    if (sameMerchant) score += 3;
    // Prefer the most recent qualifying expense.
    score += 1 - (offset.occurredAt - c.occurredAt) / lookback;
    if (!best || score > best.score) best = { tx: c, score };
  }

  const at = o.now();
  if (!best) {
    await o.r.reviews.open({
      id: o.newId(),
      kind: 'unlinked_refund',
      transactionId: offset.id,
      observationId: null,
      relatedTransactionId: null,
      message: `${isReversal ? 'Reversal' : 'Refund'} of ${shortAmount(offset.amountMinor)} did not match a purchase. It reduces this period's spending.`,
      createdAt: at,
    });
    return false;
  }
  await o.r.transactions.update(
    offset.id,
    { linkedTransactionId: best.tx.id, categoryId: best.tx.categoryId, merchantId: best.tx.merchantId },
    at,
  );
  await o.r.reconciliation.create(o.newId(), isReversal ? 'reversal' : 'refund', 'amount_or_merchant', at, [
    { transactionId: best.tx.id, role: 'original' },
    { transactionId: offset.id, role: 'offset' },
  ]);
  return true;
}

/** Finds or creates the merchant for a counterparty label; returns id, category and how it was chosen. */
export async function resolveMerchant(
  o: Ops,
  counterparty: string,
): Promise<{ merchantId: Id; categoryId: Id | null; categorySource: CategorySource | null }> {
  const alias = normalizeLabel(counterparty);
  if (alias.length === 0) throw new Error('empty merchant label');
  const existing = await o.r.merchants.findByAlias(alias);
  if (existing) {
    if (existing.defaultCategoryId) {
      return { merchantId: existing.id, categoryId: existing.defaultCategoryId, categorySource: 'merchant' };
    }
    const guessed = categorizeByKeywords(counterparty);
    return { merchantId: existing.id, categoryId: guessed, categorySource: guessed ? 'keyword' : null };
  }
  const id = o.newId();
  await o.r.merchants.insert({ id, name: counterparty.trim(), defaultCategoryId: null, createdAt: o.now() });
  await o.r.merchants.addAlias(alias, id, 'observed');
  const guessed = categorizeByKeywords(counterparty);
  return { merchantId: id, categoryId: guessed, categorySource: guessed ? 'keyword' : null };
}
