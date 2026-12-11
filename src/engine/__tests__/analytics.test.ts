import { CATEGORY } from '../../domain/categories';
import { monthPeriodNpt, parseLocalDate, shiftMonthNpt } from '../../domain/time';
import { addExpense, addIncome, addTransfer, createAccount, deleteTransaction, setExcluded } from '../../services/ledger';
import { setSetting } from '../../services/manage';
import { migrate } from '../../storage/migrations';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { budgetKey, monthlyReports, readBudget } from '../analytics';
import type { EngineContext } from '../context';

const jan = monthPeriodNpt(parseLocalDate('2027-01-10')!);
let ctx: EngineContext;
beforeEach(async () => {
  const db = NodeSqliteDriver.open();
  let n = 0;
  ctx = { db, newId: () => `id-${++n}`, now: () => jan.from };
  await migrate(db);
});
afterEach(async () => { await ctx.db.close(); });

test('six Nepal months cross the new year, include fees and ignore transfers, exclusions and deletions', async () => {
  const cash = await createAccount(ctx, { name: 'Cash', kind: 'cash', institutionId: null });
  const wallet = await createAccount(ctx, { name: 'Wallet', kind: 'wallet', institutionId: 'esewa' });
  const base = { occurredAt: jan.from, accountId: cash.id };
  await addIncome(ctx, { ...base, amountMinor: 450_000 });
  await addExpense(ctx, { ...base, amountMinor: 80_050, categoryId: CATEGORY.food });
  await addTransfer(ctx, { fromAccountId: cash.id, toAccountId: wallet.id, occurredAt: jan.from, amountMinor: 500_000, feeMinor: 250 });
  await addExpense(ctx, { ...base, occurredAt: jan.from - 1, amountMinor: 20_000 });
  await addExpense(ctx, { ...base, occurredAt: jan.to, amountMinor: 10_000 });
  const removed = await addIncome(ctx, { ...base, amountMinor: 5_000 });
  await deleteTransaction(ctx, removed.id);
  const excluded = await addExpense(ctx, { ...base, amountMinor: 4_000 });
  await setExcluded(ctx, excluded.id, true);
  const bankReports = await monthlyReports(ctx, jan, cash.id);
  expect(bankReports[5]).toMatchObject({ income: 450_000, spending: { totalMinor: 80_300, transferFeesMinor: 250 } });
  const walletReports = await monthlyReports(ctx, jan, wallet.id);
  expect(walletReports[5]).toMatchObject({ income: 0, spending: { totalMinor: 0 }, net: 0 });
  const reports = await monthlyReports(ctx, jan);
  expect(reports).toHaveLength(6);
  expect(reports[0]).toMatchObject({ period: shiftMonthNpt(jan.from, -5), income: 0, net: 0 });
  expect(reports[4]).toMatchObject({ net: -20_000 });
  expect(reports[5]).toMatchObject({ period: jan, income: 450_000, spending: { totalMinor: 80_300, transferFeesMinor: 250 }, net: 369_700 });
});

test('budgets are isolated by month, can be cleared and ignore invalid values', async () => {
  const key = budgetKey(jan);
  await setSetting(ctx, key, '1234567');
  expect(await readBudget(ctx, jan)).toBe(1234567);
  expect(await readBudget(ctx, shiftMonthNpt(jan.from, -1))).toBeNull();
  for (const amount of ['0', '-1', 'abc', '1.23']) {
    await setSetting(ctx, key, amount);
    expect(await readBudget(ctx, jan)).toBeNull();
  }
});
