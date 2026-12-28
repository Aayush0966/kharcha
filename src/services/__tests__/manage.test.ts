import { minor } from '../../domain/money';
import { monthPeriodNpt } from '../../domain/time';
import { spendingWithCertainty } from '../../engine/certainty';
import type { EngineContext } from '../../engine/context';
import { spendingForPeriod } from '../../engine/spending';
import { loadLearningData } from '../rawCaptureExport';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { bankAndWallet, ingest } from '../../test-support/seed';
import { addExpense, addTransfer, correctDirection, LedgerError } from '../ledger';
import {
  addPhone,
  confirmTransaction,
  correctAmount,
  getSetting,
  linkPhone,
  linkRefund,
  separateDuplicate,
  setAccountArchived,
  setSetting,
  updateAccount,
} from '../manage';

const NOW = Date.UTC(2026, 10, 15, 6);
const period = monthPeriodNpt(NOW);

async function setup(): Promise<EngineContext> {
  const db = NodeSqliteDriver.open();
  await migrate(db);
  let n = 0;
  return { db, newId: () => `t-${++n}`, now: () => NOW };
}

describe('migration v3', () => {
  test('creates phone, link and settings tables with constraints', async () => {
    const ctx = await setup();
    await expect(
      ctx.db.run("INSERT INTO phone_numbers (id, label, carrier, number_hint, created_at) VALUES ('p', 'x', 'ntc', '9841234567', 1)"),
    ).rejects.toThrow();
    await setSetting(ctx, 'appearance', 'dark');
    await setSetting(ctx, 'appearance', 'light');
    expect(await getSetting(ctx, 'appearance')).toBe('light');
  });
});

describe('amount corrections', () => {
  test('corrects a plain expense and logs the correction', async () => {
    const ctx = await setup();
    const { wallet } = await bankAndWallet(ctx);
    const tx = await addExpense(ctx, { accountId: wallet.id, amountMinor: 90_000, occurredAt: NOW, counterparty: 'Shop' });
    await correctAmount(ctx, tx.id, 80_000);
    expect((await repos(ctx.db).transactions.get(tx.id))?.amountMinor).toBe(80_000);
    expect((await spendingForPeriod(ctx.db, period)).totalMinor).toBe(80_000);
    expect(await repos(ctx.db).insights.correctionCount(tx.id)).toBe(1);
  });

  test('moves both transfer legs together and keeps the fee', async () => {
    const ctx = await setup();
    const { bank, wallet } = await bankAndWallet(ctx);
    const { debit, credit } = await addTransfer(ctx, { fromAccountId: bank.id, toAccountId: wallet.id, amountMinor: 500_000, feeMinor: 1_000, occurredAt: NOW });
    await correctAmount(ctx, credit.id, 400_000);
    const r = repos(ctx.db);
    expect((await r.transactions.get(credit.id))?.amountMinor).toBe(400_000);
    expect((await r.transactions.get(debit.id))?.amountMinor).toBe(401_000);
    expect(await r.transfers.get(debit.transferId!)).toMatchObject({ amountMinor: 400_000, feeMinor: 1_000 });
    // Only the fee is spending.
    expect((await spendingForPeriod(ctx.db, period)).totalMinor).toBe(1_000);
  });

  test('rejects zero and amounts smaller than a transfer fee', async () => {
    const ctx = await setup();
    const { bank, wallet } = await bankAndWallet(ctx);
    const { debit } = await addTransfer(ctx, { fromAccountId: bank.id, toAccountId: wallet.id, amountMinor: 5_000, feeMinor: 1_000, occurredAt: NOW });
    await expect(correctAmount(ctx, debit.id, 0)).rejects.toThrow(LedgerError);
    await expect(correctAmount(ctx, debit.id, 900)).rejects.toThrow(LedgerError);
  });
});

