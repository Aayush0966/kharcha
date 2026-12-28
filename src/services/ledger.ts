import { CATEGORY, selectableCategory } from '../domain/categories';
import type { Account, AccountKind, Category, CategorySource, Direction, Flow, Id, Transaction } from '../domain/models';
import { minor, ZERO, type Minor } from '../domain/money';
import type { EngineContext } from '../engine/context';
import { processObservation, reresolveUnknownAccounts, type IngestResult } from '../engine/ingest';
import { inferCounterpart, linkTransfer, reconcileUnlinkedTransfers, resolveMerchant, tryMatchTransfer, type Ops } from '../engine/links';
import { normalizeLabel } from '../engine/text';
import { ownedStatementWallet } from '../engine/walletRecipient';
import { parseReceiptText, receiptCounterparty } from '../import/receipt';
import type { SqlExecutor } from '../storage/driver';
import { repos } from '../storage/repositories';

export class LedgerError extends Error {
  override name = 'LedgerError';
}

export async function inTx<T>(ctx: EngineContext, fn: (o: Ops, x: SqlExecutor) => Promise<T>): Promise<T> {
  return ctx.db.transaction((x) => fn({ r: repos(x), newId: ctx.newId, now: ctx.now }, x));
}

function assertPositive(amount: number): Minor {
  const m = minor(amount);
  if (m <= 0) throw new LedgerError('Amount must be greater than zero.');
  return m;
}

const HINT = /^\d{2,4}$/;

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

export interface NewAccount {
  name: string;
  kind: AccountKind;
  institutionId: Id | null;
  numberHint?: string | null;
  openingBalanceMinor?: number;
}

export async function createAccount(ctx: EngineContext, input: NewAccount): Promise<Account> {
  const name = input.name.trim();
  if (name.length === 0 || name.length > 60) throw new LedgerError('Account name must be 1-60 characters.');
  const hint = input.numberHint?.trim() || null;
  if (hint !== null && !HINT.test(hint)) throw new LedgerError('Enter only the last 2-4 digits of the account.');
  return inTx(ctx, async (o) => {
    const { r } = o;
    if (input.institutionId && !(await r.institutions.get(input.institutionId))) {
      throw new LedgerError('Unknown institution.');
    }
    const at = ctx.now();
    const account: Account = {
      id: ctx.newId(),
      institutionId: input.institutionId,
      name,
      kind: input.kind,
      currency: 'NPR',
      numberHint: hint,
      openingBalanceMinor: minor(input.openingBalanceMinor ?? 0),
      openingBalanceAt: null,
      archived: false,
      createdAt: at,
      updatedAt: at,
    };
    await r.accounts.insert(account);
    // Adding the account is the confirmation: its bank's waiting messages may now match it.
    await reresolveUnknownAccounts(o);
    return account;
  });
}

/** The user confirms that messages from `sender` come from `institutionId`. */
export async function confirmSender(ctx: EngineContext, sender: string, institutionId: Id): Promise<void> {
  if (!/^[A-Za-z0-9 _.-]{2,32}$/.test(sender)) throw new LedgerError('Invalid sender ID.');
  await inTx(ctx, async (o) => {
    await o.r.institutions.confirmSender(sender, institutionId, ctx.now());
    await reresolveUnknownAccounts(o);
  });
}

/**
 * Matches waiting alerts to owned accounts. Startup passes a signal and uses
 * short transactions so foreground reads can run between batches.
 */
export async function resolveWaitingMessages(ctx: EngineContext, signal?: AbortSignal): Promise<number> {
  if (!signal) return inTx(ctx, async (o) => {
    const resolved = await reresolveUnknownAccounts(o);
    await reconcileUnlinkedTransfers(o, 100);
    return resolved;
  });
  if (signal.aborted) return 0;
  const ids = await repos(ctx.db).reviews.waitingAccountIds();
  const batchSize = 25;
  let resolved = 0;
  for (let index = 0; index < ids.length && !signal.aborted; index += batchSize) {
    const batch = ids.slice(index, index + batchSize);
    try {
      resolved += await inTx(ctx, async (o) => signal.aborted ? 0 : reresolveUnknownAccounts(o, batch));
    } catch (error) {
      // Earlier batches are already saved. Return their count so screens refresh.
      if (resolved === 0) throw error;
      return resolved;
    }
  }
  // Link statement pairs imported before transfer matching ran on imports
  // (e.g. Rs 1,010 out of one bank, Rs 1,000 into another after the fee).
  if (!signal.aborted) {
    await inTx(ctx, (o) => reconcileUnlinkedTransfers(o, 100)).catch(() => 0);
  }
  return resolved;
}

