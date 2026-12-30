import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ShareReceiptScreen from '../../app/share-receipt';
import type { EngineContext } from '../../engine/context';
import { discardCached } from '../../import/deviceFiles';
import { setPendingSharedReceipt } from '../../import/sharedReceiptStore';
import { createAccount } from '../../services/ledger';
import { LedgerProvider } from '../../state/LedgerProvider';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { bankAndWallet } from '../../test-support/seed';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { SnackbarProvider } from '../../ui/Snackbar';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true } }));
jest.mock('../../../modules/kharcha-sms-parser', () => ({ __esModule: true, default: null }));
const mockPage = jest.fn();
const mockExtractPdf = jest.fn();
const mockExtractImage = jest.fn();
jest.mock('../../../modules/kharcha-pdf-text', () => ({ __esModule: true, default: {
  extractReceiptPage: (...args: unknown[]) => mockPage(...args),
  extractText: (...args: unknown[]) => mockExtractPdf(...args),
  extractImageText: (...args: unknown[]) => mockExtractImage(...args),
} }));
jest.mock('../../import/deviceFiles', () => ({ discardCached: jest.fn() }));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: jest.fn() }));
jest.mock('react-native-reanimated', () => {
  const rn = jest.requireActual('react-native');
  const animation = { duration: () => animation, easing: () => animation, withInitialValues: () => animation, delay: () => animation };
  return {
    __esModule: true, default: { View: rn.View, Text: rn.Text, createAnimatedComponent: (c: unknown) => c },
    Easing: rn.Easing, ReduceMotion: {}, FadeIn: animation, FadeInDown: animation, FadeOut: animation, SlideInDown: animation,
    SlideOutDown: animation, FadeInLeft: animation, FadeInRight: animation, FadeOutRight: animation, LinearTransition: animation,
    useSharedValue: (initial: number) => ({ get: () => initial, set: () => {} }),
    useAnimatedStyle: () => ({}), useAnimatedProps: () => ({}), withSequence: jest.fn(), withDelay: jest.fn(), withTiming: jest.fn(),
    withRepeat: jest.fn(), withSpring: jest.fn(),
  };
});

const TRANSFER = [
  'Send Money', 'Reference Code :   0X1ABC2 Date :   2026-12-20 02:05 PM NPT', 'Amount :   100.00 Channel :   App',
  'Status :   COMPLETE', 'Receiver Name :   Example Receiver', 'Payment Method :   eSewa Wallet',
  'Receiver Esewa Id :   9800000001', 'Initiator Name :   Example Sender',
].join('\n');

let ctx: EngineContext;
beforeEach(async () => {
  const db = NodeSqliteDriver.open();
  await migrate(db);
  let n = 0;
  ctx = { db, newId: () => `t-${++n}`, now: () => Date.UTC(2026, 11, 22) };
  await bankAndWallet(ctx);
});

const show = () => render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ThemeProvider>
        <LedgerProvider backend={{ open: async () => ctx, erase: async () => {}, canEraseAfter: () => false }}>
          <SnackbarProvider><ShareReceiptScreen /></SnackbarProvider>
        </LedgerProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );

test('a wallet transfer asks which way the money went, then saves it as received', async () => {
  mockExtractPdf.mockResolvedValueOnce({ text: TRANSFER, pages: 1 });
  setPendingSharedReceipt({ uris: ['file:///cache/shared-receipts/a.pdf'], images: [], text: null });
  await show();
  expect(await screen.findByText(/Example Sender → Example Receiver/)).toBeTruthy();
  expect(screen.queryByTestId('receipt-0-save')).toBeNull();
  expect(discardCached).toHaveBeenCalledWith('file:///cache/shared-receipts/a.pdf');
  expect(await repos(ctx.db).transactions.find({})).toHaveLength(0);

  await fireEvent.press(screen.getByTestId('receipt-0-in'));
  expect(screen.getByTestId('receipt-0-counterparty').props.value).toBe('Example Sender');
  await fireEvent.press(screen.getByTestId('receipt-0-save'));
  expect(await screen.findByText('Saved.')).toBeTruthy();
  expect(await repos(ctx.db).transactions.find({})).toEqual([
    expect.objectContaining({ direction: 'credit', flow: 'income', amountMinor: 10_000, counterparty: 'Example Sender' }),
  ]);
  expect(router.push).not.toHaveBeenCalled();
});

