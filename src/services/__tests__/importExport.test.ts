import { ingestEvent } from '../../engine/ingest';
import { bankAndWallet } from '../../test-support/seed';
import { DAY, parseLocalDate, startOfDayNpt } from '../../domain/time';
import type { EngineContext } from '../../engine/context';
import { parseStatementCsv, rowsFromCsv, type ImportRow } from '../../import/statement';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { accountBalance, createAccount, resolveWaitingMessages } from '../ledger';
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
  expect(await commitStatement(ctx, bank.id, rows, [true], plan, 'bank.pdf')).toEqual({ count: 0, saved: 1, skippedDuplicates: 0, openingsApplied: 0 });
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

test('boss-shaped export imports in one file: accounts created, fee pair linked, balances restored, reimport duplicates skipped', async () => {
  const header = 'Date,Account,Direction,Amount,Flow,Category,Counterparty,Note,Source,Opening Balance,Closing Balance,Opening Date';
  const lines = [header];
  const opening: Record<string, string> = {
    'Global IME Bank': '1000.00', 'Laxmi Sunrise Bank': '50000.00', eSewa: '0.00', Khalti: '2000.00',
  };
  const push = (date: string, account: string, direction: string, amount: string, flow: string, category: string, counterparty: string, source = 'manual') =>
    lines.push([date, account, direction, amount, flow, category, counterparty, 'note', source, opening[account], '0.00', ''].join(','));
  // Global IME: 29 rows (28 payments + the fee-pair credit leg).
  for (let i = 0; i < 28; i++) {
    push(`2026-12-${String(1 + (i % 18)).padStart(2, '0')} 12:00`, 'Global IME Bank',
      i % 7 === 0 ? 'credit' : 'debit', `${100 + i}.00`, i % 7 === 0 ? 'income' : 'expense',
      i % 7 === 0 ? 'Other income' : 'Groceries', `PAYEE-${i}`);
  }
  push('2026-12-07 12:00', 'Global IME Bank', 'credit', '14649.00', 'internal_transfer', 'Transfer between my accounts', 'FPS:IBFT:2103218316:6100:G LXBLNPKA-25717');
  // Laxmi Sunrise: 8 rows (6 payments + fee-pair debit + wallet debit).
  for (let i = 0; i < 6; i++) {
    push(`2026-12-0${i + 1} 12:00`, 'Laxmi Sunrise Bank', 'debit', `${200 + i}.00`, 'expense', 'Misc', `LAXMI-${i}`);
  }
  push('2026-12-07 14:36', 'Laxmi Sunrise Bank', 'debit', '14659.00', 'internal_transfer', 'Transfer between my accounts', 'IBFT/257174997/GLBBN');
  push('2026-12-09 18:45', 'Laxmi Sunrise Bank', 'debit', '900.00', 'internal_transfer', 'Transfer between my accounts', 'ESEWA');
  // eSewa: 3 internal legs. Khalti: 3 internal legs.
  push('2026-12-09 18:45', 'eSewa', 'credit', '900.00', 'internal_transfer', 'Transfer between my accounts', '', 'inferred');
  push('2026-12-16 12:00', 'eSewa', 'credit', '1000.00', 'internal_transfer', 'Transfer between my accounts', '', 'inferred');
  push('2026-12-17 12:00', 'eSewa', 'debit', '1000.00', 'internal_transfer', 'Transfer between my accounts', '', 'inferred');
  push('2026-12-12 12:00', 'Khalti', 'credit', '200.00', 'internal_transfer', 'Transfer between my accounts', '', 'inferred');
  push('2026-12-16 12:00', 'Khalti', 'credit', '1500.00', 'internal_transfer', 'Transfer between my accounts', '', 'inferred');
  push('2026-12-17 12:00', 'Khalti', 'credit', '1500.00', 'internal_transfer', 'Transfer between my accounts', '', 'inferred');

  const parsed = parseStatementCsv(lines.join('\n'));
  expect(parsed.rows).toHaveLength(43);
  expect(parsed.skipped).toBe(0);

  const { ctx, accountId } = await setup();
  const include = parsed.rows.map(() => true);
  const first = await commitStatement(ctx, accountId, parsed.rows, include, new Map(), 'kharcha.csv', undefined, undefined, parsed.accounts);
  expect(first).toMatchObject({ count: 43, skippedDuplicates: 0, openingsApplied: 3 });

  const r = repos(ctx.db);
  const accounts = await r.accounts.listAll();
  const byName = new Map(accounts.map((a) => [a.name, a]));
  for (const name of Object.keys(opening)) expect(byName.has(name)).toBe(true);
  const txs = await r.transactions.find({});
  expect(txs).toHaveLength(43);
  // Categories and remarks survive.
  expect(txs.some((t) => t.counterparty === 'PAYEE-1')).toBe(true);
  const categories = await r.categories.list();
  const groceries = categories.find((c) => c.name === 'Groceries');
  expect(txs.filter((t) => t.categoryId === groceries?.id).length).toBeGreaterThan(0);
  // Fee pair is one linked transfer with Rs 10 fee.
  const pair = txs.filter((t) => t.amountMinor === 1465900 || t.amountMinor === 1464900);
  expect(pair).toHaveLength(2);
  expect(pair[0]!.transferId).toBeTruthy();
  expect(pair[0]!.transferId).toBe(pair[1]!.transferId);
  expect(await r.transfers.get(pair[0]!.transferId!)).toMatchObject({ amountMinor: 1464900, feeMinor: 1000 });
  // Opening balances restored (eSewa opening was zero, so not counted).
  expect(byName.get('Laxmi Sunrise Bank')?.openingBalanceMinor).toBe(5000000);
  expect(byName.get('Global IME Bank')?.openingBalanceMinor).toBe(100000);
  const balancesBefore = new Map<string, number>();
  for (const name of Object.keys(opening)) {
    balancesBefore.set(name, await accountBalance(ctx, byName.get(name)!.id));
  }

  // Reimport over existing data: everything is a duplicate, nothing added.
  const matches = await matchStatement(ctx, accountId, parsed.rows);
  const second = await commitStatement(ctx, accountId, parsed.rows, include, matches, 'kharcha.csv', undefined, undefined, parsed.accounts);
  expect(second).toMatchObject({ count: 0, skippedDuplicates: 43, openingsApplied: 0 });
  expect(await r.transactions.find({})).toHaveLength(43);

  // Export again and restore into a fresh phone: balances match.
  const { csv } = await exportCsv(ctx);
  const reparsed = parseStatementCsv(csv);
  const fresh = await setup();
  const restored = await commitStatement(fresh.ctx, fresh.accountId, reparsed.rows,
    reparsed.rows.map(() => true), new Map(), 'kharcha.csv', undefined, undefined, reparsed.accounts);
  expect(restored).toMatchObject({ count: 43 });
  const freshAccounts = new Map((await repos(fresh.ctx.db).accounts.listAll()).map((a) => [a.name, a]));
  for (const name of Object.keys(opening)) {
    expect(await accountBalance(fresh.ctx, freshAccounts.get(name)!.id)).toBe(balancesBefore.get(name));
  }
  await ctx.db.close();
  await fresh.ctx.db.close();
});