// ---------------------------------------------------------------------------
// Manual entry
// ---------------------------------------------------------------------------

export interface ManualEntry {
  accountId: Id;
  amountMinor: number;
  occurredAt: number;
  categoryId?: Id | null;
  /** How categoryId was chosen when the caller already knows (imports). */
  categorySource?: CategorySource | null;
  counterparty?: string | null;
  note?: string | null;
}

export async function insertManual(
  o: Ops,
  e: ManualEntry,
  direction: Transaction['direction'],
  flow: Flow,
  kind: Transaction['kind'],
  confidence: Transaction['confidence'] = 'user_verified',
): Promise<Transaction> {
  const { r } = o;
  const amount = assertPositive(e.amountMinor);
  if (!(await r.accounts.get(e.accountId))) throw new LedgerError('Unknown account.');
  if (e.categoryId && !(await r.categories.exists(e.categoryId))) throw new LedgerError('Unknown category.');
  const fullCounterparty = e.counterparty?.trim() || null;
  // DB check: counterparty <= 60. Keep full text in note, never crash import.
  const counterparty = fullCounterparty?.slice(0, 60) || null;
  const overflow = fullCounterparty && fullCounterparty.length > 60 ? fullCounterparty : null;
  const note = [e.note?.trim(), overflow].filter(Boolean).join(' · ').slice(0, 500) || null;

  let merchantId: Id | null = null;
  let categoryId = e.categoryId ?? null;
  let categorySource: CategorySource | null = categoryId ? (e.categorySource ?? 'user') : null;
  if (flow === 'expense' && counterparty && normalizeLabel(counterparty).length > 0) {
    const m = await resolveMerchant(o, counterparty);
    merchantId = m.merchantId;
    if (!categoryId && m.categoryId) {
      categoryId = m.categoryId;
      categorySource = m.categorySource;
    }
  }
  if (!categoryId && (flow === 'expense' || flow === 'income')) categorySource = 'fallback';
  categoryId ??= flow === 'income' ? CATEGORY.otherIncome : null;

  const at = o.now();
  const tx: Transaction = {
    id: o.newId(),
    accountId: e.accountId,
    direction,
    amountMinor: amount,
    currency: 'NPR',
    occurredAt: e.occurredAt,
    flow,
    kind,
    categoryId,
    categorySource,
    merchantId,
    counterparty,
    note,
    source: 'manual',
    confidence,
    linkedTransactionId: null,
    transferId: null,
    deleted: false,
    createdAt: at,
    updatedAt: at,
  };
  await r.transactions.insert(tx);
  return tx;
}

export function addExpense(ctx: EngineContext, e: ManualEntry): Promise<Transaction> {
  return inTx(ctx, (o) => insertManual(o, e, 'debit', 'expense', e.counterparty ? 'purchase' : 'other'));
}

export function addIncome(ctx: EngineContext, e: ManualEntry): Promise<Transaction> {
  return inTx(ctx, (o) => insertManual(o, e, 'credit', 'income', 'income'));
}

/**
 * Rows the user checked in an import preview, saved in one database
 * transaction: money out as expenses, money in as income. Categories come
 * from the payee's merchant history or keywords; a row the user should look
 * at again is easy to find by its "Imported" note.
 */
