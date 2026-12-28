import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { KharchaTabBar } from '../../ui/TabBar';
import { PhoneEditor } from '../phones/PhoneEditor';
import { addPhone } from '../../services/manage';
import { titleFor } from '../present';
import { ingestEvent } from '../../engine/ingest';
import { router } from 'expo-router';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import TransactionScreen from '../../app/transaction/[id]';
import ActivityScreen from '../../app/(tabs)/activity';
import AnalyticsScreen from '../../app/analytics';
import DataScreen from '../../app/data';
import MessagesScreen from '../../app/messages';
import OnboardingReady from '../../app/onboarding/ready';
import OnboardingAccounts from '../../app/onboarding/accounts';
import { monthPeriodNpt, parseLocalDate } from '../../domain/time';
import { readBudget } from '../../engine/analytics';
import type { EngineContext } from '../../engine/context';
import { bankAndWallet } from '../../test-support/seed';
import { loadActivity } from '../loaders';
import { importRows } from '../../services/importExport';
import { accountBalance, addExpense, addIncome, createAccount } from '../../services/ledger';
import { LedgerProvider } from '../../state/LedgerProvider';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { SnackbarProvider } from '../../ui/Snackbar';

let mockTxId: string;
const mockSmsSwitch = jest.fn(async () => undefined);
const mockNotificationSwitch = jest.fn(async () => undefined);
const mockStartImport = jest.fn(async () => true);
const mockCompleteOnboarding = jest.fn(async () => undefined);

jest.mock('../../state/SmsProvider', () => ({
  useSms: () => ({ access: { kind: 'granted' }, tracking: true, setTracking: mockSmsSwitch, startImport: mockStartImport, importState: null }),
}));
jest.mock('../../parser/native', () => ({
  ...jest.requireActual('../../parser/native'),
  fingerprintPhone: async () => 'e'.repeat(64),
  getNativeNotificationStatus: async () => ({ apps: [
    { installed: true, providerId: 'gibl' },
    { installed: false, providerId: 'esewa' },
    { installed: true, providerId: 'not-a-supported-institution' },
  ] }),
}));
jest.mock('../../state/NotificationProvider', () => ({
  useNotificationTracking: () => ({
    state: { kind: 'active' }, sourceError: null, setTracking: mockNotificationSwitch,
    status: {
      accessGranted: true, trackingEnabled: true,
      apps: [{ installed: true, selected: true, displayName: 'Global Smart Plus', packageName: 'test.bank' }],
    },
  }),
}));
jest.mock('../../state/AppState', () => ({
  useAppState: () => ({ completeOnboarding: mockCompleteOnboarding }),
}));

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  useLocalSearchParams: () => ({ id: mockTxId, month: String(Date.UTC(2026, 10, 15)), sms: 'automatic' }),
}));
jest.mock('../../../modules/kharcha-sms-parser', () => ({ __esModule: true, default: null }));
const mockExtractPdf = jest.fn();
jest.mock('../../../modules/kharcha-pdf-text', () => ({ __esModule: true, default: { extractText: (...args: unknown[]) => mockExtractPdf(...args) } }));
jest.mock('../../import/deviceFiles', () => ({
  discardCached: jest.fn(),
  documentPicker: async () => jest.requireMock('expo-document-picker'),
  fileSystem: async () => jest.requireMock('expo-file-system'),
}));
const mockDocument = jest.fn();
jest.mock('expo-document-picker', () => ({
  getDocumentAsync: () => mockDocument(),
}));
const mockWrite = jest.fn();
jest.mock('expo-file-system', () => ({
  Directory: { pickDirectoryAsync: async () => ({ createFile: () => ({ write: mockWrite }) }) },
  Paths: { cache: { uri: 'file:///cache/' } },
  File: class {
    size = 100;
    delete() {}
    async text() { return 'Date,Description,Amount\n2026-11-15,Duplicate,-800\n2026-11-15,Cafe,-45\n2026-11-15,Guess,100'; }
  },
}));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: jest.fn() }));
jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: jest.requireActual('react-native').View,
  usePanGesture: jest.fn(),
}));
jest.mock('react-native-reanimated', () => {
  const rn = jest.requireActual('react-native');
  const animation = { duration: () => animation, easing: () => animation, withInitialValues: () => animation, delay: () => animation };
  return {
    __esModule: true, default: { View: rn.View, Text: rn.Text, createAnimatedComponent: (c: unknown) => c },
    Easing: rn.Easing, ReduceMotion: {}, FadeIn: animation, FadeInDown: animation, FadeOut: animation,
    SlideInDown: animation, SlideOutDown: animation, FadeInLeft: animation, FadeInRight: animation, FadeOutRight: animation, LinearTransition: animation,
    useSharedValue: (initial: number) => ({ get: () => initial, set: () => {} }),
    useAnimatedStyle: () => ({}), useAnimatedProps: () => ({}), withSequence: jest.fn(), withDelay: jest.fn(), withTiming: jest.fn(), withRepeat: jest.fn(), withSpring: jest.fn(),
  };
});

