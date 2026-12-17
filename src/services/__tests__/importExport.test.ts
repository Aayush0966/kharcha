import { ingestEvent } from '../../engine/ingest';
import { bankAndWallet } from '../../test-support/seed';
import { DAY, parseLocalDate, startOfDayNpt } from '../../domain/time';
import type { EngineContext } from '../../engine/context';
import { rowsFromCsv, type ImportRow } from '../../import/statement';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { accountBalance, createAccount } from '../ledger';
import { commitStatement, exportCsv, matchStatement, importRows } from '../importExport';

const NOW = Date.UTC(2026, 11, 12, 6);

async function setup(): Promise<{ ctx: EngineContext; accountId: string }> {
  const db = NodeSqliteDriver.open();
  await migrate(db);
  let n = 0;
  const ctx: EngineContext = { db, newId: () => `t-${++n}`, now: () => NOW };
  const a = await createAccount(ctx, { name: 'Cash', kind: 'cash', institutionId: null, numberHint: null });
  return { ctx, accountId: a.id };
}

const row = (day: string, amount: number, direction: 'debit' | 'credit', description = 'Shop'): ImportRow => ({
  occurredAt: parseLocalDate(day)!,
  amountMinor: amount,
  direction,
  description,
  uncertain: false,
});

test('import saves expenses and income; identical rows with one recorded payment need review', async () => {
  const { ctx, accountId } = await setup();
  await importRows(ctx, accountId, [row('2026-12-02', 80_000, 'debit'), row('2026-12-03', 5_000_000, 'credit', 'Salary')], 'stmt.pdf');
  const txs = await repos(ctx.db).transactions.find({ accountId });
  expect(txs.map((t) => [t.flow, t.amountMinor, t.note])).toEqual(
    expect.arrayContaining([
      ['expense', 80_000, 'Imported from stmt.pdf'],
      ['income', 5_000_000, 'Imported from stmt.pdf'],
    ]),
  );
  // Two equal payments that day in the file, one already recorded: only one is flagged.
  const again = await matchStatement(ctx, accountId, [row('2026-12-02', 80_000, 'debit'), row('2026-12-02', 80_000, 'debit')]);
  expect([...again.values()]).toEqual([{ kind: 'review' }, { kind: 'review' }]);
});

test('export round-trips through the CSV importer', async () => {
  const { ctx, accountId } = await setup();
  await importRows(ctx, accountId, [row('2026-12-02', 80_050, 'debit', '=cmd, "quoted"')], 'a.csv');
  const { csv, count } = await exportCsv(ctx);
  expect(count).toBe(1);
  expect(csv).toContain(`"'=cmd, ""quoted"""`);
  const back = rowsFromCsv(csv);
  expect(back).toEqual([expect.objectContaining({ amountMinor: 80_050, direction: 'debit', occurredAt: parseLocalDate('2026-12-02') })]);
});

test('scoped CSV excludes other accounts and months and keeps category, notes and time', async () => {
  const { ctx, accountId } = await setup();
  const other = await createAccount(ctx, { name: 'Wallet', kind: 'wallet', institutionId: 'esewa' });
  const period = { from: NOW, to: NOW + 3600000 };
  const payment = { ...row('2026-12-12', 150025, 'debit', 'Cafe'), occurredAt: NOW, category: 'Groceries', note: 'Food, tea' };
  await importRows(ctx, accountId, [payment, { ...payment, occurredAt: period.to }], 'shop.csv');
  await importRows(ctx, other.id, [payment], 'wallet.csv');
  const result = await exportCsv(ctx, { accountId, period });
  expect(result.count).toBe(1);
  expect(rowsFromCsv(result.csv)).toMatchObject([payment]);
  await ctx.db.close();
});

test('a dated opening balance is not income, excludes earlier activity from the balance and is not overwritten', async () => {
  const { ctx, accountId } = await setup();
  const at = startOfDayNpt(parseLocalDate('2026-12-01')!);
  await importRows(ctx, accountId, [row('2026-11-30', 200000, 'credit')], 'nov.pdf');
  await importRows(ctx, accountId, [row('2026-12-02', 1300000, 'credit')], 'dec.pdf', { at, amountMinor: 200000 });
  expect(await accountBalance(ctx, accountId)).toBe(1500000);
  expect(await repos(ctx.db).transactions.find({ accountId })).toHaveLength(2);
  await expect(importRows(ctx, accountId, [row('2026-12-03', 100, 'debit')], 'dec.pdf', { at, amountMinor: 1 })).rejects.toThrow('already has an opening balance');
  expect(await repos(ctx.db).transactions.find({ accountId })).toHaveLength(2);
  expect(await accountBalance(ctx, accountId)).toBe(1500000);
  await ctx.db.close();
});

test('importing a dated balance does not overwrite the account’s manual opening balance', async () => {
  const { ctx } = await setup();
  const account = await createAccount(ctx, { name: 'Bank', kind: 'bank_account', institutionId: null, openingBalanceMinor: 200 });
  await expect(importRows(ctx, account.id, [], 'dec.pdf', { at: NOW - 1000, amountMinor: 100 })).rejects.toThrow('already has an opening balance');
  expect(await accountBalance(ctx, account.id)).toBe(200);
  await ctx.db.close();
});