export async function saveImported(
  o: Ops,
  rows: readonly (ManualEntry & { direction: 'debit' | 'credit'; flow?: Flow })[],
  opening?: { accountId: Id; amountMinor: number; at: number },
  fingerprintPhone?: EngineContext['fingerprintPhone'],
): Promise<number> {
  if (opening) {
    const account = await o.r.accounts.get(opening.accountId);
    if (!account || account.archived) throw new LedgerError('Choose an active account.');
    if (account.openingBalanceMinor !== 0 || account.openingBalanceAt !== null) {
      throw new LedgerError('This account already has an opening balance. Import without changing it.');
    }
    if (!Number.isSafeInteger(opening.at) || opening.at > o.now()) {
      throw new LedgerError('The opening balance needs a valid statement start date.');
    }
    await o.r.accounts.update(account.id, {
      openingBalanceMinor: minor(opening.amountMinor), openingBalanceAt: opening.at,
    }, o.now());
  }
  const transferWording = /\b(?:ibft|interbank|connectips|fonepay|nchl|fund transfer|transfer to|transfer from)\b/i;
  const importedInternal: Transaction[] = [];
  for (const e of rows) {
    // A Kharcha export already classified this row; keep that flow exactly.
    if (e.flow && e.flow !== 'expense' && e.flow !== 'income') {
      const tx = await insertManual(
        o,
        e.flow === 'internal_transfer' ? { ...e, categoryId: CATEGORY.transfer, categorySource: 'kind' } : e,
        e.direction, e.flow, e.flow === 'internal_transfer' ? 'bank_transfer' : 'other', 'confirmed',
      );
      if (e.flow === 'internal_transfer') importedInternal.push(tx);
      continue;
    }
    const isTransfer = transferWording.test(e.counterparty ?? '');
    if (e.direction === 'debit') {
      const target = await ownedStatementWallet(o.r, e.accountId, e.counterparty ?? null, fingerprintPhone);
      if (!target) {
        const debit = await insertManual(
          o, e, 'debit', 'expense', isTransfer ? 'bank_transfer' : e.counterparty ? 'purchase' : 'other', 'confirmed',
        );
        // Bank-to-bank: the other leg may already be recorded from the
        // receiving bank's statement, Rs 10 or so lower after the fee.
        await tryMatchTransfer(o, debit);
        continue;
      }
      const debit = await insertManual(
        o, { ...e, categoryId: CATEGORY.transfer, categorySource: 'kind' }, 'debit', 'internal_transfer', 'wallet_load', 'confirmed',
      );
      if (!(await tryMatchTransfer(o, debit, target.id))) {
        await inferCounterpart(o, debit, target, 'wallet_recipient');
      }
    } else {
      const credit = await insertManual(
        o, e, 'credit', 'income', isTransfer ? 'bank_transfer' : 'income', 'confirmed',
      );
      await tryMatchTransfer(o, credit);
    }
  }
  // Link explicit internal-transfer legs from the same import (a Kharcha
  // export, or one leg now and its pair recorded earlier). Both legs being
  // classified internal_transfer is the evidence; a fee difference needs
  // interbank wording so unrelated equal amounts stay apart when fees differ.
  if (importedInternal.length) {
    const pool = new Map<string, Transaction>();
    for (const tx of await o.r.transactions.find({ flows: ['internal_transfer'], withoutTransfer: true })) {
      if (!tx.deleted) pool.set(tx.id, tx);
    }
    const pairs: { debit: Transaction; credit: Transaction; fee: number; dt: number }[] = [];
    for (const debit of pool.values()) {
      if (debit.direction !== 'debit') continue;
      for (const credit of pool.values()) {
        if (credit.direction !== 'credit' || credit.accountId === debit.accountId) continue;
        if (!importedInternal.some((t) => t.id === debit.id || t.id === credit.id)) continue;
        const fee = debit.amountMinor - credit.amountMinor;
        const dt = Math.abs(credit.occurredAt - debit.occurredAt);
        if (fee < 0 || fee > Math.max(2_500, Math.floor(credit.amountMinor / 50))) continue;
        if (dt > 2 * 86_400_000) continue;
        if (fee > 0 && !transferWording.test(`${debit.counterparty ?? ''} ${debit.note ?? ''} ${credit.counterparty ?? ''} ${credit.note ?? ''}`)) continue;
        pairs.push({ debit, credit, fee, dt });
      }
    }
    pairs.sort((a, b) => a.dt - b.dt || a.fee - b.fee);
    const used = new Set<string>();
    for (const pair of pairs) {
      if (used.has(pair.debit.id) || used.has(pair.credit.id)) continue;
      const debit = await o.r.transactions.get(pair.debit.id);
      const credit = await o.r.transactions.get(pair.credit.id);
      if (!debit || !credit || debit.transferId || credit.transferId) continue;
      await linkTransfer(o, debit, credit, 'matched', 'confirmed', 'imported_internal_transfer');
      used.add(pair.debit.id);
      used.add(pair.credit.id);
    }
  }
  // Also link pairs that were both imported earlier, before matching ran.
  await reconcileUnlinkedTransfers(o, 100);
  return rows.length;
}

