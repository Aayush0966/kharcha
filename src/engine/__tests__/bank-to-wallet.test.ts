import { minor } from '../../domain/money';
import type { SanitizedSmsEvent } from '../../parser/contract';
import { confirmSender, createAccount } from '../../services/ledger';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { spendingWithCertainty } from '../certainty';
import type { EngineContext } from '../context';
import { ingestEvent } from '../ingest';
import { spendingForPeriod } from '../spending';

test('reconciles a Global IME top-up as one transfer and counts only the eSewa merchant payment', async () => {
  const db = NodeSqliteDriver.open();
  try {
    const start = Date.UTC(2026, 0, 15, 12);
    const period = { from: start, to: start + 60 * 60_000 };
    let id = 0;
    const ctx: EngineContext = { db, newId: () => `test-${++id}`, now: () => start };
    const transferPaisa = minor(500_000);
    const paymentPaisa = minor(80_000);

    await migrate(db);
    const bank = await createAccount(ctx, {
      name: 'Global IME', kind: 'bank_account', institutionId: 'gibl',
    });
    const wallet = await createAccount(ctx, { name: 'Owned eSewa', kind: 'wallet', institutionId: 'esewa' });
    const bankSender = 'TEST-GIBL';
    const walletSender = 'TEST-ESEWA';
    await confirmSender(ctx, bankSender, 'gibl');
    await confirmSender(ctx, walletSender, 'esewa');

    const ingest = async (
      fingerprint: string,
      fields: Pick<SanitizedSmsEvent, 'sender' | 'receivedAt' | 'kind' | 'direction' | 'amountMinor' | 'counterparty'>,
    ) => {
      const event: SanitizedSmsEvent = {
        schemaVersion: 1,
        parserVersion: 'test',
        templateId: 'test',
        templateVersion: 1,
        contentFingerprint: fingerprint.repeat(64),
        currency: 'NPR',
        feeMinor: null,
        balanceMinor: null,
        accountHint: null,
        referenceFingerprint: null,
        referenceTail: null,
        channel: 'wallet',
        confidence: 100,
        ...fields,
      };
      const result = await ingestEvent(ctx, event);
      if (result.status !== 'linked') throw new Error(`Expected a linked event; got ${JSON.stringify(result)}`);
      return result.transactionId;
    };

    const debitId = await ingest('a', {
      sender: bankSender, receivedAt: start, kind: 'wallet_load',
      direction: 'debit', amountMinor: transferPaisa, counterparty: 'eSewa',
    });
    const creditId = await ingest('b', {
      sender: walletSender, receivedAt: start + 60_000, kind: 'transfer_in',
      direction: 'credit', amountMinor: transferPaisa, counterparty: 'Global IME',
    });

    const r = repos(db);
    const debit = await r.transactions.get(debitId);
    const credit = await r.transactions.get(creditId);
    expect(debit).toMatchObject({
      accountId: bank.id, flow: 'internal_transfer', direction: 'debit', amountMinor: 500_000,
      confidence: 'confirmed', source: 'sms',
    });
    expect(credit).toMatchObject({
      accountId: wallet.id, flow: 'internal_transfer', direction: 'credit', amountMinor: 500_000,
      confidence: 'confirmed', source: 'sms',
    });
    const transferId = debit?.transferId;
    if (!transferId) throw new Error('The bank debit did not link to an internal transfer');
    expect(credit?.transferId).toBe(transferId);
    expect(await r.transfers.get(transferId)).toMatchObject({
      fromAccountId: bank.id, toAccountId: wallet.id, debitTransactionId: debitId, creditTransactionId: creditId,
      status: 'matched', amountMinor: 500_000, feeMinor: 0,
    });
    expect(await db.first('SELECT COUNT(*) AS count FROM transfers')).toEqual({ count: 1 });
    expect(await spendingForPeriod(db, period)).toEqual({
      totalMinor: 0, grossMinor: 0, offsetsMinor: 0, transferFeesMinor: 0,
      expenseCount: 0, byCategory: [],
    });

    const paymentId = await ingest('c', {
      sender: walletSender, receivedAt: start + 5 * 60_000, kind: 'payment',
      direction: 'debit', amountMinor: paymentPaisa, counterparty: 'Test Merchant',
    });

    const ledger = await r.transactions.find(period);
    expect(ledger.map(({ id }) => id).sort()).toEqual([debitId, creditId, paymentId].sort());
    expect(ledger.find(({ id }) => id === paymentId)).toMatchObject({
      accountId: wallet.id, direction: 'debit', flow: 'expense', amountMinor: 80_000,
      confidence: 'confirmed', transferId: null,
    });
    const spending = await spendingForPeriod(db, period);
    expect(spending).toMatchObject({
      totalMinor: 80_000, grossMinor: 80_000, offsetsMinor: 0, transferFeesMinor: 0, expenseCount: 1,
      byCategory: [expect.objectContaining({ amountMinor: 80_000 })],
    });
    expect(await spendingWithCertainty(db, period)).toMatchObject({
      confirmedMinor: 80_000, unconfirmedMinor: 0, unconfirmedCount: 0,
    });
    const amountsPaisa = [
      ...ledger.map(({ amountMinor }) => amountMinor),
      spending.totalMinor, spending.grossMinor, spending.offsetsMinor, spending.transferFeesMinor,
      ...spending.byCategory.map(({ amountMinor }) => amountMinor),
    ];
    expect(amountsPaisa.every(Number.isSafeInteger)).toBe(true);
  } finally {
    await db.close();
  }
});