const alert = {
  schemaVersion: 2, parserVersion: 'test', templateId: 'generic.wallet_load', templateVersion: 1,
  contentFingerprint: 'd'.repeat(64), receivedAt: NOW, sender: 'TEST-GIBL', kind: 'wallet_load',
  direction: 'debit', amountMinor: 63000, currency: 'NPR', channel: 'wallet', counterparty: 'eSewa',
  recipientPhone: '9800000123', recipientFingerprint: 'e'.repeat(64), reference: 'DEMO-2026/79236',
  referenceTail: '9236', confidence: 95,
};
test('a statement matches a captured SMS by full reference, without adding an entry', async () => {
  const { ctx } = await setup();
  const { bank } = await bankAndWallet(ctx);
  const result = await ingestEvent(ctx, alert);
  if (result.status !== 'linked') throw Error(result.status);
  const r = repos(ctx.db);
  await r.transactions.update(result.transactionId, { note: 'Keep my edit', confidence: 'user_verified' }, NOW);
  const rows = [{ ...row('2026-12-12', 63000, 'debit', 'IBFT/DEMO-2026/79236/ONUS'), occurredAt: NOW + DAY }];
  const plan = await matchStatement(ctx, bank.id, rows);
  expect(plan.get(0)).toEqual({ kind: 'sms', transactionId: result.transactionId, confirmed: false });
  expect(await commitStatement(ctx, bank.id, rows, [true], plan, 'bank.pdf')).toEqual({ count: 0, saved: 1 });
  expect(await r.transactions.find({ accountId: bank.id })).toEqual([expect.objectContaining({ note: 'Keep my edit', statementAt: rows[0]!.occurredAt })]);
  expect(await r.observations.forTransaction(result.transactionId)).toEqual([expect.objectContaining({
    reference: alert.reference, recipientPhone: alert.recipientPhone,
  })]);
  await ctx.db.close();
});

test('statement review does not guess repeated payments, conflicting references or balances, or another bank account', async () => {
  const { ctx, accountId } = await setup();
  const { bank } = await bankAndWallet(ctx);
  const same = row('2026-12-12', 63000, 'debit');
  await ingestEvent(ctx, { ...alert, balanceMinor: 100000 });
  expect((await matchStatement(ctx, accountId, [same])).size).toBe(0);
  expect([...(await matchStatement(ctx, bank.id, [same, same])).values()]).toEqual([{ kind: 'review' }, { kind: 'review' }]);
  expect((await matchStatement(ctx, bank.id, [{ ...same, reference: 'WRONG12345' }])).get(0)).toEqual({ kind: 'review' });
  expect((await matchStatement(ctx, bank.id, [{ ...same, balanceMinor: 200000 }])).get(0)).toEqual({ kind: 'review' });
  expect((await matchStatement(ctx, bank.id, [{ ...same, amountMinor: 64000, reference: alert.reference }])).get(0)).toEqual({ kind: 'review' });
  await ctx.db.close();
});

test('an SMS arriving after preview refreshes selection before any import writes', async () => {
  const { ctx } = await setup();
  const { bank } = await bankAndWallet(ctx);
  const rows = [row('2026-12-12', 63000, 'debit')];
  const original = await matchStatement(ctx, bank.id, rows);
  expect(original.size).toBe(0);
  await ingestEvent(ctx, alert);
  const result = await commitStatement(ctx, bank.id, rows, [true], original, 'bank.pdf',
    { amountMinor: 5000, at: NOW - DAY });
  expect(result).toHaveProperty('fresh');
  expect(await repos(ctx.db).transactions.find({ accountId: bank.id })).toHaveLength(1);
  expect((await repos(ctx.db).accounts.get(bank.id))?.openingBalanceAt).toBeNull();
  await ctx.db.close();
});

test('interbank statement pair with Rs 10 fee links as one transfer, fee counts as spending', async () => {
  const { ctx } = await setup();
  const global = await createAccount(ctx, { name: 'Global IME', kind: 'bank_account', institutionId: 'gibl' });
  const laxmi = await createAccount(ctx, { name: 'Laxmi Sunrise', kind: 'bank_account', institutionId: 'laxmi-sunrise' });
  await importRows(ctx, global.id, [row('2026-12-07', 101_000, 'debit', 'IBFT/257174997/LXBLN/DEMO')], 'global.pdf');
  await importRows(ctx, laxmi.id, [row('2026-12-07', 100_000, 'credit', 'IBFT/257174997/GLBBN/DEMO')], 'laxmi.pdf');
  const r = repos(ctx.db);
  const txs = await r.transactions.find({});
  const pair = txs.filter((t) => t.counterparty?.includes('257174997'));
  expect(pair).toHaveLength(2);
  expect(pair.every((t) => t.flow === 'internal_transfer' && t.transferId)).toBe(true);
  expect(pair[0]!.transferId).toBe(pair[1]!.transferId);
  const transfer = await r.transfers.get(pair[0]!.transferId!);
  expect(transfer).toMatchObject({ amountMinor: 100_000, feeMinor: 1_000 });
  expect(await accountBalance(ctx, global.id)).toBe(-101_000);
  expect(await accountBalance(ctx, laxmi.id)).toBe(100_000);
  await ctx.db.close();
});

test('equal shop debit and unrelated credit without transfer evidence do not link', async () => {
  const { ctx } = await setup();
  const global = await createAccount(ctx, { name: 'Global IME', kind: 'bank_account', institutionId: 'gibl' });
  const laxmi = await createAccount(ctx, { name: 'Laxmi Sunrise', kind: 'bank_account', institutionId: 'laxmi-sunrise' });
  await importRows(ctx, global.id, [row('2026-12-07', 50_000, 'debit', 'Bhatbhateni')], 'global.pdf');
  await importRows(ctx, laxmi.id, [row('2026-12-07', 49_000, 'credit', 'Friend sent money')], 'laxmi.pdf');
  const txs = await repos(ctx.db).transactions.find({});
  expect(txs.filter((t) => t.transferId)).toHaveLength(0);
  await ctx.db.close();
});