export interface ManualTransfer {
  fromAccountId: Id;
  toAccountId: Id;
  /** Amount received by the destination account. */
  amountMinor: number;
  /** Fee charged to the sender on top of the amount. Counts as spending. */
  feeMinor?: number;
  occurredAt: number;
  note?: string | null;
}

/** Records a transfer between two owned accounts. Never counts as spending. */
export async function addTransfer(ctx: EngineContext, t: ManualTransfer): Promise<{ debit: Transaction; credit: Transaction }> {
  if (t.fromAccountId === t.toAccountId) throw new LedgerError('Choose two different accounts.');
  const amount = assertPositive(t.amountMinor);
  const fee = minor(t.feeMinor ?? 0);
  if (fee < 0) throw new LedgerError('Fee cannot be negative.');
  return inTx(ctx, async (o) => {
    const base = { occurredAt: t.occurredAt, note: t.note ?? null, categoryId: CATEGORY.transfer };
    const debit = await insertManual(
      o,
      { ...base, accountId: t.fromAccountId, amountMinor: amount + fee },
      'debit',
      'internal_transfer',
      'bank_transfer',
    );
    const credit = await insertManual(
      o,
      { ...base, accountId: t.toAccountId, amountMinor: amount },
      'credit',
      'internal_transfer',
      'bank_transfer',
    );
    await linkTransfer(o, debit, credit, 'user_confirmed', 'user_verified', 'manual');
    return { debit: (await o.r.transactions.get(debit.id))!, credit: (await o.r.transactions.get(credit.id))! };
  });
}

/** Soft-deletes a transaction; deleting either transfer leg removes both. */
export async function deleteTransaction(ctx: EngineContext, id: Id): Promise<void> {
  await inTx(ctx, async ({ r }) => {
    const tx = await r.transactions.get(id);
    if (!tx) throw new LedgerError('Unknown transaction.');
    const at = ctx.now();
    const ids = [id];
    if (tx.transferId) {
      const t = await r.transfers.get(tx.transferId);
      if (t) ids.push(t.debitTransactionId === id ? t.creditTransactionId : t.debitTransactionId);
    }
    for (const x of ids) await r.transactions.update(x, { deleted: true }, at);
    await r.corrections.record(ctx.newId(), id, 'flow', tx.flow, 'deleted', at);
  });
}

// ---------------------------------------------------------------------------
// Corrections. Every correction is logged and marks the transaction
// user_verified, so the engine never changes it again.
// ---------------------------------------------------------------------------