test('import with counterparty longer than 60 chars truncates and keeps full text in note', async () => {
  const { ctx, accountId } = await setup();
  const long = 'Scan and Pay to BHATBHATENI SUPERMARKET AND DEPARTMENTAL STORE PRIVATE LIMITED DHARAN';
  expect(long.length).toBeGreaterThan(60);
  await importRows(ctx, accountId, [row('2026-12-17', 93500, 'debit', long)], 'all.csv');
  const txs = await repos(ctx.db).transactions.find({ accountId });
  expect(txs).toHaveLength(1);
  expect(txs[0]!.counterparty!.length).toBeLessThanOrEqual(60);
  expect(txs[0]!.note).toContain(long);
});


test('cleanup removes inferred duplicate legs and links explicit fee pair', async () => {
  const { ctx } = await setup();
  const global = await createAccount(ctx, { name: 'Global IME Bank', kind: 'bank_account', institutionId: 'gibl' });
  const laxmi = await createAccount(ctx, { name: 'Laxmi Sunrise Bank', kind: 'bank_account', institutionId: 'laxmi-sunrise' });
  const r = repos(ctx.db);
  const at = parseLocalDate('2026-12-07')!;
  const base = { currency: 'NPR' as const, flow: 'internal_transfer' as const, kind: 'bank_transfer' as const,
    categoryId: null, merchantId: null, note: null, confidence: 'confirmed' as const,
    linkedTransactionId: null, deleted: false, createdAt: at, updatedAt: at };
  // Explicit legs, each wrongly linked to an inferred mirror (boss export shape).
  await r.transactions.insert({ ...base, id: 'exp-debit', accountId: laxmi.id, direction: 'debit', amountMinor: 1465900 as never,
    occurredAt: at + 14 * 3600000, counterparty: 'IBFT/257174997/GLBBN', source: 'manual', transferId: null });
  await r.transactions.insert({ ...base, id: 'inf-credit', accountId: global.id, direction: 'credit', amountMinor: 1465900 as never,
    occurredAt: at + 14 * 3600000, counterparty: null, source: 'inferred', transferId: null });
  await r.transactions.insert({ ...base, id: 'exp-credit', accountId: global.id, direction: 'credit', amountMinor: 1464900 as never,
    occurredAt: at + 12 * 3600000, counterparty: 'FPS:IBFT:2103218316:LXBLNPKA', source: 'manual', transferId: null });
  await r.transactions.insert({ ...base, id: 'inf-debit', accountId: laxmi.id, direction: 'debit', amountMinor: 1464900 as never,
    occurredAt: at + 12 * 3600000, counterparty: null, source: 'inferred', transferId: null });
  await r.transfers.insert({ id: 'tr1', fromAccountId: laxmi.id, toAccountId: global.id,
    debitTransactionId: 'exp-debit', creditTransactionId: 'inf-credit', amountMinor: 1465900 as never, feeMinor: 0 as never,
    status: 'inferred_counterpart', createdAt: at });
  await r.transfers.insert({ id: 'tr2', fromAccountId: laxmi.id, toAccountId: global.id,
    debitTransactionId: 'inf-debit', creditTransactionId: 'exp-credit', amountMinor: 1464900 as never, feeMinor: 0 as never,
    status: 'inferred_counterpart', createdAt: at });
  for (const [id,tr] of [['exp-debit','tr1'],['inf-credit','tr1'],['exp-credit','tr2'],['inf-debit','tr2']] as const) {
    await r.transactions.update(id, { transferId: tr }, at);
  }
  await resolveWaitingMessages(ctx);
  const txs = await r.transactions.find({});
  expect(txs.map(t => t.id).sort()).toEqual(['exp-credit', 'exp-debit']);
  expect(txs[0]!.transferId).toBe(txs[1]!.transferId);
  expect(await r.transfers.get(txs[0]!.transferId!)).toMatchObject({ amountMinor: 1464900, feeMinor: 1000 });
  expect(await accountBalance(ctx, laxmi.id)).toBe(-1465900);
  expect(await accountBalance(ctx, global.id)).toBe(1464900);
  await ctx.db.close();
});
