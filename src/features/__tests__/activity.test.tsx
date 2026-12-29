import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState, type ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import AccountsScreen from '../../app/(tabs)/accounts';
import ActivityScreen from '../../app/(tabs)/activity';
import { CATEGORY } from '../../domain/categories';
import type { Account, Transaction } from '../../domain/models';
import { minor } from '../../domain/money';
import { startOfDayNpt } from '../../domain/time';
import type { EngineContext } from '../../engine/context';
import { addExpense, addIncome, addTransfer, createAccount, setExcluded } from '../../services/ledger';
import { getSetting, SETTING } from '../../services/manage';
import { AmountVisibilityContext, useAmountVisibility } from '../../state/amountVisibility';
import { AppStateProvider, useAppState } from '../../state/AppState';
import { LedgerProvider } from '../../state/LedgerProvider';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { palettes } from '../../theme/tokens';
import { ThemeProvider, useTheme } from '../../theme/ThemeProvider';
import { SnackbarProvider } from '../../ui/Snackbar';
import { Txt } from '../../ui/Text';
import { loadActivity, type ActivityFilter } from '../loaders';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useLocalSearchParams: () => ({}) }));
jest.mock('../../../modules/kharcha-sms-parser', () => ({ __esModule: true, default: null }));
jest.mock('../CaptureHealth', () => ({ useCaptureHealth: () => ({ health: null }), AlertReview: () => null }));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: jest.fn() }));
jest.mock('react-native-reanimated', () => {
  const rn = jest.requireActual('react-native');
  const animation = { duration: () => animation, easing: () => animation, withInitialValues: () => animation, delay: () => animation };
  return {
    __esModule: true, default: { View: rn.View, Text: rn.Text, createAnimatedComponent: (c: unknown) => c },
    Easing: rn.Easing, ReduceMotion: {}, FadeIn: animation, FadeInDown: animation, FadeOut: animation,
    FadeOutRight: animation, LinearTransition: animation,
    useSharedValue: (initial: number) => ({ get: () => initial, set: () => {}, value: initial }),
    useAnimatedStyle: () => ({}), useAnimatedProps: () => ({}), withTiming: jest.fn(), withSpring: jest.fn(),
    withSequence: jest.fn(), withDelay: jest.fn(), withRepeat: jest.fn(), interpolateColor: jest.fn(),
  };
});

// 12:00 on Sunday 20 December 2026, Nepal time.
const NOW = Date.parse('2026-12-20T06:15:00.000Z');
const HOUR = 3_600_000;
let ctx: EngineContext;
let bank: Account;
let wallet: Account;
let transfer: { debit: Transaction; credit: Transaction };

beforeEach(async () => {
  jest.spyOn(Date, 'now').mockReturnValue(NOW);
  const db = NodeSqliteDriver.open();
  await migrate(db);
  let seq = 0;
  ctx = { db, now: () => NOW, newId: () => `id-${String(++seq).padStart(3, '0')}` };
  bank = await createAccount(ctx, { name: 'Global IME', kind: 'bank_account', institutionId: null });
  wallet = await createAccount(ctx, { name: 'eSewa', kind: 'wallet', institutionId: null });
  // Today: spend 1,200, earn 500, move 5,000 bank -> wallet with a 10 fee, a 100 refund, an excluded 300.
  await addExpense(ctx, { occurredAt: NOW - HOUR, accountId: bank.id, amountMinor: 120_000, categoryId: CATEGORY.food, counterparty: 'Bhatbhateni' });
  await addIncome(ctx, { occurredAt: NOW - 2 * HOUR, accountId: bank.id, amountMinor: 50_000 });
  transfer = await addTransfer(ctx, { fromAccountId: bank.id, toAccountId: wallet.id, occurredAt: NOW - 3 * HOUR, amountMinor: 500_000, feeMinor: 1_000 });
  await repos(ctx.db).transactions.insert({
    id: 'refund-1', accountId: wallet.id, direction: 'credit', amountMinor: minor(10_000), currency: 'NPR', occurredAt: NOW - 4 * HOUR,
    flow: 'refund', kind: 'refund', categoryId: null, merchantId: null, counterparty: 'Daraz', note: null, source: 'manual',
    confidence: 'user_verified', linkedTransactionId: null, transferId: null, deleted: false, createdAt: NOW, updatedAt: NOW,
  });
  const left = await addExpense(ctx, { occurredAt: NOW - 5 * HOUR, accountId: bank.id, amountMinor: 30_000 });
  await setExcluded(ctx, left.id, true);
  // Yesterday: spend 200.
  await addExpense(ctx, { occurredAt: NOW - 24 * HOUR, accountId: wallet.id, amountMinor: 20_000, categoryId: CATEGORY.food });
});

