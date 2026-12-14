import { minor } from '../../domain/money';
import { HOUR, MINUTE } from '../../domain/time';
import { assignObservationAccount, createAccount } from '../../services/ledger';
import { addPhone, linkPhone } from '../../services/manage';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { bankAndWallet, ingest } from '../../test-support/seed';
import { spendingWithCertainty } from '../certainty';
import type { EngineContext } from '../context';
import { ingestEvent } from '../ingest';

const start = Date.UTC(2026, 0, 15, 12);
const period = { from: start, to: start + HOUR };
let ctx: EngineContext;

beforeEach(async () => {
  let id = 0;
  ctx = { db: NodeSqliteDriver.open(), now: () => start, newId: () => `qa-${++id}` };
  await migrate(ctx.db);
  await bankAndWallet(ctx);
});

afterEach(async () => ctx.db.close());

test('keeps an uncertain debit out of confirmed spending and reconciles a late matching credit', async () => {
  const debit = await ingest(ctx, {
    sender: 'TEST-GIBL', receivedAt: start, kind: 'transfer_out', direction: 'debit',
    amountMinor: minor(500_000), counterparty: 'eSewa',
  });
  expect(debit).toMatchObject({ status: 'linked', flow: 'expense' });
  expect(await spendingWithCertainty(ctx.db, period)).toMatchObject({
    confirmedMinor: 0, unconfirmedMinor: 500_000, unconfirmedCount: 1,
  });
  expect(await repos(ctx.db).reviews.listOpen()).toEqual([expect.objectContaining({ kind: 'possible_wallet_topup' })]);

  const credit = await ingest(ctx, {
    sender: 'TEST-ESEWA', receivedAt: start + 30 * MINUTE, kind: 'transfer_in', direction: 'credit',
    amountMinor: minor(500_000), counterparty: 'Global IME',
  });
  expect(credit).toMatchObject({ status: 'linked', flow: 'internal_transfer' });
  expect(await spendingWithCertainty(ctx.db, period)).toMatchObject({
    confirmedMinor: 0, unconfirmedMinor: 0, unconfirmedCount: 0,
  });
  expect(await repos(ctx.db).reviews.listOpen()).toEqual([]);
});

test('counts external and merchant payments once and applies refunds and reversals in paisa', async () => {
  const merchant = {
    sender: 'TEST-ESEWA', receivedAt: start, kind: 'payment', direction: 'debit',
    amountMinor: minor(80_025), counterparty: 'Example Shop', contentFingerprint: 'a'.repeat(64),
  } as const;
  await ingest(ctx, merchant);
  expect(await ingest(ctx, merchant)).toEqual({ status: 'replay' });
  expect(await ingest(ctx, { ...merchant, receivedAt: start + MINUTE })).toMatchObject({ status: 'duplicate' });
  await ingest(ctx, {
    sender: 'TEST-GIBL', receivedAt: start + 2 * MINUTE, kind: 'payment', direction: 'debit',
    amountMinor: minor(20_010), counterparty: 'Outside Shop',
  });
  expect(await spendingWithCertainty(ctx.db, period)).toMatchObject({
    confirmedMinor: 100_035, summary: { expenseCount: 2, totalMinor: 100_035 },
  });
  await ingest(ctx, {
    sender: 'TEST-ESEWA', receivedAt: start + 3 * MINUTE, kind: 'refund', direction: 'credit',
    amountMinor: minor(10_005), counterparty: 'Example Shop',
  });
  await ingest(ctx, {
    sender: 'TEST-GIBL', receivedAt: start + 4 * MINUTE, kind: 'reversal', direction: 'credit',
    amountMinor: minor(20_010), counterparty: 'Outside Shop',
  });
  expect(await spendingWithCertainty(ctx.db, period)).toMatchObject({
    confirmedMinor: 70_020, unconfirmedMinor: 0,
    summary: { grossMinor: 100_035, offsetsMinor: 30_015, totalMinor: 70_020, expenseCount: 2 },
  });
});

test('uses a learned SIM only to choose among owned accounts at a confirmed institution', async () => {
  const account = await createAccount(ctx, { name: 'Second Global IME', kind: 'bank_account', institutionId: 'gibl' });
  const phone = await addPhone(ctx, { label: 'Test SIM', carrier: 'other', simSlot: 2, numberHint: null });
  await linkPhone(ctx, { accountId: account.id, phoneId: phone.id, relation: 'receives_alerts' }, true);
  const event = {
    schemaVersion: 1, parserVersion: 'test', templateId: 'test', templateVersion: 1, currency: 'NPR',
    contentFingerprint: 'b'.repeat(64), receivedAt: start, sender: 'TEST-GIBL', kind: 'payment',
    direction: 'debit', amountMinor: 1_075, counterparty: 'Example Shop', confidence: 100,
  };
  const first = await ingestEvent(ctx, event, { subscriptionId: 42 });
  if (first.status !== 'unresolved_account') throw new Error('An unlearned SIM must not choose an account');
  await assignObservationAccount(ctx, first.observationId, account.id, false);

  const next = await ingestEvent(ctx, { ...event, contentFingerprint: 'c'.repeat(64) }, { subscriptionId: 42 });
  if (next.status !== 'linked') throw new Error('Expected the learned SIM to resolve the owned account');
  expect(await repos(ctx.db).transactions.get(next.transactionId)).toMatchObject({ accountId: account.id });
  expect(await ingestEvent(ctx, { ...event, sender: 'UNKNOWN-TEST', contentFingerprint: 'd'.repeat(64) }, {
    subscriptionId: 42,
  })).toMatchObject({ status: 'unresolved_account' });
});

