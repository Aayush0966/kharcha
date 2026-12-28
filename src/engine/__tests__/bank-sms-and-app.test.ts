import { minor } from '../../domain/money';
import { MINUTE } from '../../domain/time';
import type { SanitizedSmsEvent } from '../../parser/contract';
import { createAccount } from '../../services/ledger';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import type { EngineContext } from '../context';
import { ingestValidatedEvent } from '../ingest';

const at = Date.UTC(2026, 0, 15, 12);
const payment: SanitizedSmsEvent = {
  schemaVersion: 2, parserVersion: 'test', templateId: 'gibl.wallet-payment', templateVersion: 1,
  contentFingerprint: 'a'.repeat(64), sender: 'GBIME_ALERT', receivedAt: at, kind: 'payment', direction: 'debit',
  amountMinor: minor(150_000), currency: 'NPR', feeMinor: null, balanceMinor: null, accountHint: '1234',
  referenceFingerprint: 'b'.repeat(64), referenceTail: '4567', reference: 'DEMO1234567',
  recipientPhone: '9800000000', recipientFingerprint: 'c'.repeat(64), counterparty: 'Khalti', counterpartyHint: '0000',
  channel: 'wallet', confidence: 95,
};
const bySms = (ctx: EngineContext, receivedAt: number) =>
  ingestValidatedEvent(ctx, { ...payment, receivedAt }, { providerId: 'gibl', source: 'sms' });
const byApp = (ctx: EngineContext, receivedAt: number) => ingestValidatedEvent(
  ctx,
  { ...payment, receivedAt, sender: 'APP.GIBL', templateId: 'gibl.wallet-payment-app', contentFingerprint: 'd'.repeat(64) },
  { providerId: 'gibl', source: 'notification', packageName: 'com.swifttechnology.globalsmart', sourceFingerprint: 'e'.repeat(64) },
);

// An app alert that is read again after an update can reach the ledger long after the SMS.
test.each([
  ['the app first', byApp, bySms, MINUTE],
  ['the SMS first', bySms, byApp, MINUTE],
  ['one of them hours late', byApp, bySms, 5 * 60 * MINUTE],
])('a Global IME payment seen by SMS and by its app is one payment: %s', async (_name, first, second, gap) => {
  let id = 0;
  const ctx: EngineContext = { db: NodeSqliteDriver.open(), now: () => at, newId: () => `b-${++id}` };
  await migrate(ctx.db);
  await createAccount(ctx, { name: 'Global IME', kind: 'bank_account', institutionId: 'gibl', numberHint: '1234' });
  await first(ctx, at);
  await second(ctx, at + gap);
  expect((await repos(ctx.db).transactions.find({})).filter((t) => !t.deleted)).toEqual([
    expect.objectContaining({ amountMinor: 150_000, direction: 'debit', flow: 'expense', confidence: 'confirmed' }),
  ]);
  await ctx.db.close();
});