afterEach(async () => {
  jest.restoreAllMocks();
  await ctx.db.close();
});

const filter = (f: Partial<ActivityFilter>): ActivityFilter => ({ kind: 'all', search: '', accountId: null, categoryId: null, period: null, ...f });

test('All shows one transfer with its fee inline alongside ordinary payments', async () => {
  const { items } = await loadActivity(ctx, filter({}));
  const ids = items.map((i) => i.tx.id);
  expect(ids).not.toContain(transfer.credit.id);
  expect(items.filter((i) => i.kind === 'transfer')).toHaveLength(1);
  expect(items.find((i) => i.tx.id === transfer.debit.id)).toMatchObject({ kind: 'transfer', transfer: { feeMinor: 1_000 } });
  expect(items.map((i) => i.tx.flow)).toEqual(expect.arrayContaining(['expense', 'income', 'refund', 'excluded']));
});

test('Transfers shows each transfer once, by either account and by name', async () => {
  const { items } = await loadActivity(ctx, filter({ kind: 'transfers' }));
  expect(items).toHaveLength(1);
  expect(items[0]).toMatchObject({ kind: 'transfer', tx: { id: transfer.debit.id }, transfer: { amountMinor: 500_000, feeMinor: 1_000 } });
  expect((await loadActivity(ctx, filter({ search: 'esewa' }))).items.filter(i => i.kind === 'transfer')).toHaveLength(1);

  for (const accountId of [bank.id, wallet.id]) {
    expect((await loadActivity(ctx, filter({ kind: 'transfers', accountId }))).items).toHaveLength(1);
  }
  expect((await loadActivity(ctx, filter({ kind: 'transfers', search: 'esewa' }))).items).toHaveLength(1);
  expect((await loadActivity(ctx, filter({ kind: 'transfers', search: 'Bhatbhateni' }))).items).toHaveLength(0);
  // Searching All never brings the transfer back as money in or out.
  expect((await loadActivity(ctx, filter({ search: 'Bhatbhateni' }))).items.map((i) => i.kind)).toEqual(['tx']);
});

test('All matches the receiving account and Spending includes just the fee', async () => {
  const wallets = await loadActivity(ctx, filter({ accountId: wallet.id }));
  expect(wallets.items.map((i) => i.tx.id)).not.toContain(transfer.credit.id);
  expect(wallets.items.map(i => i.tx.id)).toContain(transfer.debit.id);
  const spending = await loadActivity(ctx, filter({ kind: 'spending' }));
  expect(spending.items.map((i) => i.kind).sort()).toEqual(['fee', 'tx', 'tx']);
});

test('Needs review still lists flagged rows, transfer legs included', async () => {
  await repos(ctx.db).transactions.update(transfer.credit.id, { confidence: 'needs_review' }, NOW);
  const { items } = await loadActivity(ctx, filter({ kind: 'review' }));
  expect(items.map((i) => i.tx.id)).toEqual([transfer.credit.id]);
});

async function mount(page: ReactNode, hidden: boolean, mode: 'light' | 'dark' = 'light') {
  const metrics = { frame: { x: 0, y: 0, width: 390, height: 840 }, insets: { top: 0, left: 0, bottom: 0, right: 0 } };
  const setHidden = jest.fn(async () => undefined);
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider initialPreference={mode} forceReducedMotion>
        <LedgerProvider backend={{ open: async () => ctx, erase: async () => {}, canEraseAfter: () => false }}>
          <AmountVisibilityContext.Provider value={{ hidden, setHidden }}>
            <SnackbarProvider>{page}</SnackbarProvider>
          </AmountVisibilityContext.Provider>
        </LedgerProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
  return setHidden;
}

