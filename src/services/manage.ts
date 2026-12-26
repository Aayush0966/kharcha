import { CATEGORY } from '../domain/categories';
import type { AccountPhoneLink, Carrier, Id, PhoneNumber } from '../domain/models';
import { minor } from '../domain/money';
import type { EngineContext } from '../engine/context';
import { processObservation } from '../engine/ingest';
import { repos } from '../storage/repositories';
import { deleteTransaction, LedgerError } from './ledger';

/**
 * Phase 2 management services: account editing, phone/SIM associations,
 * amount corrections, merchant categories and app settings. They extend the
 * Phase 1 ledger without changing how money is classified or summed.
 */

const HINT = /^\d{2,4}$/;

function inTx<T>(ctx: EngineContext, fn: (r: ReturnType<typeof repos>) => Promise<T>): Promise<T> {
  return ctx.db.transaction((x) => fn(repos(x)));
}

// -- Accounts ----------------------------------------------------------------

export interface AccountPatch {
  name?: string;
  numberHint?: string | null;
  openingBalanceMinor?: number;
}

export async function updateAccount(ctx: EngineContext, id: Id, patch: AccountPatch): Promise<void> {
  const name = patch.name?.trim();
  if (name !== undefined && (name.length === 0 || name.length > 60)) {
    throw new LedgerError('Account name must be 1-60 characters.');
  }
  const hint = patch.numberHint === undefined ? undefined : patch.numberHint?.trim() || null;
  if (hint && !HINT.test(hint)) throw new LedgerError('Enter only the last 2-4 digits of the account.');
  await inTx(ctx, async (r) => {
    if (!(await r.accounts.get(id))) throw new LedgerError('Unknown account.');
    await r.accounts.update(
      id,
      {
        ...(name !== undefined ? { name } : {}),
        ...(hint !== undefined ? { numberHint: hint } : {}),
        ...(patch.openingBalanceMinor !== undefined ? { openingBalanceMinor: minor(patch.openingBalanceMinor) } : {}),
      },
      ctx.now(),
    );
  });
}

/** Archived accounts keep their history but leave pickers and matching. */
export async function setAccountArchived(ctx: EngineContext, id: Id, archived: boolean): Promise<void> {
  await inTx(ctx, async (r) => {
    if (!(await r.accounts.get(id))) throw new LedgerError('Unknown account.');
    await r.accounts.update(id, { archived }, ctx.now());
  });
}

// -- Phones / SIMs --------------------------------------------------------------

export interface PhoneInput {
  label: string;
  carrier: Carrier;
  simSlot: 1 | 2 | null;
  numberHint: string | null;
  numberFingerprint?: string | null;
}

function validatePhone(p: PhoneInput): PhoneInput {
  const label = p.label.trim();
  if (label.length === 0 || label.length > 40) throw new LedgerError('Name the phone or SIM (1-40 characters).');
  const hint = p.numberHint?.trim() || null;
  if (hint && !HINT.test(hint)) throw new LedgerError('Enter only the last 2-4 digits of the number.');
  if (p.numberFingerprint && (!hint || !/^[a-f0-9]{64}$/.test(p.numberFingerprint))) throw new LedgerError('Invalid SIM identifier.');
  return { ...p, label, numberHint: hint };
}

export async function addPhone(ctx: EngineContext, input: PhoneInput, subscriptionId: number | null = null): Promise<PhoneNumber> {
  const p = validatePhone(input);
  if (subscriptionId !== null && (!Number.isInteger(subscriptionId) || subscriptionId < 0)) {
    throw new LedgerError('Could not identify this SIM.');
  }
  const phone: PhoneNumber = { id: ctx.newId(), ...p, subscriptionId, createdAt: ctx.now() };
  await inTx(ctx, async (r) => {
    if (subscriptionId !== null && (await r.phones.list()).some((existing) =>
      existing.subscriptionId === subscriptionId || (p.simSlot !== null && existing.simSlot === p.simSlot)
    )) throw new LedgerError('This SIM or slot is already saved.');
    await r.phones.insert(phone);
    if (subscriptionId !== null) await r.phones.setSubscription(phone.id, subscriptionId);
  });
  return phone;
}

export async function updatePhone(ctx: EngineContext, id: Id, input: PhoneInput): Promise<void> {
  const p = validatePhone(input);
  await inTx(ctx, async (r) => {
    const existing = await r.phones.get(id);
    if (!existing) throw new LedgerError('Unknown phone.');
    await r.phones.update({ ...existing, ...p,
      numberFingerprint: p.numberFingerprint ?? (existing.numberHint === p.numberHint ? existing.numberFingerprint : null),
    });
  });
}

export async function removePhone(ctx: EngineContext, id: Id): Promise<void> {
  await inTx(ctx, (r) => r.phones.delete(id));
}

/**
 * Records that alerts for an account arrive on a phone (or that a wallet logs
 * in with it). An alerts link can break ties among already-owned accounts
 * at the same institution; wallet-login links are not SIM routing evidence.
 */
