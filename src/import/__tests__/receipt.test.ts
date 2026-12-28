import { clockTime, formatLocalDate } from '../../domain/time';
import { canAutoSaveReceipt, parseReceiptText, receiptCategory, receiptCounterparty, receiptDirection } from '../receipt';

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

// Row for row as PDFBox reads eSewa's "Send Money" and Khalti's "Scan and Pay" PDFs.
const ESEWA_TRANSFER = [
  'Send Money  ',
  'PAYMENT RECEIPT',
  'Reference Code :   0X1ABC2 Date :   2026-12-20 02:05 PM NPT',
  'Amount :   100.00 Channel :   App',
  'Status :   COMPLETE',
  '.....................................',
  'Purpose :   Bill sharing',
  'Receiver Name :   Example Receiver',
  'Payment Method :   eSewa Wallet',
  'Request Unique Id :   1790000000000:10000001',
  'Receiver Esewa Id :   9800000001',
  'Remarks :   Food',
  'Initiator Name :   Example Sender',
  'Signature',
  'Customer Support: 1660-01-02121, 1810-21-02121, 01-5970121.',
].join('\n');

const KHALTI_SCAN = [
  'Date: Dec 20, 2026 PAYMENT RECEIPT ',
  'TRANSACTION INFO ',
  'Transaction Id 7abcd9efgh5jkLmnpQrstU',
  'Transaction Date Sunday December 20, 2026 09:55 AM',
  'From Example Payer(9800000002)',
  'To Example Fuel Center Pvt. Ltd',
  'Charge Rs 0.0',
  'Discount Rs 0.0',
  'Ref_No 170000000001',
  'Payment Network Fonepay',
  'Amount Rs 300.0',
  'Transaction Type Scan and Pay',
  'Transaction State Completed ',
  'Purpose Personal use',
  'Remarks petrol',
  'Signature :   _________________________________',
  'Contact Support: 1660-01-5-8888 (Toll Free), support@khalti.com, Phone: 01-5970017',
].join('\n');

const NOBODY = { payer: false, payee: false };

test('an eSewa transfer names both sides and never guesses who the user is', () => {
  const receipt = parseReceiptText(ESEWA_TRANSFER)!;
  expect(receipt).toMatchObject({
    provider: 'esewa', amountMinor: 10_000, feeMinor: 0, reference: '0X1ABC2', status: 'complete', remarks: 'Food',
    payer: { name: 'Example Sender', phone: null },
    payee: { name: 'Example Receiver', phone: '9800000001' },
    merchantPayment: false,
  });
  expect(formatLocalDate(receipt.occurredAt!)).toBe('2026-12-20');
  expect(clockTime(receipt.occurredAt!)).toBe('14:05');

  expect(receiptDirection(receipt, NOBODY)).toBeNull();
  expect(canAutoSaveReceipt(receipt, null, 1)).toBe(false);

  // The receiver's own copy: money in, from the sender.
  expect(receiptDirection(receipt, { payer: false, payee: true })).toBe('credit');
  expect(receiptCounterparty(receipt, 'credit')).toBe('Example Sender');
  expect(receiptCategory(receipt, 'credit')).toBeNull();
  // The sender's copy: money out, to the receiver, filed by the remark.
  expect(receiptDirection(receipt, { payer: true, payee: false })).toBe('debit');
  expect(receiptCounterparty(receipt, 'debit')).toBe('Example Receiver');
  expect(receiptCategory(receipt, 'debit')).toBe('food_dining');
});

test('a Khalti scan keeps the shop, the time and both codes', () => {
  const receipt = parseReceiptText(KHALTI_SCAN)!;
  expect(receipt).toMatchObject({
    provider: 'khalti', amountMinor: 30_000, status: 'complete', remarks: 'petrol', merchantPayment: true,
    references: ['7ABCD9EFGH5JKLMNPQRSTU', '170000000001'],
    payer: { name: 'Example Payer', phone: '9800000002' },
    payee: { name: 'Example Fuel Center Pvt. Ltd', phone: null },
  });
  // The header repeats the date without a time; the full one wins.
  expect(clockTime(receipt.occurredAt!)).toBe('09:55');
  expect(receiptDirection(receipt, NOBODY)).toBe('debit');
  expect(receiptCategory(receipt, 'debit')).toBe('fuel');
  expect(canAutoSaveReceipt(receipt, 'debit', 1)).toBe(true);
});

test('a charge on top of the amount is read and left for the user to check', () => {
  const receipt = parseReceiptText(KHALTI_SCAN.replace('Charge Rs 0.0', 'Charge Rs 10.0'))!;
  expect(receipt.amountMinor).toBe(30_000);
  expect(receipt.feeMinor).toBe(1_000);
  expect(canAutoSaveReceipt(receipt, 'debit', 1)).toBe(false);
});

