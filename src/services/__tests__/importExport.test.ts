import { parseLocalDate } from '../../domain/time';
import type { EngineContext } from '../../engine/context';
import { rowsFromCsv, type ImportRow } from '../../import/statement';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { createAccount } from '../ledger';
import { exportCsv, findAlreadyRecorded, importRows } from '../importExport';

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

test('import saves expenses and income; a second import finds them recorded, one row per transaction', async () => {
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
  const again = await findAlreadyRecorded(ctx, accountId, [row('2026-12-02', 80_000, 'debit'), row('2026-12-02', 80_000, 'debit')]);
  expect([...again]).toEqual([0]);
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
