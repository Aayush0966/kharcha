import { minor } from '../../domain/money';
import type { EngineContext } from '../../engine/context';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { bankAndWallet, ingest } from '../../test-support/seed';
import { correctAmount } from '../manage';
import { loadLearningData, rawCaptureExportFile } from '../rawCaptureExport';
import { prepareReceipt } from '../receipts';

const NOTHING = { receipts: [], corrections: [] };

const payload = (captures: unknown[], count = captures.length) =>
  JSON.stringify({ format: 'kharcha-raw-captures', version: 1, exportedAt: 1, count, captures });

test('builds a named JSON file with every capture', () => {
  const file = rawCaptureExportFile(payload([
    { id: 'a', state: 'saved', source: 'live', sender: 'BANK', body: 'Debited Rs 100', at: 1, envelope: { event: {} } },
    { id: 'b', state: 'review', source: 'notification', sender: 'np.example.bank', body: 'Paid Rs 50', at: 2, envelope: null },
  ]), NOTHING, 123);
  expect(file.name).toBe('kharcha-raw-captures-123.json');
  expect(file.count).toBe(2);
  expect(JSON.parse(file.contents).captures[1].body).toBe('Paid Rs 50');
});

test('an empty archive still exports', () => {
  expect(rawCaptureExportFile(payload([]), NOTHING, 1).count).toBe(0);
});

test('rejects unreadable, foreign and incomplete payloads', () => {
  expect(() => rawCaptureExportFile('not json', NOTHING, 1)).toThrow('unreadable');
  expect(() => rawCaptureExportFile('{"format":"other","captures":[]}', NOTHING, 1)).toThrow('unreadable');
  expect(() => rawCaptureExportFile(payload([], 3), NOTHING, 1)).toThrow('incomplete');
});

test('pairs what was read with what the user kept', async () => {
  const db = NodeSqliteDriver.open();
  await migrate(db);
  let n = 0;
  const ctx: EngineContext = { db, newId: () => `t-${++n}`, now: () => 1_797_000_000_000 };
  const { wallet } = await bankAndWallet(ctx);
  await ingest(ctx, {
    sender: 'TEST-ESEWA', receivedAt: ctx.now(), kind: 'payment', direction: 'debit', amountMinor: minor(1_000),
    counterparty: 'Example Shop', contentFingerprint: 'a'.repeat(64),
  });
  const [tx] = await repos(db).transactions.find({ accountId: wallet.id });
  await correctAmount(ctx, tx!.id, 1_100);
  await prepareReceipt(ctx, 'text', 'eSewa\nAmount: Rs 50.00', [wallet]);

  const data = await loadLearningData(db);
  expect(data.corrections).toEqual([
    expect.objectContaining({ contentFingerprint: 'a'.repeat(64), field: 'amount', previous: 1_000, corrected: 1_100 }),
  ]);
  expect(data.receipts).toEqual([
    expect.objectContaining({ text: 'eSewa\nAmount: Rs 50.00', outcome: 'review', final: null, parsed: expect.objectContaining({ amountMinor: 5_000 }) }),
  ]);
  expect(JSON.parse(rawCaptureExportFile(payload([]), data, 1).contents)).toMatchObject({ version: 2, count: 0, ...data });
});
