import { formatMinor, minor, sumMinor, wholeRupees, ZERO, type Minor } from '../domain/money';
import { DAY, monthLabel, monthPeriodNpt, NPT_OFFSET_MS, startOfDayNpt } from '../domain/time';
import { readBudget } from '../engine/analytics';
import type { EngineContext } from '../engine/context';
import { spendingForPeriod } from '../engine/spending';
import { goalPercent, goalProgress, widgetGoal } from './goals';

/**
 * Everything the home screen widgets show, worked out ahead of time. Android
 * redraws them when Kharcha is closed, and the ledger stays locked then, so
 * the app hands over ready-made words for each of the coming days. The native
 * side (modules/kharcha-widgets) picks today's entry and draws it.
 */
export interface WidgetSnapshot {
  version: 1;
  mode: 'light' | 'dark' | 'system';
  accent: { light: string; dark: string };
  days: WidgetDay[];
  goal: WidgetGoal | null;
}

export interface WidgetDay {
  /** Start of the Nepal-time day. */
  at: number;
  label: string;
  amount: string;
  /** Under the amount on the wide widget. */
  detail: string;
  /** Under the amount on the small widget. */
  short: string;
  /** Height of the sun: 1 at the start of the month, 0 when the budget is used up. */
  sun: number;
  /** The sun is down and the lake turns to night. */
  over: boolean;
  week: { amount: string; bars: { letter: string; height: number }[] };
}

export interface WidgetGoal {
  id: string;
  name: string;
  detail: string;
  short: string;
  percent: string;
  progress: number;
}

/** After this many days without opening the app, the widgets ask the user to open it. */
export const DAYS_AHEAD = 35;
const HIDDEN = 'Rs ••••';
/** Shown while there is no budget to measure against. */
const NEUTRAL_SUN = 0.4;

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
const local = (at: number) => new Date(at + NPT_OFFSET_MS);

function budgetDay(at: number, spent: Minor, budget: Minor | null, hidden: boolean): Omit<WidgetDay, 'at' | 'week'> {
  const period = monthPeriodNpt(at);
  const month = monthLabel(period).split(' ')[0]!;
  const money = (m: Minor) => (hidden ? HIDDEN : formatMinor(m));
  if (budget === null) {
    return {
      label: `Spent in ${month}`, amount: money(spent), sun: NEUTRAL_SUN, over: false,
      detail: hidden ? 'Amounts are hidden in Kharcha' : 'Add a budget to see what is left', short: 'No budget set',
    };
  }
  const left = budget - spent;
  if (left < 0) {
    return {
      label: `Over in ${month}`, amount: money(minor(-left)), sun: 0, over: true,
      detail: hidden ? 'Amounts are hidden in Kharcha' : `Your budget was ${formatMinor(budget)}`, short: hidden ? 'Hidden' : `of ${formatMinor(budget)}`,
    };
  }
  const daysLeft = Math.round((period.to - at) / DAY);
  const perDay = formatMinor(wholeRupees(left / daysLeft, 'down'));
  return {
    label: `Left in ${month}`, amount: money(minor(left)), sun: hidden ? NEUTRAL_SUN : left / budget, over: false,
    detail: hidden ? 'Amounts are hidden in Kharcha'
      : left === 0 ? 'Your budget is used up'
        : daysLeft === 1 ? 'The last day of the month'
          : `${perDay} a day until the ${ordinal(local(period.to - DAY).getUTCDate())}`,
    short: hidden ? 'Hidden' : `of ${formatMinor(budget)}`,
  };
}

function weekOf(at: number, spentOn: ReadonlyMap<number, Minor>, hidden: boolean): WidgetDay['week'] {
  const days = Array.from({ length: 7 }, (_, i) => at - (6 - i) * DAY);
  const amounts = days.map((d) => spentOn.get(d) ?? ZERO);
  const most = Math.max(...amounts, 1);
  return {
    amount: hidden ? HIDDEN : formatMinor(sumMinor(amounts)),
    // Equal bars while hidden: their shape would give the amounts away.
    bars: days.map((d, i) => ({ letter: 'SMTWTFS'[local(d).getUTCDay()]!, height: hidden ? 0.5 : amounts[i]! / most })),
  };
}

export async function buildWidgetSnapshot(
  ctx: EngineContext, look: Pick<WidgetSnapshot, 'mode' | 'accent'> & { hidden: boolean },
): Promise<WidgetSnapshot> {
  const today = startOfDayNpt(ctx.now());
  const dates = Array.from({ length: DAYS_AHEAD }, (_, i) => today + i * DAY);
  const month = monthPeriodNpt(today);
  const spentThisMonth = (await spendingForPeriod(ctx.db, month)).totalMinor;

  const budgets = new Map<number, Minor | null>();
  for (const at of dates) {
    const period = monthPeriodNpt(at);
    if (!budgets.has(period.from)) budgets.set(period.from, await readBudget(ctx, period));
  }
  const spentOn = new Map<number, Minor>();
  for (let i = 0; i < 7; i++) {
    const at = today - i * DAY;
    spentOn.set(at, (await spendingForPeriod(ctx.db, { from: at, to: at + DAY })).totalMinor);
  }

  const goal = await widgetGoal(ctx);
  const left = goal ? minor(Math.max(0, goal.targetMinor - goal.savedMinor)) : ZERO;
  const { hidden, mode, accent } = look;
  return {
    version: 1, mode, accent,
    days: dates.map((at) => {
      const { from } = monthPeriodNpt(at);
      return { at, ...budgetDay(at, from === month.from ? spentThisMonth : ZERO, budgets.get(from) ?? null, hidden), week: weekOf(at, spentOn, hidden) };
    }),
    goal: goal && {
      id: goal.id,
      name: goal.name,
      detail: hidden ? 'Amounts are hidden in Kharcha'
        : left === ZERO ? `You made it. ${formatMinor(goal.savedMinor)}`
          : `${formatMinor(goal.savedMinor)} of ${formatMinor(goal.targetMinor, { currency: false })}`,
      short: hidden ? 'Hidden' : left === ZERO ? 'You made it' : `${formatMinor(left)} to go`,
      percent: hidden ? '••%' : `${goalPercent(goal)}%`,
      progress: hidden ? 0 : goalProgress(goal),
    },
  };
}