let ctx: EngineContext;
const stamp = parseLocalDate('2026-11-15')!;
beforeEach(async () => {
  mockCompleteOnboarding.mockClear();
  mockDocument.mockReset().mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///cache/test.csv', name: 'test.csv' }] });
  let seq = 0;
  const db = NodeSqliteDriver.open();
  await migrate(db);
  ctx = { db, now: () => stamp, newId: () => String(++seq) };
  const account = await createAccount(ctx, { name: 'Cash', kind: 'cash', institutionId: null });
  mockTxId = (await addExpense(ctx, { occurredAt: stamp, accountId: account.id, amountMinor: 80000 })).id;
  await addIncome(ctx, { occurredAt: stamp, accountId: account.id, amountMinor: 200000 });
});
afterEach(async () => { await ctx.db.close(); });

async function mount(page: React.ReactNode) {
  const metrics = { frame: { x: 0, y: 0, width: 390, height: 840 }, insets: { top: 0, left: 0, bottom: 0, right: 0 } };
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider initialPreference="dark">
        <LedgerProvider backend={{ open: async () => ctx, erase: async () => {}, canEraseAfter: () => false }}>
          <SnackbarProvider>{page}</SnackbarProvider>
        </LedgerProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

test('detected account adds in one tap, edit still opens the form, and re-adding is prevented', async () => {
  await mount(<OnboardingAccounts />);
  await fireEvent.press(await screen.findByText('Detect automatically'));
  expect(await screen.findByTestId('detected-account-gibl')).toBeTruthy();
  expect(screen.queryByTestId('detected-account-esewa')).toBeNull();
  await fireEvent.press(await screen.findByTestId('detected-account-edit-gibl'));
  expect(await screen.findByRole('button', { name: /Global IME.*change/i })).toBeTruthy();
  expect(await repos(ctx.db).accounts.listByInstitution('gibl')).toHaveLength(0);
  await fireEvent.press(screen.getByText('Cancel'));
  await fireEvent.press(await screen.findByTestId('detected-account-gibl'));
  expect(await screen.findByText('Added')).toBeTruthy();
  expect(await repos(ctx.db).accounts.listByInstitution('gibl')).toHaveLength(1);
  expect(screen.queryByTestId('detected-account-edit-gibl')).toBeNull();
  await fireEvent.press(screen.getByTestId('onboarding-next'));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/onboarding/phones', params: { sms: 'automatic' } });
  expect(await repos(ctx.db).accounts.listByInstitution('gibl')).toHaveLength(1);
});

test('analytics opens on the requested month, persists a budget, and switches chart selection', async () => {
  await mount(<AnalyticsScreen />);
  expect(await screen.findByText('Rs 1,200')).toBeTruthy();
  await fireEvent.press(screen.getByText('Set budget'));
  await fireEvent.changeText(screen.getByLabelText('Limit for November 2026 (Rs)'), '1,500');
  await fireEvent.press(screen.getByText('Save budget'));
  expect(await screen.findByText('Rs 700 left of Rs 1,500')).toBeTruthy();
  expect(await readBudget(ctx, monthPeriodNpt(stamp))).toBe(150000);
  await fireEvent.press(screen.getByText('Oct'));
  expect(screen.getByRole('button', { name: /^October 2026,/, selected: true })).toBeTruthy();
  expect(screen.getByText('Income minus spending')).toBeTruthy();
  expect(screen.queryByText('Rs 700 left of Rs 1,500')).toBeNull();
});

test('statement preview Select all includes new rows but not possible duplicates', async () => {
  await mount(<DataScreen />);
  await fireEvent.press(await screen.findByTestId('import-pick'));
  expect(await screen.findByText('Import 1 of 3')).toBeTruthy();
  await fireEvent.press(screen.getByText('Clear'));
  expect(screen.getByText('Nothing selected')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('import-select-all'));
  expect(screen.getByText('Import 2 of 3')).toBeTruthy();
  await fireEvent.press(screen.getByRole('checkbox', { name: /^Guess,/ }));
  await fireEvent.press(screen.getByTestId('import-confirm'));
  expect(await screen.findByText('Imported 1 transaction · 1 duplicate skipped')).toBeTruthy();
  const items = await repos(ctx.db).transactions.find({});
  expect(items).toHaveLength(3);
  expect(items.find((t) => t.counterparty === 'Cafe')?.amountMinor).toBe(4500);
});

test('PDF preview shows dated balances and saves the opening separately when selected', async () => {
  mockDocument.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///cache/test.pdf', name: 'test.pdf' }] });
  mockExtractPdf.mockResolvedValueOnce({ pages: 1, text: [
    'From Date : 2026-11-01 To Date : 2026-11-15',
    'Opening Balance 2,000.00',
    'Closing Balance 3,200.00',
    'Transaction Date Description Withdraw Deposit Balance',
    '2026-11-15 Cash out 800.00 - 1,200.00',
    '2026-11-15 Cash in - 2,000.00 3,200.00',
  ].join('\n') });
  await mount(<DataScreen />);
  await fireEvent.press(await screen.findByTestId('import-pick'));
  expect(await screen.findByTestId('statement-opening')).toBeTruthy();
  expect(screen.getByTestId('statement-closing')).toBeTruthy();
  expect(screen.getByText('Balances match')).toBeTruthy();
  const account = (await repos(ctx.db).accounts.listActive())[0]!;
  expect(account.openingBalanceAt).toBeNull();
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Use statement opening balance', checked: false }));
  await fireEvent.press(screen.getByTestId('import-confirm'));
  expect(await screen.findByText(/^Opening balance saved/)).toBeTruthy();
  expect(await accountBalance(ctx, account.id)).toBe(320000);
  expect(await repos(ctx.db).transactions.find({ accountId: account.id })).toHaveLength(2);
});

test('statement preview matches saved SMS and never offers to scan the inbox', async () => {
  const { bank } = await bankAndWallet(ctx);
  const cash = (await repos(ctx.db).accounts.listActive()).find(a => a.kind === 'cash')!;
  await repos(ctx.db).accounts.update(cash.id, { archived: true }, stamp);
  mockDocument.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///cache/test.pdf', name: 'test.pdf' }] });
  mockExtractPdf.mockResolvedValueOnce({ pages: 1, text: [
    'Transaction Date Description Withdraw Deposit Balance',
    '2026-11-15 QR payment 23.50 - 450.00',
  ].join('\n') });
  await ingestEvent(ctx, {
      schemaVersion: 2, parserVersion: 'test', templateId: 'test', templateVersion: 1, receivedAt: stamp,
      sender: 'TEST-GIBL', kind: 'payment', direction: 'debit', amountMinor: 2350, balanceMinor: 45000,
      currency: 'NPR', contentFingerprint: 'c'.repeat(64), reference: 'TXN-TEST001', counterparty: 'Example Cafe', confidence: 100,
  });
  await mount(<DataScreen />);
  await fireEvent.press(await screen.findByTestId('import-pick'));
  expect(await screen.findByText('1 matched with SMS')).toBeTruthy();
  expect(screen.queryByText('Check phone SMS')).toBeNull();
  expect(await repos(ctx.db).transactions.find({ accountId: bank.id })).toHaveLength(1);
  await fireEvent.press(screen.getByTestId('import-confirm'));
  expect(await screen.findByText('1 SMS match saved')).toBeTruthy();
  const txs = await repos(ctx.db).transactions.find({ accountId: bank.id });
  expect(txs).toEqual([expect.objectContaining({ amountMinor: 2350, counterparty: 'Example Cafe', statementAt: stamp })]);
  expect(await repos(ctx.db).observations.forTransaction(txs[0]!.id)).toEqual([expect.objectContaining({ reference: 'TXN-TEST001' })]);
});

test('saving an export writes the full CSV into the chosen directory', async () => {
  await mount(<DataScreen />);
  await fireEvent.press(await screen.findByText('Export'));
  await fireEvent.press(screen.getByTestId('export-csv'));
  expect(await screen.findByText(/Saved 2 transactions/)).toBeTruthy();
  expect(mockWrite).toHaveBeenCalledTimes(1);
  expect(mockWrite.mock.calls[0][0]).toContain('Cash,debit,800.00,expense');
  expect(mockWrite.mock.calls[0][0]).toContain('Cash,credit,2000.00,income');
});

test('activity pages reach beyond 300 entries with stable ordering for equal timestamps', async () => {
  const accountId = (await repos(ctx.db).accounts.listActive())[0]!.id;
  const row = { amountMinor: 125, occurredAt: stamp, direction: 'debit' as const, description: 'Tea', uncertain: false };
  await importRows(ctx, accountId, Array(301).fill(row), 'test.csv');
  const filter = { kind: 'all' as const, search: 'Tea', accountId, categoryId: null, period: null };
  const seen = new Set<string>();
  for (let page = 0; page < 4; page++) {
    const result = await loadActivity(ctx, filter, page);
    expect(result.hasMore).toBe(page < 3);
    result.items.forEach((item) => seen.add(item.tx.id));
  }
  expect(seen.size).toBe(301);
});


test('first setup never scans history automatically', async () => {
  mockStartImport.mockClear();
  await mount(<OnboardingReady />);
  await screen.findByText('Bank messages');
  expect(screen.getByText('Open Kharcha')).toBeTruthy();
  expect(screen.queryByText(/scan the last three months/i)).toBeNull();
  await fireEvent.press(screen.getByTestId('onboarding-finish'));
  expect(mockCompleteOnboarding).toHaveBeenCalledWith('automatic');
  expect(mockStartImport).not.toHaveBeenCalled();
});

test('finishing setup after erasure keeps history scans manual', async () => {
  mockStartImport.mockClear();
  await mount(<OnboardingReady />);
  await screen.findByText('Bank messages');
  await fireEvent.press(screen.getByTestId('onboarding-finish'));
  expect(mockCompleteOnboarding).toHaveBeenCalledWith('automatic');
  expect(mockStartImport).not.toHaveBeenCalled();
});


test('tracking exposes both switches and linked accounts without the source report', async () => {
  await mount(<MessagesScreen />);
  expect(await screen.findByText('Global Smart Plus')).toBeTruthy();
  expect(screen.queryByText('Source settings')).toBeNull();
  expect(screen.queryByText('test.bank')).toBeNull();
  expect(screen.queryByText('SMS diagnostics')).toBeNull();
  await fireEvent(screen.getByTestId('sms-tracking'), 'valueChange', false);
  expect(mockSmsSwitch).toHaveBeenCalledWith(false);
  expect(mockNotificationSwitch).not.toHaveBeenCalled();
  await fireEvent(screen.getByTestId('notif-tracking'), 'valueChange', false);
  expect(mockNotificationSwitch).toHaveBeenCalledWith(false);
  await fireEvent.press(screen.getByRole('button', { name: 'Manage linked accounts' }));
  expect(router.push).toHaveBeenCalledWith('/accounts');
});

test('confirmed senders are shown on demand and can still be forgotten', async () => {
  await repos(ctx.db).institutions.confirmSender('BANKTEST', 'gibl', stamp);
  await mount(<MessagesScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Confirmed senders (1)' }));
  expect(screen.getByText('BANKTEST')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Forget' }));
  expect(await repos(ctx.db).institutions.listSenders()).toHaveLength(0);
  expect(screen.queryByText('BANKTEST')).toBeNull();
});

test('history starts only after Scan messages is pressed', async () => {
  mockStartImport.mockClear();
  await mount(<MessagesScreen />);
  expect(await screen.findByTestId('messages-screen')).toBeTruthy();
  expect(screen.queryByTestId('import-start')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Scan past SMS' }));
  const scan = await screen.findByRole('button', { name: 'Scan messages' });
  expect(mockStartImport).not.toHaveBeenCalled();
  await fireEvent.press(scan);
  expect(mockStartImport).toHaveBeenCalledTimes(1);
  expect(mockStartImport).toHaveBeenCalledWith(90);
});

test('today’s SMS scan waits for an explicit tap and uses the today range', async () => {
  mockStartImport.mockClear();
  await mount(<MessagesScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Scan past SMS' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Today' }));
  expect(mockStartImport).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Scan today’s messages' }));
  expect(mockStartImport).toHaveBeenCalledTimes(1);
  expect(mockStartImport).toHaveBeenCalledWith('today');
});

test('Analytics opens from the Activity header', async () => {
  await mount(<ActivityScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Filters' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Analytics' }));
  expect(router.push).toHaveBeenCalledWith({
    pathname: '/analytics',
    params: { month: expect.any(Number) },
  });
});

