import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ReviewScreen from '../../app/(tabs)/review';
import { CATEGORY } from '../../domain/categories';
import { monthPeriodNpt } from '../../domain/time';
import { minor } from '../../domain/money';
import type { EngineContext } from '../../engine/context';
import { addExpense, addTransfer, createAccount, createCategory, createCategoryForTransaction, resolveWaitingMessages } from '../../services/ledger';
import { LedgerProvider } from '../../state/LedgerProvider';
import type { SqlExecutor } from '../../storage/driver';
import { migrate } from '../../storage/migrations';
import { repos } from '../../storage/repositories';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { ingest } from '../../test-support/seed';
import { ThemeProvider } from '../../theme/ThemeProvider';
import { loadOverview, loadReview } from '../loaders';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('react-native-worklets', () => ({ scheduleOnRN: jest.fn() }));
jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: jest.requireActual('react-native').View,
  usePanGesture: jest.fn(),
}));
jest.mock('../../../modules/kharcha-sms-parser', () => ({ __esModule: true, default: null }));
jest.mock('react-native-reanimated', () => {
  const rn = jest.requireActual('react-native');
  const animation = { duration: () => animation, easing: () => animation };
  return {
    __esModule: true, default: { View: rn.View, Text: rn.Text, createAnimatedComponent: (c: unknown) => c },
    Easing: rn.Easing, ReduceMotion: {}, FadeIn: animation, FadeOut: animation,
    FadeOutRight: animation, LinearTransition: animation,
    useSharedValue: (initial: number) => ({ get: () => initial, set: () => {} }),
    useAnimatedStyle: () => ({}), useAnimatedProps: () => ({}), withTiming: jest.fn(), withRepeat: jest.fn(), withSequence: jest.fn(), withSpring: jest.fn(),
  };
});

const date = Date.UTC(2026, 11, 14);
let ctx: EngineContext;
let accountId: string;

beforeEach(async () => {
  const db = NodeSqliteDriver.open();
  await migrate(db);
  let nextId = 0;
  ctx = { db, now: () => date, newId: () => String(++nextId) };
  const account = await createAccount(ctx, { name: 'Bank', kind: 'cash', institutionId: null });
  accountId = account.id;
});

afterEach(async () => { await ctx.db.close(); });

async function seed(count: number, reviewed: number) {
  await ctx.db.transaction(async (sql) => {
    const r = repos(sql);
    for (let i = 0; i < count; i++) {
      const id = `payment-${i}`;
      const time = date + i;
      await r.transactions.insert({
        id, accountId, amountMinor: minor(80_000), occurredAt: time, createdAt: time, updatedAt: time,
        direction: 'debit', currency: 'NPR', flow: 'expense', kind: 'purchase', categoryId: CATEGORY.otherExpense,
        merchantId: null, counterparty: null, note: null, source: 'sms', confidence: 'needs_review',
        linkedTransactionId: null, transferId: null, deleted: false,
      });
      if (i >= count - reviewed) {
        await r.reviews.open({
          id: `review-${i}`, kind: 'low_confidence', transactionId: id, relatedTransactionId: null,
          observationId: null, message: 'Check this payment', createdAt: time,
        });
      }
    }
  });
}

function countDatabaseReads() {
  const db = ctx.db;
  let reads = 0;
  const countReads = (sql: SqlExecutor): SqlExecutor => ({
    first: (query, params) => { reads++; return sql.first(query, params); },
    all: (query, params) => { reads++; return sql.all(query, params); },
    run: sql.run.bind(sql),
    exec: sql.exec.bind(sql),
  });
  return {
    ctx: {
      ...ctx,
      db: { ...countReads(db), transaction: <T,>(fn: (sql: SqlExecutor) => Promise<T>) => db.transaction((sql) => fn(countReads(sql))), close: () => db.close() },
    },
    get reads() { return reads; },
  };
}

test('opening a large review queue uses a bounded number of SQLite reads', async () => {
  await seed(400, 300);
  const counted = countDatabaseReads();
  const data = await loadReview(counted.ctx);
  expect(counted.reads).toBe(6);
  expect(data.entries).toHaveLength(300);
  expect(data.entries[0]?.tx?.id).toBe('payment-399');
  expect(data.guessed).toHaveLength(0);
  const overview = await loadOverview(ctx, monthPeriodNpt(date));
  expect(overview.spending.totalMinor).toBe(400 * 80_000);
  expect(await repos(ctx.db).reviews.countPending()).toBe(300);
});

