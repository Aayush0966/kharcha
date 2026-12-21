import { clockTime, formatLocalDate } from '../../domain/time';
import { canAutoSaveReceipt, parseReceiptText } from '../receipt';

// Synthetic receipts only: invented amounts, codes and titles.
const ESEWA = [
  'eSewa',
  'Transaction Receipt',
  'Ncell Topup',
  'Amount: Rs 50.00',
  'Date: 2026-12-22 01:59',
  'Reference Code: 1YDQDHI',
  'Status: COMPLETE',
].join('\n');

const KHALTI = [
  'Khalti',
  'Payment Successful',
  'Paid to: Example Cinema',
  'Total Amount: NPR 1,250.50',
  'Transaction ID: TXN9X8Y7Z',
  '22 Dec 2026, 7:45 PM',
  'Status: Success',
].join('\n');

test('parses an eSewa-style receipt', () => {
  const receipt = parseReceiptText(ESEWA)!;
  expect(receipt.provider).toBe('esewa');
  expect(receipt.amountMinor).toBe(5_000);
  expect(receipt.reference).toBe('1YDQDHI');
  expect(receipt.status).toBe('complete');
  expect(receipt.title).toBe('Ncell Topup');
  expect(receipt.categoryId).toBe('mobile_internet');
  expect(formatLocalDate(receipt.occurredAt!)).toBe('2026-12-22');
  expect(clockTime(receipt.occurredAt!)).toBe('01:59');
  expect(receipt.hasTime).toBe(true);
});

test('parses a Khalti-style receipt', () => {
  const receipt = parseReceiptText(KHALTI)!;
  expect(receipt.provider).toBe('khalti');
  expect(receipt.amountMinor).toBe(125_050);
  expect(receipt.reference).toBe('TXN9X8Y7Z');
  expect(receipt.status).toBe('complete');
  expect(receipt.title).toBe('Example Cinema');
  expect(formatLocalDate(receipt.occurredAt!)).toBe('2026-12-22');
  expect(clockTime(receipt.occurredAt!)).toBe('19:45');
});

test('a balance line is never read as the amount', () => {
  const receipt = parseReceiptText(['eSewa', 'Example Shop', 'Rs 200.00', 'Balance: Rs 9,999.00', 'Ref: AB12CD34'].join('\n'))!;
  expect(receipt.amountMinor).toBe(20_000);
  expect(receipt.reference).toBe('AB12CD34');
  expect(receipt.occurredAt).toBeNull();
});

test('failed and pending receipts keep their status', () => {
  expect(parseReceiptText(ESEWA.replace('COMPLETE', 'FAILED'))!.status).toBe('failed');
  expect(parseReceiptText(ESEWA.replace('COMPLETE', 'PENDING'))!.status).toBe('pending');
});

test('text without an amount is not a receipt', () => {
  expect(parseReceiptText('eSewa\nThank you for using eSewa')).toBeNull();
  expect(parseReceiptText('')).toBeNull();
});


test('auto-save only when every field is confident', () => {
  const receipt = parseReceiptText(ESEWA)!;
  expect(canAutoSaveReceipt(receipt, 1)).toBe(true);
  expect(canAutoSaveReceipt(receipt, 0)).toBe(false);
  expect(canAutoSaveReceipt(receipt, 2)).toBe(false);
  expect(canAutoSaveReceipt({ ...receipt, status: 'pending' }, 1)).toBe(false);
  expect(canAutoSaveReceipt({ ...receipt, status: 'unknown' }, 1)).toBe(false);
  expect(canAutoSaveReceipt({ ...receipt, reference: null }, 1)).toBe(false);
  expect(canAutoSaveReceipt({ ...receipt, occurredAt: null }, 1)).toBe(false);
  expect(canAutoSaveReceipt({ ...receipt, categoryId: null }, 1)).toBe(false);
  expect(canAutoSaveReceipt({ ...receipt, provider: null }, 1)).toBe(false);
  expect(canAutoSaveReceipt({ ...receipt, title: null }, 1)).toBe(false);
});
