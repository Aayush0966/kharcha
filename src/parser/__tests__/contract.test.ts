import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { MAX_COUNTERPARTY, parseSanitizedEvent } from '../contract';

const event = {
  schemaVersion: 2, parserVersion: '1.2.0', templateId: 'laxmi-sunrise.bank-transfer-in', templateVersion: 1,
  contentFingerprint: 'a'.repeat(64), sender: 'LAXMI', receivedAt: 1, kind: 'transfer_in', direction: 'credit',
  amountMinor: 3_500_000, currency: 'NPR', confidence: 95,
};

test('keeps a bank transfer whose remarks are long', () => {
  const counterparty = 'FON:IBFT:1234567890:1234:LXBLNPKA:CTZNNPKA:DEMO';
  expect(parseSanitizedEvent({ ...event, counterparty }).counterparty).toBe(counterparty);
});

test('accepts exactly the label length the native parser may send', () => {
  const kotlin = readFileSync(
    join(__dirname, '../../../modules/kharcha-sms-parser/parser-core/src/main/kotlin/np/kharcha/smsparser/core/Extractors.kt'), 'utf8');
  expect(kotlin).toContain(`const val MAX_LABEL = ${MAX_COUNTERPARTY}\n`);
  expect(() => parseSanitizedEvent({ ...event, counterparty: 'x'.repeat(MAX_COUNTERPARTY + 1) })).toThrow('bad counterparty');
});

test('rejects anything the contract does not name', () => {
  expect(() => parseSanitizedEvent({ ...event, body: 'message text' })).toThrow('unexpected key body');
});