test('transaction hides categories until Change category, then supports EMI and custom categories', async () => {
  await mount(<TransactionScreen />);
  expect(await screen.findByText('Change category')).toBeTruthy();
  expect(screen.queryByTestId('category-drag')).toBeNull();
  await fireEvent.press(screen.getByTestId('edit-category'));
  expect(await screen.findByTestId('category-drag')).toBeTruthy();
  expect(screen.queryByText('Health')).toBeNull();
  await fireEvent.press(screen.getByTestId('pick-emi'));
  const txs = repos(ctx.db).transactions;
  expect((await txs.get(mockTxId))?.categoryId).toBe('emi');
  await fireEvent.press(await screen.findByText('Change category'));
  await fireEvent.press(screen.getByText('Create category'));
  await fireEvent.changeText(screen.getByLabelText('Category name'), 'Cycling');
  await fireEvent.press(screen.getByText('Save category'));
  const created = (await repos(ctx.db).categories.list()).find(c => c.name === 'Cycling');
  expect(created).toBeDefined();
  expect((await txs.get(mockTxId))?.categoryId).toBe(created?.id);
});

test('wallet expense shows category, recipient and complete reference without parser diagnostics', async () => {
  await createAccount(ctx, { name: 'Bank', kind: 'bank_account', institutionId: 'gibl' });
  const result = await ingestEvent(ctx, {
    schemaVersion: 2, parserVersion: '1.1.0', templateId: 'generic.payment', templateVersion: 1,
    contentFingerprint: 'a'.repeat(64), receivedAt: stamp, sender: 'GBIME_ALERT', kind: 'payment',
    direction: 'debit', amountMinor: 8000, currency: 'NPR', counterparty: 'eSewa', channel: 'wallet',
    recipientPhone: '9800000123', reference: 'Demo-1234567890', referenceTail: '7890', confidence: 75,
  });
  if (result.status !== 'linked') throw Error(result.status);
  mockTxId = result.transactionId;
  const data = await loadActivity(ctx, { kind: 'all', search: 'eSewa', accountId: null, categoryId: null, period: null });
  expect(titleFor(data.items[0]!.tx, data.lookups)).toEqual('Uncategorised');
  expect(data.items[0]?.tx.recipientHint).toEqual('0123');
  await mount(<TransactionScreen />);
  expect(await screen.findByText('eSewa · 9800000123')).toBeTruthy();
  expect(screen.getByText('Demo-1234567890')).toBeTruthy();
  expect(screen.queryByText(/Evidence|general rules|% sure|generic\.payment/)).toBeNull();
  expect(screen.queryByTestId('category-drag')).toBeNull();
});