test('the batched queue retains related payments, transfer details and unknown-account observations', async () => {
  await seed(2, 0);
  const other = await createAccount(ctx, { name: 'Wallet', kind: 'wallet', institutionId: 'esewa' });
  const transfer = await addTransfer(ctx, { fromAccountId: accountId, toAccountId: other.id, occurredAt: date, amountMinor: 80_000 });
  const unknown = await ingest(ctx, {
    sender: 'SAMPLEBANK', receivedAt: date, kind: 'debit', direction: 'debit', amountMinor: minor(2000), counterparty: null,
  });
  expect(unknown.status).toBe('unresolved_account');

  const r = repos(ctx.db);
  await r.reviews.open({
    id: 'duplicate', kind: 'possible_duplicate', transactionId: 'payment-1', relatedTransactionId: 'payment-0',
    observationId: null, message: 'Check for duplicates', createdAt: date,
  });
  await r.reviews.open({
    id: 'transfer', kind: 'inferred_transfer', transactionId: transfer.debit.id, relatedTransactionId: null,
    observationId: null, message: 'Check transfer', createdAt: date,
  });
  const queue = await loadReview(ctx);
  expect(queue.entries).toEqual(expect.arrayContaining([
    expect.objectContaining({ item: expect.objectContaining({ id: 'duplicate' }), related: expect.objectContaining({ id: 'payment-0' }) }),
    expect.objectContaining({ item: expect.objectContaining({ id: 'transfer' }), transfer: expect.objectContaining({ amountMinor: 80_000 }) }),
    expect.objectContaining({
      item: expect.objectContaining({ kind: 'unknown_account' }),
      observation: expect.objectContaining({ sender: 'SAMPLEBANK', amountMinor: 2000 }),
    }),
  ]));
});