describe('accounts and phones', () => {
  test('updates and archives accounts, validating last digits', async () => {
    const ctx = await setup();
    const { bank } = await bankAndWallet(ctx);
    await updateAccount(ctx, bank.id, { name: 'Salary', numberHint: '4821', openingBalanceMinor: 1_000_00 });
    expect(await repos(ctx.db).accounts.get(bank.id)).toMatchObject({ name: 'Salary', numberHint: '4821', openingBalanceMinor: 100_000 });
    await expect(updateAccount(ctx, bank.id, { numberHint: '9841234567' })).rejects.toThrow('last 2-4 digits');
    await setAccountArchived(ctx, bank.id, true);
    expect((await repos(ctx.db).accounts.listActive()).map((a) => a.id)).not.toContain(bank.id);
  });

  test('stores only the last digits of a phone and rejects full numbers', async () => {
    const ctx = await setup();
    await expect(addPhone(ctx, { label: 'SIM 1', carrier: 'ntc', simSlot: 1, numberHint: '9841234567' })).rejects.toThrow();
    const p = await addPhone(ctx, { label: 'SIM 1', carrier: 'ncell', simSlot: 1, numberHint: '67' });
    expect(p.numberHint).toBe('67');
  });

  test('a confirmed detected SIM retains its routing ID without creating a duplicate', async () => {
    const ctx = await setup();
    const input = { label: 'SIM 2', carrier: 'ncell', simSlot: 2, numberHint: '5678' } as const;
    const sim = await addPhone(ctx, input, 42);
    expect(await repos(ctx.db).phones.bySubscription(42)).toMatchObject({ id: sim.id, numberHint: '5678' });
    await expect(addPhone(ctx, input, 42)).rejects.toThrow('already saved');
    await expect(addPhone(ctx, input, 43)).rejects.toThrow('already saved');
  });

  test('a phone link is never evidence of account ownership', async () => {
    const ctx = await setup();
    const { wallet } = await bankAndWallet(ctx);
    const phone = await addPhone(ctx, { label: 'SIM 2', carrier: 'ntc', simSlot: 2, numberHint: '21' });
    await linkPhone(ctx, { accountId: wallet.id, phoneId: phone.id, relation: 'receives_alerts' }, true);
    // A message from an unconfirmed sender stays unresolved despite the link.
    const result = await ingest(ctx, { sender: 'UNKNOWN-BANK', receivedAt: NOW, kind: 'payment', direction: 'debit', amountMinor: minor(80_000), counterparty: 'Shop' });
    expect(result.status).toBe('unresolved_account');
    expect((await spendingForPeriod(ctx.db, period)).totalMinor).toBe(0);
    await linkPhone(ctx, { accountId: wallet.id, phoneId: phone.id, relation: 'receives_alerts' }, false);
    expect(await repos(ctx.db).phones.links()).toEqual([]);
  });
});

