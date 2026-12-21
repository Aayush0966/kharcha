import { minor } from '../../domain/money';
import { DAY, monthPeriodNpt, parseLocalDate, startOfDayNpt } from '../../domain/time';
import { budgetKey } from '../../engine/analytics';
import type { EngineContext } from '../../engine/context';
import { migrate } from '../../storage/migrations';
import { NodeSqliteDriver } from '../../storage/testing/nodeSqliteDriver';
import { deleteGoal, goalPlan, listGoals, loadGoal, moveGoalMoney, saveGoal, showOnWidget, widgetGoal } from '../goals';
import { addExpense, createAccount } from '../ledger';
import { setSetting } from '../manage';
import { buildWidgetSnapshot, DAYS_AHEAD } from '../widgets';

const now = parseLocalDate('2026-12-22')!;
const look = { mode: 'system', accent: { light: '#075C56', dark: '#8FE6CF' }, hidden: false } as const;
let ctx: EngineContext;
let account: string;

beforeEach(async () => {
  let id = 0;
  const db = NodeSqliteDriver.open();
  await migrate(db);
  ctx = { db, now: () => now, newId: () => `g-${++id}` };
  account = (await createAccount(ctx, { name: 'Cash', kind: 'cash', institutionId: null })).id;
});
afterEach(async () => ctx.db.close());

const laptop = { name: ' New laptop ', targetMinor: 12_000_000, dueAt: parseLocalDate('2027-04-30') };
const spend = (amountMinor: number, daysAgo: number) =>
  addExpense(ctx, { accountId: account, amountMinor, occurredAt: now - daysAgo * DAY });

test('counts what is put aside and never takes out more than that', async () => {
  const id = await saveGoal(ctx, laptop);
  await moveGoalMoney(ctx, id, 8_000_000);
  await moveGoalMoney(ctx, id, -200_000);
  await expect(moveGoalMoney(ctx, id, -7_800_001)).rejects.toThrow('more than you have put aside');
  const { goal, entries } = await loadGoal(ctx, id);
  expect(goal).toMatchObject({ name: 'New laptop', savedMinor: 7_800_000 });
  expect(entries.map((e) => e.amountMinor)).toEqual([-200_000, 8_000_000]);
  expect(goalPlan(goal, now)).toEqual({ kind: 'monthly', perMonth: 1_050_000, months: 4 });
  await deleteGoal(ctx, id);
  expect(await ctx.db.all('SELECT * FROM goal_entries')).toEqual([]);
});

test('plans for goals that are finished, open-ended, late or due this month', () => {
  const goal = (savedMinor: number, dueAt: string | null) =>
    ({ targetMinor: minor(10_000), savedMinor: minor(savedMinor), dueAt: dueAt && parseLocalDate(dueAt) }) as Parameters<typeof goalPlan>[0];
  expect(goalPlan(goal(10_000, '2026-01-01'), now)).toEqual({ kind: 'reached' });
  expect(goalPlan(goal(0, null), now)).toEqual({ kind: 'no_date' });
  expect(goalPlan(goal(0, '2026-12-21'), now)).toEqual({ kind: 'late', remaining: 10_000 });
  expect(goalPlan(goal(0, '2026-12-22'), now)).toEqual({ kind: 'this_month', remaining: 10_000 });
});

test('rejects a goal without a name or an amount', async () => {
  await expect(saveGoal(ctx, { ...laptop, name: ' ' })).rejects.toThrow('name');
  await expect(saveGoal(ctx, { ...laptop, targetMinor: 0 })).rejects.toThrow('how much');
});

test('the widget shows the picked goal, or the first unfinished one', async () => {
  const first = await saveGoal(ctx, laptop);
  const second = await saveGoal(ctx, { ...laptop, name: 'Trip', dueAt: null });
  expect((await listGoals(ctx)).map((g) => g.id)).toEqual([first, second]);
  await moveGoalMoney(ctx, first, 12_000_000);
  expect((await widgetGoal(ctx))?.id).toBe(second);
  await showOnWidget(ctx, first);
  expect((await buildWidgetSnapshot(ctx, look)).goal).toMatchObject({ percent: '100%', progress: 1, short: 'You made it' });
});

test('works out each coming day, including the start of the next month', async () => {
  await setSetting(ctx, budgetKey(monthPeriodNpt(now)), '3000000');
  await spend(1_301_000, 15);
  await spend(509_000, 3);
  await spend(35_000, 0);
  const { days } = await buildWidgetSnapshot(ctx, look);
  expect(days).toHaveLength(DAYS_AHEAD);
  expect(days[0]).toMatchObject({
    at: startOfDayNpt(now), label: 'Left in December', amount: 'Rs 11,550', detail: 'Rs 1,155 a day until the 31st', short: 'of Rs 30,000', sun: 0.385, over: false,
    week: { amount: 'Rs 5,440' },
  });
  expect(days[0]!.week.bars.map((b) => b.letter).join('')).toBe('WTFSSMT');
  expect(days[9]).toMatchObject({ detail: 'The last day of the month', week: { amount: 'Rs 0' } });
  expect(days[10]).toMatchObject({ label: 'Spent in January', amount: 'Rs 0', short: 'No budget set' });
});

test('says so when the budget is passed, and hides every figure when asked', async () => {
  await setSetting(ctx, budgetKey(monthPeriodNpt(now)), '3000000');
  await spend(3_124_000, 1);
  await saveGoal(ctx, laptop);
  expect((await buildWidgetSnapshot(ctx, look)).days[0]).toMatchObject({
    label: 'Over in December', amount: 'Rs 1,240', detail: 'Your budget was Rs 30,000', over: true,
  });
  const hidden = await buildWidgetSnapshot(ctx, { ...look, hidden: true });
  expect(JSON.stringify([hidden.days, hidden.goal])).not.toMatch(/Rs \d|\d%/);
  expect(new Set(hidden.days[0]!.week.bars.map((b) => b.height)).size).toBe(1);
});