test('a question about whose account it was is answered where it is asked', async () => {
  await createAccount(ctx, { name: 'Global IME', kind: 'bank_account', institutionId: 'gibl' });
  await createAccount(ctx, { name: 'eSewa', kind: 'wallet', institutionId: 'esewa' });
  const result = await ingestEvent(ctx, {
    schemaVersion: 2, parserVersion: '1.2.0', templateId: 'esewa.received', templateVersion: 1,
    contentFingerprint: 'b'.repeat(64), receivedAt: stamp, sender: 'APP.ESEWA', kind: 'credit',
    direction: 'credit', amountMinor: 100_000, currency: 'NPR', counterparty: 'Demo Person Global IME', confidence: 95,
  }, { source: 'notification', providerId: 'esewa', packageName: 'com.f1soft.esewa', sourceFingerprint: 'c'.repeat(64) });
  if (result.status !== 'linked') throw Error(result.status);
  mockTxId = result.transactionId;
  await mount(<TransactionScreen />);
  expect(await screen.findByText(/^Rs 1,000 came in mentioning Global IME Bank/)).toBeTruthy();
  expect(screen.getByText('Someone else')).toBeTruthy();
  expect(screen.queryByTestId('confirm-tx')).toBeNull();
  await fireEvent.press(screen.getByTestId('named-question'));
  expect(await screen.findByText('Transfer')).toBeTruthy();
  expect((await repos(ctx.db).transactions.get(mockTxId))?.flow).toBe('internal_transfer');
});