const walletDebit = {
  schemaVersion: 2, parserVersion: '1.1.0', templateId: 'generic.wallet_load', templateVersion: 1,
  contentFingerprint: 'd'.repeat(64), receivedAt: start, sender: 'TEST-GIBL', kind: 'wallet_load',
  direction: 'debit', amountMinor: 63000, currency: 'NPR', channel: 'wallet', counterparty: 'eSewa',
  recipientPhone: '9800000123', recipientFingerprint: 'e'.repeat(64), reference: 'DeMo-2026/79236',
  referenceTail: '9236', confidence: 90,
} as const;

test('full number mismatch beats identical endings, a saved eSewa account and an unrelated later credit', async () => {
  await addPhone(ctx, { label: 'Work', carrier: 'ntc', simSlot: 2, numberHint: '0123', numberFingerprint: 'a'.repeat(64) });
  const debit = await ingestEvent(ctx, walletDebit);
  if (debit.status !== 'linked') throw Error(debit.status);
  expect(debit.flow).toBe('expense');
  await ingest(ctx, {
    sender: 'TEST-ESEWA', receivedAt: start + MINUTE, kind: 'transfer_in', direction: 'credit',
    amountMinor: minor(63000), counterparty: 'Global IME',
  });
  const r = repos(ctx.db);
  expect(await r.transactions.get(debit.transactionId)).toMatchObject({ flow: 'expense', transferId: null });
  expect(await r.observations.get(debit.observationId)).toMatchObject({
    reference: walletDebit.reference, recipientPhone: walletDebit.recipientPhone, counterpartyHint: '0123',
  });
  expect((await r.transactions.find({ withRecipientHint: true, direction: 'debit' }))[0]?.recipientHint).toBe('0123');
  expect((await spendingWithCertainty(ctx.db, period)).summary.totalMinor).toBe(63000);
});

test('exact second SIM wallet login targets the correct wallet, then reconciles a real credit', async () => {
  const r = repos(ctx.db);
  const wallet = (await r.accounts.listByInstitution('esewa'))[0]!;
  await addPhone(ctx, { label: 'Bank', carrier: 'ntc', simSlot: 1, numberHint: '9900' }, 12);
  const phone = await addPhone(ctx, {
    label: 'Wallet', carrier: 'ncell', simSlot: 2, numberHint: '0123', numberFingerprint: walletDebit.recipientFingerprint,
  });
  await linkPhone(ctx, { accountId: wallet.id, phoneId: phone.id, relation: 'wallet_login' }, true);
  const debit = await ingestEvent(ctx, { ...walletDebit, kind: 'payment' }, { subscriptionId: 12 });
  if (debit.status !== 'linked') throw Error(debit.status);
  expect(debit.flow).toBe('internal_transfer');
  const credit = await ingest(ctx, {
    sender: 'TEST-ESEWA', receivedAt: start + MINUTE, kind: 'transfer_in', direction: 'credit',
    amountMinor: minor(63000), counterparty: 'Global IME',
  });
  expect(credit).toMatchObject({ status: 'linked', mergedWith: 'inferred' });
  expect(await r.transactions.find(period)).toHaveLength(2);
  expect((await spendingWithCertainty(ctx.db, period)).summary.totalMinor).toBe(0);
});

test('rescan fills lost fields and undoes a mistaken inferred credit only once', async () => {
  await addPhone(ctx, { label: 'Bank', carrier: 'ntc', simSlot: 1, numberHint: '9999' });
  const legacy = { ...walletDebit, schemaVersion: 1, recipientPhone: null, recipientFingerprint: null, reference: null };
  const first = await ingestEvent(ctx, legacy);
  if (first.status !== 'linked') throw Error(first.status);
  expect(first.flow).toBe('internal_transfer');
  expect(await ingestEvent(ctx, walletDebit)).toEqual({ status: 'replay', enriched: true });
  expect(await ingestEvent(ctx, walletDebit)).toEqual({ status: 'replay' });
  const r = repos(ctx.db);
  expect(await r.transactions.find(period)).toEqual([expect.objectContaining({ flow: 'expense', transferId: null })]);
  expect(await r.observations.forTransaction(first.transactionId)).toEqual([
    expect.objectContaining({ reference: walletDebit.reference, recipientPhone: walletDebit.recipientPhone }),
  ]);
});

test('without a saved number, an addressed payment cannot infer a credit from the wallet brand alone', async () => {
  expect(await ingestEvent(ctx, walletDebit)).toMatchObject({ status: 'linked', flow: 'expense' });
  expect(await repos(ctx.db).transactions.find(period)).toHaveLength(1);
});

test('a masked notification cannot override an exact SMS mismatch', async () => {
  await addPhone(ctx, { label: 'Work', carrier: 'ntc', simSlot: 2, numberHint: '0123', numberFingerprint: 'a'.repeat(64) });
  const debit = await ingestEvent(ctx, walletDebit);
  if (debit.status !== 'linked') throw Error(debit.status);
  const notification = await ingestEvent(ctx, {
    ...walletDebit, contentFingerprint: 'f'.repeat(64), sender: 'APP.GIBL', receivedAt: start + MINUTE,
    recipientPhone: null, recipientFingerprint: null, counterpartyHint: '0123',
  }, { source: 'notification', providerId: 'gibl', packageName: 'app.test.bank', sourceFingerprint: 'c'.repeat(64) });
  expect(notification.status).toBe('duplicate');
  expect(await repos(ctx.db).transactions.get(debit.transactionId)).toMatchObject({ flow: 'expense', capture: 'multiple' });
});