export async function linkPhone(ctx: EngineContext, link: AccountPhoneLink, linked: boolean): Promise<void> {
  await inTx(ctx, async (r) => {
    if (!(await r.accounts.get(link.accountId)) || !(await r.phones.get(link.phoneId))) {
      throw new LedgerError('Unknown account or phone.');
    }
    if (linked) await r.phones.link(link, ctx.now());
    else await r.phones.unlink(link);
  });
}

// -- Corrections ---------------------------------------------------------------

/**
 * Corrects a transaction's amount. For a transfer leg, both legs and the
 * transfer move together and any inline fee is preserved.
 */
export async function correctAmount(ctx: EngineContext, id: Id, amountMinor: number): Promise<void> {
  const amount = minor(amountMinor);
  if (amount <= 0) throw new LedgerError('Amount must be greater than zero.');
  await inTx(ctx, async (r) => {
    const tx = await r.transactions.get(id);
    if (!tx) throw new LedgerError('Unknown transaction.');
    const at = ctx.now();
    if (tx.transferId) {
      const t = await r.transfers.get(tx.transferId);
      if (!t) throw new LedgerError('Transfer not found.');
      const credit = tx.id === t.creditTransactionId ? amount : minor(amount - t.feeMinor);
      if (credit <= 0) throw new LedgerError('Amount must be larger than the transfer fee.');
      const debit = minor(credit + t.feeMinor);
      await r.transactions.update(t.creditTransactionId, { amountMinor: credit, confidence: 'user_verified' }, at);
      await r.transactions.update(t.debitTransactionId, { amountMinor: debit, confidence: 'user_verified' }, at);
      await r.transfers.setAmounts(t.id, credit, t.feeMinor);
    } else {
      await r.transactions.update(id, { amountMinor: amount, confidence: 'user_verified' }, at);
    }
    await r.corrections.record(ctx.newId(), id, 'amount', tx.amountMinor, amount, at);
  });
}

/** Sets a merchant's default category for future payments (existing ones are unchanged). */
export async function setMerchantCategory(ctx: EngineContext, merchantId: Id, categoryId: Id | null): Promise<void> {
  await inTx(ctx, async (r) => {
    const m = await r.merchants.get(merchantId);
    if (!m) throw new LedgerError('Unknown merchant.');
    if (categoryId !== null && (categoryId === CATEGORY.transfer || !(await r.categories.exists(categoryId)))) {
      throw new LedgerError('Choose a spending category.');
    }
    await r.merchants.setDefaultCategory(merchantId, categoryId);
    await r.corrections.record(ctx.newId(), null, 'merchant', m.defaultCategoryId, categoryId, ctx.now());
  });
}

// -- Review actions ------------------------------------------------------------

/** The user checked a transaction and it is right as recorded. */
export async function confirmTransaction(ctx: EngineContext, id: Id): Promise<void> {
  await inTx(ctx, async (r) => {
    const tx = await r.transactions.get(id);
    if (!tx) throw new LedgerError('Unknown transaction.');
    const at = ctx.now();
    await r.transactions.update(id, { confidence: 'user_verified' }, at);
    await r.reviews.closeForTransaction(id, ['low_confidence', 'cash_withdrawal', 'possible_wallet_topup', 'unmatched_transfer'], at);
    await r.corrections.record(ctx.newId(), id, 'flow', tx.confidence, 'user_verified', at);
  });
}

/**
 * Links a refund or reversal to the purchase it returns. The purchase must be
 * an expense on the same account, and the refund cannot exceed what is left
 * of it after earlier refunds.
 */
export async function linkRefund(ctx: EngineContext, offsetId: Id, expenseId: Id): Promise<void> {
  await inTx(ctx, async (r) => {
    const offset = await r.transactions.get(offsetId);
    const expense = await r.transactions.get(expenseId);
    if (!offset || !expense) throw new LedgerError('Unknown transaction.');
    if (offset.flow !== 'refund' && offset.flow !== 'reversal') throw new LedgerError('Only refunds can be linked to a purchase.');
    if (expense.flow !== 'expense' || expense.deleted) throw new LedgerError('Choose a purchase to link.');
    if (expense.accountId !== offset.accountId) throw new LedgerError('The purchase must be on the same account.');
    const earlier = (await r.transactions.offsetsFor([expense.id])).filter((o) => o.id !== offset.id);
    const used = earlier.reduce((sum, o) => sum + o.amountMinor, 0);
    if (offset.amountMinor > expense.amountMinor - used) throw new LedgerError('The refund is larger than what is left of that purchase.');
    const at = ctx.now();
    await r.transactions.update(
      offset.id,
      { linkedTransactionId: expense.id, categoryId: expense.categoryId, merchantId: expense.merchantId, confidence: 'user_verified' },
      at,
    );
    await r.reviews.closeForTransaction(offset.id, ['unlinked_refund'], at);
    await r.corrections.record(ctx.newId(), offset.id, 'refund_link', offset.linkedTransactionId, expense.id, at);
  });
}