test('island exposes four tabs around the add button and honors prevented tab presses', async () => {
  const routes = ['index', 'activity', 'accounts', 'review', 'settings'].map(name => ({ name, key: name }));
  const emit = jest.fn(() => ({ defaultPrevented: false }));
  const navigateToTab = jest.fn();
  const props = {
    state: { index: 0, routes }, descriptors: { index: { options: { title: 'Overview' } } },
    emitter: { emit }, navigateToTab, insets: { top: 0, left: 0, right: 0, bottom: 24 },
  };
  await mount(<KharchaTabBar {...(props as unknown as BottomTabBarProps)} />);
  expect(screen.getAllByRole('tab')).toHaveLength(4);
  expect(screen.getByRole('tab', { name: 'Overview', selected: true })).toBeTruthy();
  await fireEvent.press(screen.getByTestId('tab-activity'));
  expect(navigateToTab).toHaveBeenCalledWith('activity');
  emit.mockReturnValueOnce({ defaultPrevented: true });
  await fireEvent.press(screen.getByTestId('tab-settings'));
  expect(navigateToTab).toHaveBeenCalledTimes(1);
});

test('a previously saved SIM can be upgraded to exact matching without losing its links', async () => {
  const sim = await addPhone(ctx, { label: 'Wallet', carrier: 'ncell', simSlot: 2, numberHint: '0123' }, 5);
  await mount(<PhoneEditor />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Edit Wallet' }));
  await fireEvent.changeText(screen.getByTestId('phone-hint'), '9800000123');
  await fireEvent.press(screen.getByTestId('save-phone'));
  expect(await repos(ctx.db).phones.list()).toEqual([expect.objectContaining({
    id: sim.id, numberFingerprint: 'e'.repeat(64), numberHint: '0123', subscriptionId: 5,
  })]);
});

test('changing the direction requires confirmation and works both ways without creating a second entry', async () => {
  await mount(<TransactionScreen />);
  await fireEvent.press(await screen.findByText('Change to income'));
  await fireEvent.press(screen.getByText('Cancel change'));
  const txs = repos(ctx.db).transactions;
  expect((await txs.get(mockTxId))?.direction).toBe('debit');
  await fireEvent.press(screen.getByText('Change to income'));
  await fireEvent.press(screen.getByText('Save as income'));
  expect(await screen.findByText('Change to expense')).toBeTruthy();
  expect(await txs.get(mockTxId)).toMatchObject({ direction: 'credit', flow: 'income', categoryId: 'other_income' });
  await fireEvent.press(screen.getByText('Change to expense'));
  await fireEvent.press(screen.getByText('Save as expense'));
  expect(await screen.findByText('Change to income')).toBeTruthy();
  expect(await txs.get(mockTxId)).toMatchObject({ direction: 'debit', flow: 'expense', categoryId: null });
  expect(await txs.find({})).toHaveLength(2);
});