/** Correct the existing payment in place. Its receipt codes and original observations stay attached. */
export function correctDirection(ctx: EngineContext, id: Id, direction: Direction): Promise<void> {
  return inTx(ctx, async (o, x) => {
    const { r } = o;
    const tx = await r.transactions.get(id);
    if (!tx || tx.deleted) throw new LedgerError('Payment not found.');
    if (direction !== 'credit' && direction !== 'debit') throw new LedgerError('Choose income or expense.');
    if (tx.transferId || tx.linkedTransactionId || (tx.flow !== 'income' && tx.flow !== 'expense')) {
      throw new LedgerError('Only income or expenses can change direction.');
    }
    if (direction === tx.direction) return;
    if ((await r.transactions.offsetsFor([id])).length) {
      throw new LedgerError('Unlink the refund or reversal before changing this payment.');
    }

    // Only swap a label that came from the receipt. Preserve a name typed by the user.
    let counterparty = tx.counterparty;
    const source = await x.first<{ body: string; parsed_json: string }>(
      "SELECT body, parsed_json FROM receipt_sources WHERE transaction_id = ? AND outcome IN ('saved','merged') ORDER BY received_at LIMIT 1",
      [id],
    );
    const receipt = source && parseReceiptText(source.body);
    if (source && receipt) {
      // An older parser may have used a title like "Bank …" for both sides.
      const original = JSON.parse(source.parsed_json) as { title?: string | null } | null;
      if (!counterparty || counterparty === original?.title || counterparty === receiptCounterparty(receipt, tx.direction)) {
        counterparty = receiptCounterparty(receipt, direction);
      }
    }
    const income = direction === 'credit';
    const merchant = !income && counterparty && normalizeLabel(counterparty) ? await resolveMerchant(o, counterparty) : null;
    const at = o.now();
    // The SQLite constraint requires flow and direction to change in one UPDATE.
    await r.transactions.update(id, {
      direction,
      flow: income ? 'income' : 'expense',
      kind: income ? 'income' : counterparty ? 'purchase' : 'other',
      counterparty,
      merchantId: merchant?.merchantId ?? null,
      categoryId: income ? CATEGORY.otherIncome : merchant?.categoryId ?? null,
      categorySource: merchant?.categorySource ?? 'fallback',
      externalRecipient: false,
      confidence: 'user_verified',
    }, at);
    await r.reviews.closeForTransaction(id, ['low_confidence', 'cash_withdrawal', 'possible_wallet_topup', 'unmatched_transfer'], at);
    await r.corrections.record(o.newId(), id, 'direction', tx.direction, direction, at);
  });
}

async function insertCustomCategory(o: Ops, label: string, kind: 'expense' | 'income'): Promise<Category> {
  const name = label.normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!name || name.length > 60) throw new LedgerError('Enter a category name between 1 and 60 characters.');
  const categories = await o.r.categories.list();
  if (categories.some((category) => selectableCategory(category) && category.kind === kind && category.name.toLowerCase() === name.toLowerCase())) {
    throw new LedgerError('This category already exists. Choose it from the list.');
  }

  const category = { id: o.newId(), name, kind, isBuiltin: false };
  await o.r.categories.insert(category);
  return category;
}

export function createCategory(ctx: EngineContext, label: string, kind: 'expense' | 'income'): Promise<Category> {
  return inTx(ctx, (o) => insertCustomCategory(o, label, kind));
}

async function applyCategory(o: Ops, tx: Transaction, categoryId: Id): Promise<void> {
  const at = o.now();
  await o.r.transactions.update(tx.id, { categoryId, categorySource: 'user', confidence: 'user_verified' }, at);
  if (tx.merchantId) await o.r.merchants.setDefaultCategory(tx.merchantId, categoryId);
  await o.r.corrections.record(o.newId(), tx.id, 'category', tx.categoryId, categoryId, at);
}

/** Sets the category. If the transaction has a merchant, the merchant learns it. */
export async function correctCategory(ctx: EngineContext, id: Id, categoryId: Id): Promise<void> {
  await inTx(ctx, async (o) => {
    const tx = await o.r.transactions.get(id);
    if (!tx) throw new LedgerError('Unknown transaction.');
    if (!(await o.r.categories.exists(categoryId))) throw new LedgerError('Unknown category.');
    await applyCategory(o, tx, categoryId);
  });
}

/** Saves the new category and assigns it to the transaction together. */
export function createCategoryForTransaction(ctx: EngineContext, id: Id, name: string): Promise<Category> {
  return inTx(ctx, async (o) => {
    const tx = await o.r.transactions.get(id);
    if (!tx || tx.deleted || (tx.flow !== 'expense' && tx.flow !== 'income')) {
      throw new LedgerError('Choose an expense or income transaction.');
    }
    const category = await insertCustomCategory(o, name, tx.flow);
    await applyCategory(o, tx, category.id);
    return category;
  });
}