async function openReview() {
  const metrics = { frame: { x: 0, y: 0, width: 390, height: 840 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
  await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider forceReducedMotion>
        <LedgerProvider backend={{ open: async () => ctx, erase: async () => {}, canEraseAfter: () => false }}>
          <ReviewScreen />
        </LedgerProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

test('the initial Review screen leaves offscreen rows and category grids unmounted', async () => {
  for (let i = 0; i < 40; i++) await seedGuessed(`payment-${String(i).padStart(2, '0')}`, CATEGORY.shopping, 'keyword');
  await openReview();
  await screen.findByTestId('guessed-payment-39');
  expect(screen.queryByTestId('guessed-payment-00')).toBeNull();
  expect(screen.queryByTestId('category-picker')).toBeNull();
  const button = screen.getAllByRole('button', { name: 'Choose category' })[0]!;
  await fireEvent.press(button);
  expect(screen.getAllByTestId('category-picker')).toHaveLength(1);
  await fireEvent.press(screen.getByRole('radio', { name: 'Food & dining' }));
  const transaction = await repos(ctx.db).transactions.get('payment-39');
  expect(transaction?.categoryId).toBe(CATEGORY.food);
  expect(screen.queryByTestId('guessed-payment-39')).toBeNull();
});

test('a filter resets when its last item is resolved', async () => {
  await seed(2, 1);
  await seedGuessed('guessed-fallback', CATEGORY.food, 'keyword');
  await openReview();
  await fireEvent.press(await screen.findByRole('button', { name: 'Worth a check, 1' }));
  await fireEvent.press(screen.getByRole('button', { name: 'It’s right' }));
  expect(await screen.findByTestId('guessed-guessed-fallback')).toBeTruthy();
});


test('the app opens while startup message recovery is waiting for SQLite', async () => {
  let release = () => {};
  const gate = new Promise<void>((done) => { release = done; });
  const transaction = ctx.db.transaction.bind(ctx.db);
  const db = jest.spyOn(ctx.db, 'transaction').mockImplementation(async (fn) => {
    await gate;
    return transaction(fn);
  });

  try {
    await render(
      <ThemeProvider forceReducedMotion>
        <LedgerProvider backend={{ open: async () => ctx, erase: async () => {}, canEraseAfter: () => false }}>
          <Text>Home is open</Text>
        </LedgerProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByText('Home is open')).toBeTruthy();
  } finally {
    db.mockRestore();
    release();
  }
});

async function seedWaitingAlerts(count: number) {
  await ingest(ctx, {
    sender: 'SAMPLEBANK', receivedAt: date, kind: 'debit', direction: 'debit', amountMinor: minor(2000), counterparty: null,
  });
  const waiting = (await repos(ctx.db).reviews.listOpen())[0]!;
  const sample = (await repos(ctx.db).observations.get(waiting.observationId!))!;
  await ctx.db.transaction(async (sql) => {
    const r = repos(sql);
    for (let i = 1; i < count; i++) {
      const id = `observation-${i}`;
      await r.observations.insert({ ...sample, id, contentFingerprint: (i + 1000).toString(16).padStart(64, '0'), receivedAt: date + i });
      await r.reviews.open({ ...waiting, id: `unmatched-${i}`, observationId: id, createdAt: date + i });
    }
  });
}

test('rechecking 300 alerts from the same unmatched sender keeps the reads bounded', async () => {
  await seedWaitingAlerts(300);
  const counted = countDatabaseReads();
  expect(await resolveWaitingMessages(counted.ctx, new AbortController().signal)).toBe(0);
  // 25 waiting-alert reads + 1 bounded transfer-reconciliation sweep read.
  expect(counted.reads).toBe(26);
  expect(await repos(ctx.db).reviews.countPending()).toBe(300);
});

test('startup recovery can stop between batches and resume without duplicating payments', async () => {
  const account = await createAccount(ctx, { name: 'Global IME', kind: 'bank_account', institutionId: 'gibl' });
  await seedWaitingAlerts(26);
  await repos(ctx.db).institutions.confirmSender('SAMPLEBANK', 'gibl', date);

  const stop = new AbortController();
  const transaction = ctx.db.transaction.bind(ctx.db);
  const spy = jest.spyOn(ctx.db, 'transaction').mockImplementation(async (fn) => {
    const result = await transaction(fn);
    stop.abort();
    return result;
  });
  try {
    expect(await resolveWaitingMessages(ctx, stop.signal)).toBe(25);
  } finally {
    spy.mockRestore();
  }

  expect(await repos(ctx.db).reviews.waitingAccountIds()).toHaveLength(1);
  const next = new AbortController();
  expect(await resolveWaitingMessages(ctx, next.signal)).toBe(1);
  expect(await resolveWaitingMessages(ctx, next.signal)).toBe(0);
  expect(await repos(ctx.db).transactions.find({ accountId: account.id })).toHaveLength(26);
});


test('a guessed spending category can be changed to a reusable custom category', async () => {
  await seedGuessed('payment-0', CATEGORY.shopping, 'keyword');
  await openReview();
  await fireEvent.press(await screen.findByRole('button', { name: 'Choose category' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Create category' }));
  await fireEvent.changeText(screen.getByLabelText('Category name'), '  Bike   repairs  ');
  await fireEvent.press(screen.getByRole('button', { name: 'Save category' }));
  expect(await screen.findByText('All clear')).toBeTruthy();

  const r = repos(ctx.db);
  const categories = await r.categories.list();
  const category = categories.find((entry) => entry.name === 'Bike repairs');
  expect(category).toMatchObject({ kind: 'expense', isBuiltin: false });
  expect(await r.transactions.get('payment-0')).toMatchObject({ categoryId: category!.id, confidence: 'user_verified' });
});


test('duplicate category names leave the reviewed transaction and category list unchanged', async () => {
  await seed(1, 0);
  const category = await createCategory(ctx, 'Bike repairs', 'expense');
  await expect(createCategoryForTransaction(ctx, 'payment-0', ' bike  REPAIRS ')).rejects.toThrow('already exists');
  await expect(createCategoryForTransaction(ctx, 'missing', 'Another category')).rejects.toThrow('Choose an expense or income');
  const r = repos(ctx.db);
  const custom = (await r.categories.list()).filter((entry) => !entry.isBuiltin);
  expect(custom).toEqual([category]);
  expect(await r.transactions.get('payment-0')).toMatchObject({ categoryId: CATEGORY.otherExpense });
});

async function seedGuessed(id: string, categoryId: string, source: 'keyword' | 'merchant') {
  await repos(ctx.db).transactions.insert({
    id, accountId, amountMinor: minor(50_000), occurredAt: date, createdAt: date, updatedAt: date,
    direction: 'debit', currency: 'NPR', flow: 'expense', kind: 'purchase', categoryId, categorySource: source,
    merchantId: null, counterparty: 'Himalayan Cafe', note: null, source: 'sms', confidence: 'confirmed',
    linkedTransactionId: null, transferId: null, deleted: false,
  });
}

test('keyword-guessed categories wait in Review; merchant-learned ones do not', async () => {
  await seedGuessed('guessed-1', CATEGORY.food, 'keyword');
  await seedGuessed('learned-1', CATEGORY.food, 'merchant');
  const data = await loadReview(ctx);
  expect(data.guessed.map((tx) => tx.id)).toEqual(['guessed-1']);
  expect(await repos(ctx.db).reviews.countPending()).toBe(1);

  await openReview();
  expect(await screen.findByTestId('guessed-guessed-1')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('guessed-right-guessed-1'));
  expect(await screen.findByText('All clear')).toBeTruthy();
  expect(await repos(ctx.db).transactions.get('guessed-1')).toMatchObject({
    categoryId: CATEGORY.food, categorySource: 'user', confidence: 'user_verified',
  });
});

test('an expense with no category appears in Review until the user files it', async () => {
  const payment = await addExpense(ctx, { accountId, occurredAt: date, amountMinor: 80_000 });
  expect(payment.categoryId).toBeNull();
  expect((await loadOverview(ctx, monthPeriodNpt(date))).spending).toMatchObject({
    totalMinor: 80_000, byCategory: [{ categoryId: 'uncategorised', amountMinor: 80_000 }],
  });
  expect(await repos(ctx.db).reviews.countPending()).toBe(1);
  await openReview();
  expect(await screen.findByTestId(`uncategorised-${payment.id}`)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Choose category' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Food & dining' }));
  expect(await screen.findByText('All clear')).toBeTruthy();
  expect(await repos(ctx.db).reviews.countPending()).toBe(0);
  expect(await repos(ctx.db).transactions.get(payment.id)).toMatchObject({ categoryId: CATEGORY.food, amountMinor: 80_000 });
});
