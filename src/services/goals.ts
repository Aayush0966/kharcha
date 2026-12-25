import type { Id } from '../domain/models';
import { minor, wholeRupees, ZERO, type Minor } from '../domain/money';
import { DAY, monthsUntilNpt, startOfDayNpt } from '../domain/time';
import type { EngineContext } from '../engine/context';
import type { SqlExecutor } from '../storage/driver';
import { LedgerError } from './ledger';
import { getSetting, setSetting, SETTING } from './manage';

/**
 * Savings goals. Putting money aside is a note the user keeps, not a payment:
 * the money stays in their account, so it never touches balances, spending
 * or the budget.
 */
export interface Goal {
  id: Id;
  name: string;
  targetMinor: Minor;
  /** Midday of the chosen day, Nepal time. Null when there is no rush. */
  dueAt: number | null;
  savedMinor: Minor;
}

export interface GoalEntry {
  id: Id;
  /** Negative when money was taken out again. */
  amountMinor: Minor;
  at: number;
}

export interface GoalInput {
  name: string;
  targetMinor: number;
  dueAt: number | null;
}

type Row = Record<string, unknown>;
const SELECT = `SELECT g.*, COALESCE((SELECT SUM(e.amount_minor) FROM goal_entries e WHERE e.goal_id = g.id), 0) AS saved FROM goals g`;

const toGoal = (r: Row): Goal => ({
  id: String(r.id),
  name: String(r.name),
  targetMinor: minor(Number(r.target_minor)),
  dueAt: r.due_at === null ? null : Number(r.due_at),
  savedMinor: minor(Number(r.saved)),
});

/** Soonest date first, then goals without a date, oldest first. */
export async function listGoals(ctx: EngineContext): Promise<Goal[]> {
  return (await ctx.db.all<Row>(`${SELECT} ORDER BY g.due_at IS NULL, g.due_at, g.created_at, g.id`)).map(toGoal);
}

async function find(x: SqlExecutor, id: Id): Promise<Goal> {
  const row = await x.first<Row>(`${SELECT} WHERE g.id = ?`, [id]);
  if (!row) throw new LedgerError('This goal no longer exists.');
  return toGoal(row);
}

export async function loadGoal(ctx: EngineContext, id: Id): Promise<{ goal: Goal; entries: GoalEntry[]; onWidget: boolean }> {
  const goal = await find(ctx.db, id);
  const rows = await ctx.db.all<Row>('SELECT id, amount_minor, at FROM goal_entries WHERE goal_id = ? ORDER BY at DESC, rowid DESC', [id]);
  return {
    goal,
    entries: rows.map((r) => ({ id: String(r.id), amountMinor: minor(Number(r.amount_minor)), at: Number(r.at) })),
    onWidget: (await widgetGoal(ctx))?.id === id,
  };
}

function checked(input: GoalInput): GoalInput {
  const name = input.name.trim();
  if (name.length === 0 || name.length > 40) throw new LedgerError('Give the goal a name of up to 40 characters.');
  if (!Number.isSafeInteger(input.targetMinor) || input.targetMinor <= 0) throw new LedgerError('Enter how much you need.');
  return { ...input, name };
}

/** Creates a goal, or changes the one with `id`. Returns its id. */
export async function saveGoal(ctx: EngineContext, input: GoalInput, id?: Id): Promise<Id> {
  const g = checked(input);
  if (id) {
    await find(ctx.db, id);
    await ctx.db.run('UPDATE goals SET name = ?, target_minor = ?, due_at = ?, updated_at = ? WHERE id = ?',
      [g.name, g.targetMinor, g.dueAt, ctx.now(), id]);
    return id;
  }
  const created = ctx.newId();
  await ctx.db.run('INSERT INTO goals (id, name, target_minor, due_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    [created, g.name, g.targetMinor, g.dueAt, ctx.now(), ctx.now()]);
  return created;
}

export async function deleteGoal(ctx: EngineContext, id: Id): Promise<void> {
  await ctx.db.run('DELETE FROM goals WHERE id = ?', [id]);
}

/** Positive puts money aside, negative takes it out again. */
export async function moveGoalMoney(ctx: EngineContext, id: Id, amount: number): Promise<void> {
  if (!Number.isSafeInteger(amount) || amount === 0) throw new LedgerError('Enter an amount like 1,250 or 1250.50');
  await ctx.db.transaction(async (x) => {
    const goal = await find(x, id);
    if (goal.savedMinor + amount < 0) throw new LedgerError('That is more than you have put aside.');
    await x.run('INSERT INTO goal_entries (id, goal_id, amount_minor, at) VALUES (?, ?, ?, ?)', [ctx.newId(), id, amount, ctx.now()]);
  });
}

/** 0 to 1. */
export const goalProgress = (g: Goal) => Math.min(1, g.savedMinor / g.targetMinor);

/** Rounds down, so 99.9% never reads as finished. */
export const goalPercent = (g: Goal) => Math.floor(goalProgress(g) * 100);

export type GoalPlan =
  | { kind: 'reached' }
  | { kind: 'no_date' }
  /** The date has passed. */
  | { kind: 'late'; remaining: Minor }
  /** Due this month: the rest in one go. */
  | { kind: 'this_month'; remaining: Minor }
  | { kind: 'monthly'; perMonth: Minor; months: number };

/** What it takes to reach the goal on time. */
export function goalPlan(g: Pick<Goal, 'targetMinor' | 'savedMinor' | 'dueAt'>, now: number): GoalPlan {
  const remaining = minor(Math.max(0, g.targetMinor - g.savedMinor));
  if (remaining === ZERO) return { kind: 'reached' };
  if (g.dueAt === null) return { kind: 'no_date' };
  if (startOfDayNpt(g.dueAt) + DAY <= now) return { kind: 'late', remaining };
  const months = monthsUntilNpt(g.dueAt, now);
  return months < 1 ? { kind: 'this_month', remaining } : { kind: 'monthly', perMonth: wholeRupees(remaining / months, 'up'), months };
}

/** The goal the widget shows: the user's pick, or else the first unfinished one. */
export async function widgetGoal(ctx: EngineContext): Promise<Goal | null> {
  const goals = await listGoals(ctx);
  const picked = await getSetting(ctx, SETTING.widgetGoal);
  return goals.find((g) => g.id === picked) ?? goals.find((g) => goalProgress(g) < 1) ?? goals[0] ?? null;
}

export const showOnWidget = (ctx: EngineContext, id: Id) => setSetting(ctx, SETTING.widgetGoal, id);