/** Excludes a transaction from all totals, or restores its natural flow. */
export async function setExcluded(ctx: EngineContext, id: Id, excluded: boolean): Promise<void> {
  await inTx(ctx, async ({ r }) => {
    const tx = await r.transactions.get(id);
    if (!tx) throw new LedgerError('Unknown transaction.');
    if (tx.transferId) throw new LedgerError('Unlink the transfer first.');
    const flow: Flow = excluded ? 'excluded' : tx.direction === 'debit' ? 'expense' : 'income';
    const at = ctx.now();
    await r.transactions.update(id, { flow, confidence: 'user_verified' }, at);
    await r.corrections.record(ctx.newId(), id, 'flow', tx.flow, flow, at);
  });
}

/**
 * The user says this transaction moved money to/from another of their
 * accounts. Links to a matching existing leg if there is one (same amount,
 * within 3 days), otherwise records the other leg as inferred.
 */
export async function markAsTransfer(ctx: EngineContext, id: Id, otherAccountId: Id): Promise<void> {
  await inTx(ctx, async (o) => {
    const { r } = o;
    const tx = await r.transactions.get(id);
    const other = await r.accounts.get(otherAccountId);
    if (!tx || !other) throw new LedgerError('Unknown transaction or account.');
    if (tx.transferId) throw new LedgerError('Already a transfer.');
    if (tx.accountId === other.id) throw new LedgerError('Choose a different account.');
    const at = ctx.now();
    const candidates = (
      await r.transactions.find({
        accountId: other.id,
        direction: tx.direction === 'debit' ? 'credit' : 'debit',
        amountMinor: tx.amountMinor,
        from: tx.occurredAt - 3 * 86_400_000,
        to: tx.occurredAt + 3 * 86_400_000,
        withoutTransfer: true,
      })
    ).sort((a, b) => Math.abs(a.occurredAt - tx.occurredAt) - Math.abs(b.occurredAt - tx.occurredAt));
    const counterpart = candidates[0];
    if (counterpart) {
      const [debit, credit] = tx.direction === 'debit' ? [tx, counterpart] : [counterpart, tx];
      await linkTransfer(o, debit, credit, 'user_confirmed', 'user_verified', 'user');
    } else {
      await inferCounterpart(o, tx, other, 'user');
      const fresh = await r.transactions.get(id);
      if (fresh?.transferId) await r.transfers.setStatus(fresh.transferId, 'user_confirmed');
    }
    await r.transactions.update(id, { confidence: 'user_verified' }, at);
    await r.reviews.closeForTransaction(
      id,
      ['inferred_transfer', 'cash_withdrawal', 'possible_duplicate', 'possible_wallet_topup', 'unmatched_transfer'],
      at,
    );
    await r.corrections.record(ctx.newId(), id, 'transfer_link', null, otherAccountId, at);
  });
}

/** Confirms an inferred or matched transfer as correct. */
export async function confirmTransfer(ctx: EngineContext, transferId: Id): Promise<void> {
  await inTx(ctx, async ({ r }) => {
    const t = await r.transfers.get(transferId);
    if (!t) throw new LedgerError('Unknown transfer.');
    const at = ctx.now();
    await r.transfers.setStatus(transferId, 'user_confirmed');
    for (const leg of [t.debitTransactionId, t.creditTransactionId]) {
      await r.transactions.update(leg, { confidence: 'user_verified' }, at);
      await r.reviews.closeForTransaction(leg, ['inferred_transfer'], at);
      await r.reconciliation.setStatusForTransaction(leg, 'transfer', 'user_confirmed');
    }
    await r.corrections.record(ctx.newId(), t.debitTransactionId, 'transfer_link', 'auto', 'confirmed', at);
  });
}

/**
 * The user says this was NOT a transfer between their accounts. Observed legs
 * go back to expense/income; inferred legs are deleted.
 */
export async function unlinkTransfer(ctx: EngineContext, transferId: Id): Promise<void> {
  await inTx(ctx, async ({ r }) => {
    const t = await r.transfers.get(transferId);
    if (!t) throw new LedgerError('Unknown transfer.');
    const at = ctx.now();
    for (const legId of [t.debitTransactionId, t.creditTransactionId]) {
      const leg = await r.transactions.get(legId);
      if (!leg) continue;
      await r.reconciliation.setStatusForTransaction(legId, 'transfer', 'user_rejected');
      if (leg.source === 'inferred') {
        await r.transactions.update(legId, { deleted: true, transferId: null }, at);
        continue;
      }
      await r.transactions.update(
        legId,
        {
          transferId: null,
          flow: leg.direction === 'debit' ? 'expense' : 'income',
          categoryId: leg.direction === 'credit' ? CATEGORY.otherIncome : null,
          categorySource: 'fallback',
          confidence: 'user_verified',
        },
        at,
      );
      await r.reviews.closeForTransaction(legId, ['inferred_transfer'], at);
    }
    await r.transfers.delete(transferId);
    await r.corrections.record(ctx.newId(), t.debitTransactionId, 'transfer_link', transferId, null, at);
  });
}