describe('review actions', () => {
  test('linking a refund reduces the purchase and closes the review', async () => {
    const ctx = await setup();
    const { wallet } = await bankAndWallet(ctx);
    const buy = await ingest(ctx, { sender: 'TEST-ESEWA', receivedAt: NOW - 86_400_000, kind: 'payment', direction: 'debit', amountMinor: minor(120_000), counterparty: 'Daraz' });
    const refund = await ingest(ctx, { sender: 'TEST-ESEWA', receivedAt: NOW, kind: 'refund', direction: 'credit', amountMinor: minor(20_000), counterparty: 'Other Seller' });
    if (buy.status !== 'linked' || refund.status !== 'linked') throw new Error('expected linked');
    const r = repos(ctx.db);
    expect((await r.reviews.listOpen()).some((i) => i.kind === 'unlinked_refund')).toBe(true);
    await linkRefund(ctx, refund.transactionId, buy.transactionId);
    await expect(correctDirection(ctx, buy.transactionId, 'credit')).rejects.toThrow('Unlink');
    await expect(correctDirection(ctx, refund.transactionId, 'debit')).rejects.toThrow(LedgerError);
    expect((await r.transactions.get(refund.transactionId))?.linkedTransactionId).toBe(buy.transactionId);
    expect((await r.reviews.listOpen()).some((i) => i.kind === 'unlinked_refund')).toBe(false);
    expect((await spendingForPeriod(ctx.db, period)).totalMinor).toBe(100_000);
    void wallet;
  });

  test('refunds cannot exceed what is left of a purchase', async () => {
    const ctx = await setup();
    const { wallet } = await bankAndWallet(ctx);
    const buy = await addExpense(ctx, { accountId: wallet.id, amountMinor: 10_000, occurredAt: NOW - 1000 });
    const refund = await ingest(ctx, { sender: 'TEST-ESEWA', receivedAt: NOW, kind: 'refund', direction: 'credit', amountMinor: minor(20_000), counterparty: 'X' });
    if (refund.status !== 'linked') throw new Error('expected linked');
    await expect(linkRefund(ctx, refund.transactionId, buy.id)).rejects.toThrow('larger');
  });

  test('separating a duplicate records the second message through the engine', async () => {
    const ctx = await setup();
    await bankAndWallet(ctx);
    const same = {
      sender: 'TEST-ESEWA',
      kind: 'payment' as const,
      direction: 'debit' as const,
      amountMinor: minor(30_000),
      counterparty: 'Tea shop',
      contentFingerprint: 'f'.repeat(64),
    };
    await ingest(ctx, { ...same, receivedAt: NOW });
    const dup = await ingest(ctx, { ...same, receivedAt: NOW + 30_000 });
    const r = repos(ctx.db);
    const review = (await r.reviews.listOpen()).find((i) => i.kind === 'possible_duplicate');
    expect(dup.status).toBe('duplicate');
    expect(review).toBeDefined();
    expect((await spendingForPeriod(ctx.db, period)).totalMinor).toBe(30_000);
    await separateDuplicate(ctx, review!.id);
    expect((await spendingForPeriod(ctx.db, period)).totalMinor).toBe(60_000);
    expect((await r.reviews.listOpen()).some((i) => i.kind === 'possible_duplicate')).toBe(false);
    await expect(separateDuplicate(ctx, review!.id)).rejects.toThrow();
  });

  test('confirming a hard-to-read transaction moves it from unconfirmed to confirmed', async () => {
    const ctx = await setup();
    await bankAndWallet(ctx);
    const res = await ingest(ctx, { sender: 'TEST-ESEWA', receivedAt: NOW, kind: 'payment', direction: 'debit', amountMinor: minor(45_000), counterparty: 'Pharmacy', confidence: 40 });
    if (res.status !== 'linked') throw new Error('expected linked');
    let s = await spendingWithCertainty(ctx.db, period);
    expect(s).toMatchObject({ unconfirmedMinor: 45_000, confirmedMinor: 0, unconfirmedCount: 1 });
    await confirmTransaction(ctx, res.transactionId);
    s = await spendingWithCertainty(ctx.db, period);
    expect(s).toMatchObject({ unconfirmedMinor: 0, confirmedMinor: 45_000, unconfirmedCount: 0 });
    expect((await repos(ctx.db).reviews.listOpen()).filter((i) => i.kind === 'low_confidence')).toEqual([]);
  });
});

describe('activity queries', () => {
  test('search escapes LIKE wildcards and filters by category and merchant', async () => {
    const ctx = await setup();
    const { wallet } = await bankAndWallet(ctx);
    await addExpense(ctx, { accountId: wallet.id, amountMinor: 100, occurredAt: NOW, counterparty: '100% Momo' });
    await addExpense(ctx, { accountId: wallet.id, amountMinor: 200, occurredAt: NOW, counterparty: 'Bhatbhateni', categoryId: 'groceries' });
    const r = repos(ctx.db);
    expect((await r.transactions.find({ search: '%' })).map((t) => t.counterparty)).toEqual(['100% Momo']);
    expect((await r.transactions.find({ search: 'bhat' })).map((t) => t.counterparty)).toEqual(['Bhatbhateni']);
    expect((await r.transactions.find({ categoryId: 'groceries' })).length).toBe(1);
  });
});

test('a direction correction updates spending and the alert export, but never changes a transfer leg', async () => {
  const ctx = await setup();
  const { bank, wallet } = await bankAndWallet(ctx);
  const result = await ingest(ctx, { sender: 'TEST-ESEWA', receivedAt: NOW, kind: 'payment', direction: 'debit', amountMinor: minor(25000), counterparty: 'Demo Store' });
  if (result.status !== 'linked') throw new Error(result.status);
  expect((await spendingForPeriod(ctx.db, period)).totalMinor).toBe(25000);
  await correctDirection(ctx, result.transactionId, 'credit');
  expect((await spendingForPeriod(ctx.db, period)).totalMinor).toBe(0);
  expect((await loadLearningData(ctx.db)).corrections).toMatchObject([{ field: 'direction', previous: 'debit', corrected: 'credit' }]);
  const { debit } = await addTransfer(ctx, { fromAccountId: bank.id, toAccountId: wallet.id, amountMinor: 5000, occurredAt: NOW });
  await expect(correctDirection(ctx, debit.id, 'credit')).rejects.toThrow(LedgerError);
  expect(await repos(ctx.db).transactions.get(debit.id)).toMatchObject({ direction: 'debit', flow: 'internal_transfer' });
});