/**
 * Two identical messages were counted once; the user says they were two
 * separate payments. The second message is recorded through the engine's own
 * processing, exactly as if it had not looked like a duplicate.
 */
export async function separateDuplicate(ctx: EngineContext, reviewId: Id): Promise<void> {
  await ctx.db.transaction(async (x) => {
    const r = repos(x);
    const item = await r.reviews.get(reviewId);
    if (!item || item.kind !== 'possible_duplicate' || !item.observationId || !item.transactionId) {
      throw new LedgerError('This item cannot be separated.');
    }
    const obs = await r.observations.get(item.observationId);
    const original = await r.transactions.get(item.transactionId);
    if (!obs || obs.status !== 'duplicate' || !original) throw new LedgerError('This item cannot be separated.');
    const account = await r.accounts.get(original.accountId);
    if (!account) throw new LedgerError('Unknown account.');
    await r.reconciliation.setStatusForObservation(obs.id, 'duplicate', 'user_rejected');
    await processObservation({ r, newId: ctx.newId, now: ctx.now }, { ...obs, accountId: account.id }, account);
    await r.reviews.close(item.id, 'resolved', ctx.now());
  });
}

/** A message matched an entry the user typed in; the typed entry is removed. */
export async function removeManualTwin(ctx: EngineContext, reviewId: Id): Promise<void> {
  const item = await repos(ctx.db).reviews.get(reviewId);
  if (!item?.relatedTransactionId) throw new LedgerError('Nothing to merge.');
  const twin = await repos(ctx.db).transactions.get(item.relatedTransactionId);
  if (!twin || twin.source !== 'manual') throw new LedgerError('Only entries you added by hand can be removed here.');
  await deleteTransaction(ctx, twin.id);
  await inTx(ctx, (r) => r.reviews.close(item.id, 'resolved', ctx.now()));
}

// -- Message sources -------------------------------------------------------------

/**
 * Forgets a confirmed sender. Messages already recorded stay as they are;
 * new ones from it are ignored unless it is a sender alias of one of the
 * user's banks.
 */
export async function forgetSender(ctx: EngineContext, sender: string): Promise<void> {
  await inTx(ctx, (r) => r.institutions.forgetSender(sender));
}

/**
 * What automatic intake may read: the institutions of the user's active
 * accounts (their SMS sender aliases and notification apps, resolved natively
 * from the provider registry) and the SMS senders the user explicitly mapped
 * to one of those institutions. Wallets report by app notification only, so
 * no sender is ever allowed for one. Nothing is learned automatically.
 */
export async function loadIntakeSources(ctx: EngineContext): Promise<{ providerIds: string[]; smsSenders: string[] }> {
  const r = repos(ctx.db);
  const [accounts, institutions, senders] = await Promise.all([
    r.accounts.listActive(),
    r.institutions.list(),
    r.institutions.listSenders(),
  ]);
  const ids = new Set(accounts.map((a) => a.institutionId).filter((id): id is Id => id !== null));
  const wallets = new Set(institutions.filter((i) => i.kind === 'wallet').map((i) => i.id));
  return {
    providerIds: [...ids].sort(),
    smsSenders: senders
      .filter((x) => ids.has(x.institutionId) && !wallets.has(x.institutionId))
      .map((x) => x.sender)
      .sort(),
  };
}

// -- Settings ----------------------------------------------------------------

/** 'later' is kept for installs onboarded before Phase 3. */
export type SmsChoice = 'undecided' | 'automatic' | 'later' | 'without_sms';
export type Appearance = 'system' | 'light' | 'dark';

export const SETTING = {
  setupHistory: 'setup_history',
  onboardedAt: 'onboarded_at',
  smsChoice: 'sms_choice',
  /** 'system' | 'light' | 'dark'. */
  appearance: 'appearance',
  /** Accent colour theme id (src/theme/themes.ts ACCENTS). */
  themeAccent: 'theme_accent',
  /** When the user accepted Kharcha's own SMS disclosure (before Android's prompt). */
  smsDisclosureAt: 'sms_disclosure_at',
  /** When the user turned on app-notification tracking after reading how it works. */
  notificationDisclosureAt: 'notification_disclosure_at',
  /** '1' while amounts are hidden across the app (Activity still shows them). */
  hideAmounts: 'hide_amounts',
  /** Id of the savings goal the home screen widget shows. */
  widgetGoal: 'widget_goal',
} as const;

export async function getSetting(ctx: EngineContext, key: string): Promise<string | null> {
  return repos(ctx.db).settings.get(key);
}

export async function setSetting(ctx: EngineContext, key: string, value: string): Promise<void> {
  await inTx(ctx, (r) => r.settings.set(key, value, ctx.now()));
}