test('Activity keeps amounts visible while they are hidden, without day totals and one row per transfer', async () => {
  await mount(<ActivityScreen />, true);
  const today = startOfDayNpt(NOW);
  expect(await screen.findByText('Today')).toBeTruthy();
  expect(screen.getByText('Yesterday')).toBeTruthy();
  expect(screen.getByTestId(`day-${today}`).props.accessibilityLabel).toBe('Today');
  expect(screen.queryByText('Money in')).toBeNull();
  expect(screen.queryByText('Spent')).toBeNull();
  expect(screen.getByText('Global IME → Bhatbhateni')).toBeTruthy();
  expect(screen.getByText('Daraz → eSewa')).toBeTruthy();
  expect(screen.getByTestId(`route-${transfer.debit.id}`)).toBeTruthy();
  expect(screen.getByText('+Rs 500')).toHaveStyle({ color: palettes.day.income });
  expect(screen.getByText('+Rs 100')).toHaveStyle({ color: palettes.day.income });
  expect(screen.getByText('−Rs 1,200')).toHaveStyle({ color: palettes.day.danger });
  expect(screen.getByText('Rs 300')).toHaveStyle({ color: palettes.day.inkMuted });
  expect(screen.getByText(/Transfer · fee Rs 10/)).toBeTruthy();
  expect(screen.queryByText('+Rs 5,000')).toBeNull();
  expect(screen.queryByText('Rs ••••')).toBeNull();

  await fireEvent.press(screen.getByTestId('kind-transfers'));
  expect(await screen.findByText('Global IME → eSewa')).toBeTruthy();
  expect(screen.getByTestId(`transfer-amount-${transfer.debit.id}`).props.children).toBe('Rs 5,000');
  expect(screen.queryByTestId(`transfer-${transfer.credit.id}`)).toBeNull();
  expect(screen.queryByTestId(`day-totals-${today}`)).toBeNull();
});

test('Activity uses the night palette for signed rows and separates transfer fees in Spending', async () => {
  await mount(<ActivityScreen />, false, 'dark');
  expect(await screen.findByText('+Rs 500')).toHaveStyle({ color: palettes.night.income });
  expect(screen.getByText('−Rs 1,200')).toHaveStyle({ color: palettes.night.danger });
  await fireEvent.press(screen.getByTestId('kind-spending'));
  expect(await screen.findByText('−Rs 10')).toHaveStyle({ color: palettes.night.danger });
});

test('Accounts masks every amount while hidden and keeps the eye to turn them back on', async () => {
  const setHidden = await mount(<AccountsScreen />, true);
  expect(await screen.findByTestId(`account-row-${bank.id}`)).toBeTruthy();
  expect(screen.getAllByText('Rs ••••').length).toBeGreaterThanOrEqual(3);
  expect(screen.queryByText(/Rs \d/)).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Show amounts' }));
  expect(setHidden).toHaveBeenCalledWith(false);
});

test('Accounts shows amounts when not hidden', async () => {
  await mount(<AccountsScreen />, false);
  expect(await screen.findByTestId(`account-row-${bank.id}`)).toBeTruthy();
  expect(screen.queryByText('Rs ••••')).toBeNull();
  expect(screen.getByRole('button', { name: 'Hide amounts' })).toBeTruthy();
});

function Probe() {
  const { hidden, setHidden } = useAmountVisibility();
  const [, force] = useState(0);
  return (
    <Txt testID="probe" onPress={() => void setHidden(!hidden).then(() => force((n) => n + 1))}>
      {hidden ? 'hidden' : 'shown'}
    </Txt>
  );
}

test('the hide-amounts choice is saved and comes back after a restart', async () => {
  const tree = () => (
    <ThemeProvider initialPreference="light" forceReducedMotion>
      <LedgerProvider backend={{ open: async () => ctx, erase: async () => {}, canEraseAfter: () => false }}>
        <AppStateProvider>
          <Probe />
        </AppStateProvider>
      </LedgerProvider>
    </ThemeProvider>
  );
  const first = await render(tree());
  expect((await screen.findByTestId('probe')).props.children).toBe('shown');
  await act(async () => { fireEvent.press(screen.getByTestId('probe')); });
  expect(screen.getByTestId('probe').props.children).toBe('hidden');
  expect(await getSetting(ctx, SETTING.hideAmounts)).toBe('1');
  await first.unmount();
  await render(tree());
  expect((await screen.findByTestId('probe')).props.children).toBe('hidden');
});

test('rapid mode changes show and persist the last choice', async () => {
  function Toggle() {
    const { setAppearance } = useAppState();
    const { mode } = useTheme();
    return <Txt testID="switch" onPress={async () => {
      await Promise.all([setAppearance('dark'), setAppearance('light'), setAppearance('dark')]);
    }}>{mode}</Txt>;
  }
  await render(
    <ThemeProvider initialPreference="light" forceReducedMotion>
      <LedgerProvider backend={{ open: async () => ctx, erase: async () => {}, canEraseAfter: () => false }}>
        <AppStateProvider><Toggle /></AppStateProvider>
      </LedgerProvider>
    </ThemeProvider>,
  );
  await fireEvent.press(await screen.findByTestId('switch'));
  expect(screen.getByTestId('switch').props.children).toBe('dark');
  expect(await getSetting(ctx, SETTING.appearance)).toBe('dark');
});