test('parses an eSewa-style receipt', () => {
  const receipt = parseReceiptText(ESEWA)!;
  expect(receipt.provider).toBe('esewa');
  expect(receipt.amountMinor).toBe(5_000);
  expect(receipt.reference).toBe('1YDQDHI');
  expect(receipt.status).toBe('complete');
  expect(receiptDirection(receipt, NOBODY)).toBe('debit');
  expect(receiptCounterparty(receipt, 'debit')).toBe('Ncell Topup');
  expect(receiptCategory(receipt, 'debit')).toBe('mobile_internet');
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
  expect(receiptCounterparty(receipt, 'debit')).toBe('Example Cinema');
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
  expect(canAutoSaveReceipt(receipt, 'debit', 1)).toBe(true);
  expect(canAutoSaveReceipt(receipt, null, 1)).toBe(false);
  expect(canAutoSaveReceipt(receipt, 'debit', 0)).toBe(false);
  expect(canAutoSaveReceipt(receipt, 'debit', 2)).toBe(false);
  for (const change of [
    { status: 'pending' }, { status: 'unknown' }, { reference: null }, { occurredAt: null }, { provider: null }, { title: null },
  ] as const) {
    expect(canAutoSaveReceipt({ ...receipt, ...change }, 'debit', 1)).toBe(false);
  }
});

test('a Khalti wallet payment between people still needs direction, including split PDF fields', () => {
  const receipt = parseReceiptText([
    'Khalti', 'Transaction Type', 'Wallet payment', 'Amount', '250.00',
    'From', 'Demo Buyer(9800000000)', 'To', 'Demo Receiver(9800000001)',
    'Transaction State', 'Completed',
  ].join('\n'))!;
  expect(receipt).toMatchObject({ amountMinor: 25000, merchantPayment: false, status: 'complete' });
  expect(receiptDirection(receipt, { payer: false, payee: false })).toBeNull();
});

test('Khalti without enough party data never silently becomes spending', () => {
  const missingPayer = parseReceiptText(KHALTI)!;
  expect(receiptDirection(missingPayer, NOBODY)).toBeNull();
  const person = parseReceiptText(KHALTI_SCAN.replace('Example Fuel Center Pvt. Ltd', 'Demo Receiver(98******01)'))!;
  expect(receiptDirection(person, NOBODY)).toBeNull();
  const missingReceiver = parseReceiptText(KHALTI_SCAN.replace('To Example Fuel Center Pvt. Ltd', ''))!;
  expect(receiptDirection(missingReceiver, NOBODY)).toBeNull();
});

test('credit evidence wins over a payment heading, conflicts require a choice, and remarks are not evidence', () => {
  const incoming = parseReceiptText(KHALTI_SCAN.replace('Scan and Pay', 'Payment received'))!;
  expect(receiptDirection(incoming, NOBODY)).toBe('credit');
  expect(receiptCounterparty(incoming, 'credit')).toBe('Example Payer');
  expect(receiptDirection(incoming, { payer: true, payee: false })).toBeNull();
  expect(receiptDirection(incoming, { payer: true, payee: true })).toBeNull();
  expect(receiptDirection(parseReceiptText(KHALTI_SCAN.replace('Remarks petrol', 'Remarks Payment received'))!, NOBODY)).toBe('debit');
});

test('formatted Nepal numbers identify the recipient and stay out of the transaction label', () => {
  const receipt = parseReceiptText(KHALTI_SCAN.replace('Example Fuel Center Pvt. Ltd', 'Demo Receiver (+97798000-00001)'))!;
  expect(receipt.payee).toEqual({ name: 'Demo Receiver', phone: '9800000001' });
  expect(receiptDirection(receipt, NOBODY)).toBeNull();
  expect(receiptDirection(receipt, { payer: false, payee: true })).toBe('credit');
});

test('Khalti bank deposits with split labels are credits, and a service payment is still an expense', () => {
  const deposit = parseReceiptText(['Khalti', 'User', 'Demo Receiver (9800000001)', 'Bank', 'Example Bank',
    'Amount', 'Rs 100.0', 'Transaction Type', 'Bank deposit'].join('\n'))!;
  expect(receiptDirection(deposit, NOBODY)).toBe('credit');
  expect(receiptCounterparty(deposit, 'credit')).toBe('Example Bank');
  const service = parseReceiptText(['Khalti', 'Service Name Demo Movies', 'Total Price Rs 250.0',
    'Transaction Type Service payment', 'Transaction State Success'].join('\n'))!;
  expect(receiptDirection(service, NOBODY)).toBe('debit');
  expect(receiptCounterparty(service, 'debit')).toBe('Demo Movies');
});
