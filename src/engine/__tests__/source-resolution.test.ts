import { minor } from '../../domain/money';
import type { SanitizedSmsEvent } from '../../parser/contract';
import { assignObservationAccount, confirmSender, createAccount, resolveWaitingMessages } from '../../services/ledger';
import { loadIntakeSources, setAccountArchived } from '../../services/manage';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import type { EngineContext } from '../context';
import { ingestEvent } from '../ingest';

const start = Date.UTC(2026, 11, 1, 12);
let db: NodeSqliteDriver;
let ctx: EngineContext;
let seq = 0;

beforeEach(async () => {
  db = NodeSqliteDriver.open();
  let id = 0;
  ctx = { db, newId: () => `t-${++id}`, now: () => start };
  await migrate(db);
});
afterEach(async () => {
  await db.close();
});

function event(sender: string, accountHint: string | null, amount = 50_000): SanitizedSmsEvent {
  seq++;
  return {
    schemaVersion: 1,
    parserVersion: 'test',
    templateId: 'generic.debit',
    templateVersion: 1,
    contentFingerprint: seq.toString(16).padStart(64, '0'),
    sender,
    receivedAt: start + seq * 3_600_000,
    kind: 'debit',
    direction: 'debit',
    amountMinor: minor(amount + seq),
    currency: 'NPR',
    feeMinor: null,
    balanceMinor: null,
    accountHint,
    referenceFingerprint: null,
    referenceTail: null,
    counterparty: null,
    channel: null,
    confidence: 80,
  };
}

const openUnknown = async () => (await repos(db).reviews.listOpen()).filter((i) => i.kind === 'unknown_account');

test('a GBIME_ALERT message with hint 0598 attaches to the Global IME ..0598 account', async () => {
  const gibl = await createAccount(ctx, { name: 'Global', kind: 'bank_account', institutionId: 'gibl', numberHint: '0598' });
  await createAccount(ctx, { name: 'Laxmi', kind: 'bank_account', institutionId: 'laxmi-sunrise', numberHint: '0598' });
  const res = await ingestEvent(ctx, event('GBIME_ALERT', '0598'));
  expect(res.status).toBe('linked');
  if (res.status !== 'linked') return;
  expect((await repos(db).observations.get(res.observationId))?.accountId).toBe(gibl.id);
  expect(await openUnknown()).toHaveLength(0);
});

test('a GBIME_ALERT message does not attach when no Global IME account exists', async () => {
  await createAccount(ctx, { name: 'Laxmi', kind: 'bank_account', institutionId: 'laxmi-sunrise', numberHint: '0598' });
  const res = await ingestEvent(ctx, event('GBIME_ALERT', '0598'));
  expect(res.status).toBe('unresolved_account');
  if (res.status !== 'unresolved_account') return;
  expect((await repos(db).observations.get(res.observationId))?.institutionId).toBeNull();
  expect(await openUnknown()).toHaveLength(1);
});

test('a Laxmi message waits in Review while there is no Laxmi account', async () => {
  await createAccount(ctx, { name: 'Global', kind: 'bank_account', institutionId: 'gibl', numberHint: '0598' });
  expect((await ingestEvent(ctx, event('LAXMI', '0598'))).status).toBe('unresolved_account');
  expect(await openUnknown()).toHaveLength(1);
});

test('intake sources come only from active accounts: NCELL never, wallets never by SMS, archived accounts dropped', async () => {
  const gibl = await createAccount(ctx, { name: 'Global', kind: 'bank_account', institutionId: 'gibl', numberHint: '0598' });
  await createAccount(ctx, { name: 'Khalti', kind: 'wallet', institutionId: 'khalti' });
  await confirmSender(ctx, 'KHALTI', 'khalti');
  const src = await loadIntakeSources(ctx);
  expect(src.providerIds).toEqual(['gibl', 'khalti']);
  expect(src.smsSenders).not.toContain('NCELL');
  expect(src.smsSenders).not.toContain('KHALTI');

  await setAccountArchived(ctx, gibl.id, true);
  expect((await loadIntakeSources(ctx)).providerIds).toEqual(['khalti']);
  // An archived account no longer claims its bank's sender ID.
  expect((await ingestEvent(ctx, event('GBIME_ALERT', '0598'))).status).toBe('unresolved_account');
});

test('a user-confirmed sender mapping still resolves to that bank', async () => {
  const nabil = await createAccount(ctx, { name: 'Nabil', kind: 'bank_account', institutionId: 'nabil', numberHint: '1234' });
  const waiting = await ingestEvent(ctx, event('NABIL_ALERT', '1234'));
  expect(waiting.status).toBe('unresolved_account');
  await confirmSender(ctx, 'NABIL_ALERT', 'nabil');
  // Confirming the mapping clears the backlog...
  expect(await openUnknown()).toHaveLength(0);
  // ...and new messages attach directly.
  const res = await ingestEvent(ctx, event('NABIL_ALERT', '1234'));
  expect(res.status).toBe('linked');
  if (res.status === 'linked') expect((await repos(db).observations.get(res.observationId))?.accountId).toBe(nabil.id);
});

test('adding the account clears its backlog; ambiguous items stay in Review', async () => {
  for (let i = 0; i < 3; i++) await ingestEvent(ctx, event('GBIME_ALERT', '0598'));
  await ingestEvent(ctx, event('GBIME_ALERT', null)); // no digits: two Global accounts could match
  await ingestEvent(ctx, event('LAXMI', '0598'));
  expect(await openUnknown()).toHaveLength(5);

  const gibl = await createAccount(ctx, { name: 'Global', kind: 'bank_account', institutionId: 'gibl', numberHint: '0598' });
  // One Global account and no digits on the 4th message: the single-account rule links it too.
  expect(await openUnknown()).toHaveLength(1);
  await createAccount(ctx, { name: 'Global 2', kind: 'bank_account', institutionId: 'gibl', numberHint: '1111' });

  const unresolved = await repos(db).observations.listUnresolved();
  expect(unresolved.map((o) => o.sender)).toEqual(['LAXMI']);
  const linked = (await db.all<{ account_id: string; institution_id: string }>(
    "SELECT account_id, institution_id FROM sms_observations WHERE sender = 'GBIME_ALERT'",
  ));
  expect(linked).toHaveLength(4);
  expect(linked.every((o) => o.account_id === gibl.id && o.institution_id === 'gibl')).toBe(true);
});

test('with two Global accounts, a message without digits stays in Review on re-resolution', async () => {
  await createAccount(ctx, { name: 'Global', kind: 'bank_account', institutionId: 'gibl', numberHint: '0598' });
  await createAccount(ctx, { name: 'Global 2', kind: 'bank_account', institutionId: 'gibl', numberHint: '1111' });
  expect((await ingestEvent(ctx, event('GBIME_ALERT', null))).status).toBe('unresolved_account');
  expect(await resolveWaitingMessages(ctx)).toBe(0);
  expect(await openUnknown()).toHaveLength(1);
  // The user can still assign it by hand.
  const [obs] = await repos(db).observations.listUnresolved();
  const accounts = await repos(db).accounts.listByInstitution('gibl');
  expect((await assignObservationAccount(ctx, obs!.id, accounts[0]!.id, false)).status).toBe('linked');
  expect(await openUnknown()).toHaveLength(0);
});
