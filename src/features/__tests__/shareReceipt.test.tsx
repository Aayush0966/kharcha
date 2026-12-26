import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ShareReceiptScreen from '../../app/share-receipt';
import type { EngineContext } from '../../engine/context';
import { discardCached } from '../../import/deviceFiles';
import { setPendingSharedReceipt } from '../../import/sharedReceiptStore';
import { LedgerProvider } from '../../state/LedgerProvider';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { bankAndWallet } from '../../test-support/seed';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { SnackbarProvider } from '../../ui/Snackbar';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true } }));
jest.mock('../../../modules/kharcha-sms-parser', () => ({ __esModule: true, default: null }));
const mockExtractPdf = jest.fn();
jest.mock('../../../modules/kharcha-pdf-text', () => ({ __esModule: true, default: { extractText: (...args: unknown[]) => mockExtractPdf(...args) } }));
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

test('a wallet transfer asks which way the money went, then saves it as received', async () => {
  mockExtractPdf.mockResolvedValueOnce({ text: TRANSFER, pages: 1 });
  setPendingSharedReceipt({ uris: ['file:///cache/shared-receipts/a.pdf'], text: null, mimeType: 'application/pdf' });
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ThemeProvider>
        <LedgerProvider backend={{ open: async () => ctx, erase: async () => {}, canEraseAfter: () => false }}>
          <SnackbarProvider><ShareReceiptScreen /></SnackbarProvider>
        </LedgerProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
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
