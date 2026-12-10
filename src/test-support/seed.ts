// Test-only data builders. Synthetic values; never imported by app code.
import type { EngineContext } from '../engine/context';
import { ingestEvent } from '../engine/ingest';
import type { SanitizedSmsEvent } from '../parser/contract';
import { confirmSender, createAccount } from '../services/ledger';
import { setSetting, SETTING } from '../services/manage';

export async function onboard(ctx: EngineContext): Promise<void> {
  await setSetting(ctx, SETTING.onboardedAt, String(ctx.now()));
}

/** Bank (Global IME) and wallet (eSewa) accounts with confirmed test senders. */
export async function bankAndWallet(ctx: EngineContext) {
  const bank = await createAccount(ctx, { name: 'Global IME', kind: 'bank_account', institutionId: 'gibl' });
  const wallet = await createAccount(ctx, { name: 'eSewa', kind: 'wallet', institutionId: 'esewa' });
  await confirmSender(ctx, 'TEST-GIBL', 'gibl');
  await confirmSender(ctx, 'TEST-ESEWA', 'esewa');
  return { bank, wallet };
}

let fp = 0;

/** Ingests a sanitised synthetic event through the real engine. */
export async function ingest(
  ctx: EngineContext,
  fields: Pick<SanitizedSmsEvent, 'sender' | 'receivedAt' | 'kind' | 'direction' | 'amountMinor' | 'counterparty'> &
    Partial<Pick<SanitizedSmsEvent, 'confidence' | 'contentFingerprint'>>,
) {
  fp += 1;
  const event: SanitizedSmsEvent = {
    schemaVersion: 1,
    parserVersion: 'test',
    templateId: 'test',
    templateVersion: 1,
    contentFingerprint: fp.toString(16).padStart(64, '0'),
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
  return ingestEvent(ctx, event);
}
