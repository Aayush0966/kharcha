import type { EngineContext } from '../../engine/context';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { bankAndWallet } from '../../test-support/seed';
import { addSharedReceipt, sharedReceiptExists } from '../ledger';

const NOW = Date.UTC(2026, 11, 22, 6);

async function setup(): Promise<EngineContext> {
  const db = NodeSqliteDriver.open();
  await migrate(db);
  let n = 0;
  return { db, newId: () => `t-${++n}`, now: () => NOW };
}

test('a shared receipt saves once; the same reference code is a duplicate', async () => {
  const ctx = await setup();
  const { wallet } = await bankAndWallet(ctx);
  const entry = {
    accountId: wallet.id,
    amountMinor: 5_000,
    occurredAt: NOW,
    categoryId: 'mobile_internet',
    counterparty: 'Ncell Topup',
    note: 'eSewa receipt · Ref 1YDQDHI',
    reference: '1YDQDHI',
    provider: 'esewa',
  };

  expect(await sharedReceiptExists(ctx, '1YDQDHI')).toBe(false);
  const first = await addSharedReceipt(ctx, entry);
  expect(first.status).toBe('saved');
  expect(await sharedReceiptExists(ctx, '1ydqdhi')).toBe(true);

  const second = await addSharedReceipt(ctx, entry);
  expect(second.status).toBe('duplicate');

  const transactions = await repos(ctx.db).transactions.find({ accountId: wallet.id });
  expect(transactions).toHaveLength(1);
  expect(transactions[0]).toMatchObject({
    direction: 'debit',
    flow: 'expense',
    amountMinor: 5_000,
    counterparty: 'Ncell Topup',
    categoryId: 'mobile_internet',
  });
});

test('a receipt without a reference code still saves as an expense', async () => {
  const ctx = await setup();
  const { wallet } = await bankAndWallet(ctx);
  const result = await addSharedReceipt(ctx, {
    accountId: wallet.id,
    amountMinor: 20_000,
    occurredAt: NOW,
    counterparty: 'Example Shop',
    reference: null,
    provider: 'khalti',
  });
  expect(result.status).toBe('saved');
  expect(await sharedReceiptExists(ctx, null)).toBe(false);
});
