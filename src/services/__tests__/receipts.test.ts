import type { Account } from '../../domain/models';
import type { EngineContext } from '../../engine/context';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { bankAndWallet, ingest } from '../../test-support/seed';
import { minor } from '../../domain/money';
import { addExpense, deleteTransaction } from '../ledger';
import { addPhone } from '../manage';
import { prepareReceipt, saveReceipt, type PreparedReceipt, type ReceiptChoice } from '../receipts';

const PAID_AT = Date.UTC(2026, 11, 20, 8, 20); // 14:05 in Nepal
const MIN = 60_000;

const RECEIPT = [
  'Send Money',
  'Reference Code :   0X1ABC2 Date :   2026-12-20 02:05 PM NPT',
  'Amount :   100.00 Channel :   App',
  'Status :   COMPLETE',
  'Receiver Name :   Example Receiver',
  'Payment Method :   eSewa Wallet',
  'Receiver Esewa Id :   9800000001',
  'Remarks :   Food',
  'Initiator Name :   Example Sender',
].join('\n');

let ctx: EngineContext;
let wallet: Account;

beforeEach(async () => {
  const db = NodeSqliteDriver.open();
  await migrate(db);
  let n = 0;
  ctx = {
    db, newId: () => `t-${++n}`, now: () => PAID_AT + 60 * MIN,
    fingerprintPhone: async (phone) => phone.repeat(7).slice(0, 64).replace(/\D/g, '0'),
  };
  wallet = (await bankAndWallet(ctx)).wallet;
});

const ownNumber = async (phone: string) =>
  addPhone(ctx, { label: 'SIM', carrier: 'ntc', simSlot: 1, numberHint: phone.slice(-4), numberFingerprint: await ctx.fingerprintPhone!(phone) });
const prepare = (text = RECEIPT) => prepareReceipt(ctx, 'pdf', text, [wallet]);
const choice = (p: PreparedReceipt, change: Partial<ReceiptChoice> = {}): ReceiptChoice => ({
  sourceId: p.sourceId, receipt: p.receipt!, direction: p.direction ?? 'debit', accountId: p.accountId!,
  counterparty: p.counterparty || null, categoryId: p.categoryId, ...change,
});
const payments = () => repos(ctx.db).transactions.find({ accountId: wallet.id });
const alert = (receivedAt: number, counterparty: string | null = null) =>
  ingest(ctx, { sender: 'TEST-ESEWA', receivedAt, kind: 'payment', direction: 'debit', amountMinor: minor(10_000), counterparty });
const outcome = async () =>
  (await ctx.db.all<{ outcome: string; transaction_id: string | null }>('SELECT outcome, transaction_id FROM receipt_sources'));

test('money received is saved as income, never as spending', async () => {
  await ownNumber('9800000001');
  const p = await prepare();
  expect(p).toMatchObject({ direction: 'credit', counterparty: 'Example Sender', auto: true });
  expect((await saveReceipt(ctx, choice(p))).status).toBe('saved');
  expect(await payments()).toEqual([expect.objectContaining({
    direction: 'credit', flow: 'income', amountMinor: 10_000, occurredAt: PAID_AT, counterparty: 'Example Sender',
    note: 'Food · Ref 0X1ABC2',
  })]);
});

test('without a saved number the user is asked, and someone else’s number is not theirs', async () => {
  expect(await prepare()).toMatchObject({ direction: null, auto: false });
  await ownNumber('9811110001'); // Same last four digits.
  expect(await prepare()).toMatchObject({ direction: null, auto: false });
});

test('the same receipt is saved once, and again only after the payment is deleted', async () => {
  const p = await prepare();
  const first = await saveReceipt(ctx, choice(p));
  expect((await prepare()).duplicate).toBe(true);
  expect((await saveReceipt(ctx, choice(p))).status).toBe('duplicate');
  expect(await payments()).toHaveLength(1);
  if (first.status === 'ask') throw new Error('unexpected');
  await deleteTransaction(ctx, first.transactionId!);
  expect((await prepare()).duplicate).toBe(false);
  expect((await saveReceipt(ctx, choice(p))).status).toBe('saved');
});

test('a payment an alert already recorded is completed, not counted twice', async () => {
  await alert(PAID_AT + MIN);
  const p = await prepare();
  const c = choice(p, { counterparty: 'Example Receiver', categoryId: 'food_dining' });
  expect((await saveReceipt(ctx, c)).status).toBe('merged');
  expect(await payments()).toEqual([expect.objectContaining({
    counterparty: 'Example Receiver', categoryId: 'food_dining', note: 'Food · Ref 0X1ABC2', confidence: 'confirmed',
  })]);
  expect((await outcome())[0]).toMatchObject({ outcome: 'merged' });
});

test('an alert that arrives after the receipt joins it', async () => {
  await saveReceipt(ctx, choice(await prepare()));
  await alert(PAID_AT + MIN);
  expect(await payments()).toHaveLength(1);
});

test('an uncertain match asks; the answer decides', async () => {
  const typed = await addExpense(ctx, { accountId: wallet.id, amountMinor: 10_000, occurredAt: PAID_AT - 120 * MIN, counterparty: 'Lunch' });
  const p = await prepare();
  expect(await saveReceipt(ctx, choice(p))).toMatchObject({ status: 'ask', similar: { id: typed.id } });
  expect(await payments()).toHaveLength(1);

  expect((await saveReceipt(ctx, choice(p, { match: { sameAs: typed.id } }))).status).toBe('merged');
  // What the user typed stays.
  expect(await payments()).toEqual([expect.objectContaining({ id: typed.id, counterparty: 'Lunch' })]);
});

test('two equal alerts close together are never merged silently', async () => {
  await alert(PAID_AT, 'First');
  await alert(PAID_AT + 2 * MIN, 'Second');
  const p = await prepare();
  expect((await saveReceipt(ctx, choice(p))).status).toBe('ask');
  expect((await saveReceipt(ctx, choice(p, { match: 'separate' }))).status).toBe('saved');
  expect(await payments()).toHaveLength(3);
});

test('an alert hours away is a different payment', async () => {
  await alert(PAID_AT - 180 * MIN);
  expect((await saveReceipt(ctx, choice(await prepare()))).status).toBe('saved');
  expect(await payments()).toHaveLength(2);
});

test('failed payments are refused and every receipt keeps its text and outcome', async () => {
  const failed = await prepare(RECEIPT.replace('COMPLETE', 'FAILED'));
  await expect(saveReceipt(ctx, choice(failed))).rejects.toThrow('failed');
  expect(await prepareReceipt(ctx, 'text', 'Thank you', [wallet])).toMatchObject({ receipt: null, auto: false });
  await prepare(RECEIPT.replace('COMPLETE', 'FAILED')); // Shared again: still one copy.
  expect((await outcome()).map((r) => r.outcome)).toEqual(['review', 'unreadable']);
});