test('a complete screenshot is filled in but never saved without a check', async () => {
  const at = (row: number, left: number, text: string) => ({ text, left, right: left + 300, top: row * 60, bottom: row * 60 + 30 });
  mockExtractImage.mockResolvedValueOnce([
    at(0, 40, 'Khalti'), at(1, 40, 'Transaction Successful'),
    at(2, 500, 'Rs. 250.00'), at(2, 40, 'Amount'),
    at(3, 40, 'Transaction ID'), at(3, 500, 'Demo123456789'),
    at(4, 40, 'Date'), at(4, 500, '2026-12-20 09:55 AM'),
    at(5, 40, 'Transaction Type'), at(5, 500, 'Scan and Pay'),
    at(6, 40, 'Merchant Name'), at(7, 40, 'Demo Fuel Center'),
  ]);
  setPendingSharedReceipt({ uris: [], images: ['file:///cache/shared-receipts/b'], text: null });
  await show();
  expect(await screen.findByText('Rs 250')).toBeTruthy();
  expect(screen.getByTestId('receipt-0-counterparty').props.value).toBe('Demo Fuel Center');
  expect(await repos(ctx.db).transactions.find({})).toHaveLength(0);
  expect(discardCached).toHaveBeenCalledWith('file:///cache/shared-receipts/b');
  expect(await ctx.db.first('SELECT source FROM receipt_sources')).toEqual({ source: 'image' });
});

// Synthetic Khalti checkout with a receipt date, payment time and merchant ID.
const checkout = [
  'Date: Dec 23, 2026 PAYMENT RECEIPT', 'TRANSACTION INFO',
  'Transaction Id TEST900123', 'Transaction Date Tuesday December 22, 2026 08:56 PM',
  'From Demo Buyer(9800000000)', 'To Example Shop(shop@example.invalid)',
  'Amount Rs 415.0', 'Product Id 12345678', 'Product Name Shop Payment - 12345678',
  'Transaction Type Wallet payment', 'Transaction State Completed', 'Contact Support: support@khalti.com',
];
const pdf = { uris: ['file:///cache/shared-receipts/test.pdf'], images: [], text: null };

test('Khalti merchant PDF shows the saved result and sharing twice does not add another payment', async () => {
  const account = await createAccount(ctx, { name: 'Khalti', kind: 'wallet', institutionId: 'khalti' });
  for (const label of ['Saved.', 'Already in Kharcha, so it was not saved again.']) {
    mockExtractPdf.mockResolvedValueOnce({ text: checkout.join('\n'), pages: 1 });
    setPendingSharedReceipt(pdf);
    await show();
    expect(await screen.findByText(label)).toBeTruthy();
    expect(screen.getByText('View payment')).toBeTruthy();
    await screen.unmount();
  }
  expect(await repos(ctx.db).transactions.find({})).toEqual([expect.objectContaining({
    accountId: account.id, direction: 'debit', amountMinor: 41500, counterparty: 'Example Shop',
    occurredAt: Date.UTC(2026, 11, 22, 15, 11),
  })]);
});

test('image-only PDF uses local OCR, waits for confirmation and cleans up', async () => {
  mockExtractPdf.mockResolvedValueOnce({ text: '  ', pages: 1 });
  mockPage.mockResolvedValueOnce(checkout.map((text, i) => ({ text, left: 0, right: 300, top: i * 50, bottom: i * 50 + 20 })));
  setPendingSharedReceipt(pdf);
  await show();
  expect(await screen.findByTestId('receipt-0-save')).toBeTruthy();
  expect(screen.getByTestId('receipt-0-counterparty').props.value).toBe('Example Shop');
  expect(await repos(ctx.db).transactions.find({})).toHaveLength(0);
  expect(discardCached).toHaveBeenCalledWith(pdf.uris[0]);
});

test('failed attachment copy is visible and does not record a caption', async () => {
  setPendingSharedReceipt({ failed: true, uris: [], images: [], text: 'Rs 400' });
  await show();
  expect(await screen.findByText(/Some files could not be opened/)).toBeTruthy();
  expect(await repos(ctx.db).transactions.find({})).toHaveLength(0);
});

test('an ambiguous Khalti wallet PDF asks first and lets the receiver record income', async () => {
  await createAccount(ctx, { name: 'Khalti', kind: 'wallet', institutionId: 'khalti' });
  mockExtractPdf.mockResolvedValueOnce({ text: checkout.join('\n').replace('Example Shop(shop@example.invalid)', 'Demo Receiver'), pages: 1 });
  setPendingSharedReceipt(pdf);
  await show();
  expect(await screen.findByText(/Demo Buyer → Demo Receiver/)).toBeTruthy();
  expect(await repos(ctx.db).transactions.find({})).toHaveLength(0);
  await fireEvent.press(screen.getByTestId('receipt-0-in'));
  await fireEvent.press(screen.getByTestId('receipt-0-save'));
  expect(await screen.findByText('Saved.')).toBeTruthy();
  expect(await repos(ctx.db).transactions.find({})).toMatchObject([
    { flow: 'income', direction: 'credit', amountMinor: 41500, counterparty: 'Demo Buyer' },
  ]);
});