/** Undoes an automatic refund/reversal link; the offset then applies to its period only. */
export async function unlinkOffset(ctx: EngineContext, id: Id): Promise<void> {
  await inTx(ctx, async ({ r }) => {
    const tx = await r.transactions.get(id);
    if (!tx || tx.linkedTransactionId === null) throw new LedgerError('Not a linked refund.');
    const at = ctx.now();
    await r.transactions.update(id, { linkedTransactionId: null, confidence: 'user_verified' }, at);
    await r.corrections.record(ctx.newId(), id, 'refund_link', tx.linkedTransactionId, null, at);
  });
}

/**
 * Assigns an account to an observation that could not be resolved, then
 * processes it. With `rememberSender`, future messages from that sender go to
 * the account's institution automatically.
 */
export async function assignObservationAccount(
  ctx: EngineContext,
  observationId: Id,
  accountId: Id,
  rememberSender: boolean,
): Promise<IngestResult> {
  return inTx(ctx, async (o) => {
    const { r } = o;
    const obs = await r.observations.get(observationId);
    const account = await r.accounts.get(accountId);
    if (!obs || !account) throw new LedgerError('Unknown observation or account.');
    if (obs.status !== 'unresolved_account') throw new LedgerError('Observation is already resolved.');
    // Notifications are tied to a provider by their app's package, not a sender: nothing to remember.
    if (rememberSender && account.institutionId && obs.sourceType === 'sms') {
      await r.institutions.confirmSender(obs.sender, account.institutionId, ctx.now());
    }
    // Learn which SIM this account's alerts arrive on, if the user linked the
    // account to exactly one phone. Only a tie-break hint for later messages.
    if (obs.simSubscriptionId !== null) {
      const phones = new Set((await r.phones.links()).filter((l) => l.accountId === account.id && l.relation === 'receives_alerts').map((l) => l.phoneId));
      if (phones.size === 1) await r.phones.setSubscription([...phones][0]!, obs.simSubscriptionId);
    }
    const result = await processObservation(o, { ...obs, accountId }, account);
    const open = await r.reviews.listOpen();
    for (const item of open) {
      if (item.observationId === observationId && item.kind === 'unknown_account') {
        await r.reviews.close(item.id, 'resolved', ctx.now());
      }
    }
    // A newly remembered sender may resolve other messages from it.
    if (rememberSender && obs.sourceType === 'sms') await reresolveUnknownAccounts(o);
    return result;
  });
}

export async function closeReview(ctx: EngineContext, id: Id, status: 'resolved' | 'dismissed'): Promise<void> {
  await inTx(ctx, ({ r }) => r.reviews.close(id, status, ctx.now()));
}

// ---------------------------------------------------------------------------
// Balances
// ---------------------------------------------------------------------------

/** Opening balance plus credits minus debits, from recorded transactions only. */
export async function accountBalance(ctx: EngineContext, accountId: Id): Promise<Minor> {
  const r = repos(ctx.db);
  const account = await r.accounts.get(accountId);
  if (!account) throw new LedgerError('Unknown account.');
  const row = await ctx.db.first<{ net: number | null }>(
    `SELECT SUM(CASE WHEN direction = 'credit' THEN amount_minor ELSE -amount_minor END) AS net
     FROM transactions WHERE account_id = ? AND deleted = 0
     ${account.openingBalanceAt === null ? '' : 'AND occurred_at >= ?'}`,
    account.openingBalanceAt === null ? [accountId] : [accountId, account.openingBalanceAt],
  );
  return minor(account.openingBalanceMinor + (row?.net ?? ZERO));
}
