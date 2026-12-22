import { minor } from '../../domain/money';
import { MINUTE } from '../../domain/time';
import { markAsTransfer, unlinkTransfer } from '../../services/ledger';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { bankAndWallet, ingest } from '../../test-support/seed';
import type { EngineContext } from '../context';
import { ownAccountNamed } from '../links';

const at = Date.UTC(2026, 0, 15, 12);
let ctx: EngineContext;
beforeEach(async () => {
  let id = 0;
  ctx = { db: NodeSqliteDriver.open(), now: () => at, newId: () => `w-${++id}` };
  await migrate(ctx.db);
  await bankAndWallet(ctx);
});
afterEach(async () => ctx.db.close());

const received = (counterparty: string) => ingest(ctx, {
  sender: 'TEST-ESEWA', receivedAt: at, kind: 'credit', direction: 'credit', amountMinor: minor(100_000), counterparty,
});
const debited = (amount: number, counterparty = 'eSewa') => ingest(ctx, {
  sender: 'TEST-GIBL', receivedAt: at + 5 * MINUTE, kind: 'payment', direction: 'debit', amountMinor: minor(amount), counterparty,
});
const live = async () => (await repos(ctx.db).transactions.find({})).filter((t) => !t.deleted);

test('money from the bank itself is the user loading their wallet, not income', async () => {
  expect(await received('GLOBAL IME BANK LTD')).toMatchObject({ status: 'linked', flow: 'internal_transfer' });
  expect(await repos(ctx.db).reviews.listOpen()).toEqual([expect.objectContaining({
    kind: 'inferred_transfer', message: expect.stringMatching(/^Treated Rs 1,000 as a transfer from your /),
  })]);
  expect((await live()).filter((t) => t.flow === 'income')).toEqual([]);
});

test("the bank's own message then completes it, with or without a small fee", async () => {
  await received('GLOBAL IME BANK LTD');
  expect(await debited(101_000)).toMatchObject({ flow: 'internal_transfer', mergedWith: 'inferred' });
  const all = await live();
  expect(all.map((t) => t.amountMinor).sort()).toEqual([100_000, 101_000]);
  expect(await repos(ctx.db).transfers.get(all[0]!.transferId!)).toMatchObject({ status: 'matched', feeMinor: 1_000 });
  expect(await repos(ctx.db).reviews.listOpen()).toEqual([]);
});

test('an unrelated bank payment of nearly the same amount is not taken for the fee', async () => {
  await received('GLOBAL IME BANK LTD');
  expect(await debited(101_000, 'Demo Shop')).toMatchObject({ flow: 'expense', mergedWith: null });
});

test('undoing it brings the income back', async () => {
  await received('GLOBAL IME BANK LTD');
  const [credit] = (await live()).filter((t) => t.direction === 'credit');
  await unlinkTransfer(ctx, credit!.transferId!);
  expect(await live()).toEqual([expect.objectContaining({ flow: 'income', direction: 'credit' })]);
});

test('someone who only mentions the bank is asked about, with the account to answer with', async () => {
  const result = await received('Demo Person Global IME');
  expect(result).toMatchObject({ flow: 'income' });
  const [question] = await repos(ctx.db).reviews.listOpen();
  expect(question).toMatchObject({ kind: 'unmatched_transfer' });
  const r = repos(ctx.db);
  const named = await ownAccountNamed(r, (await r.transactions.get(question!.transactionId!))!);
  expect(named?.account).toMatchObject({ institutionId: 'gibl' });
  await markAsTransfer(ctx, question!.transactionId!, named!.account.id);
  expect(await repos(ctx.db).reviews.listOpen()).toEqual([]);
  expect((await live()).every((t) => t.flow === 'internal_transfer')).toBe(true);
});
