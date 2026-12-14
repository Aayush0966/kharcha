import { minor, subMinor, sumMinor, type Minor } from '../domain/money';
import { shiftMonthNpt, type Period } from '../domain/time';
import { repos } from '../storage/repositories';
import type { EngineContext } from './context';
import { spendingForPeriod } from './spending';

export function budgetKey(period: Period) {
  return `budget_npr_minor_${period.from}`;
}

export async function readBudget(ctx: EngineContext, period: Period): Promise<Minor | null> {
  const value = Number(await repos(ctx.db).settings.get(budgetKey(period)));
  return Number.isSafeInteger(value) && value > 0 ? minor(value) : null;
}

/** Use the same refund attribution and transfer fees as Overview. */
async function monthReport(ctx: EngineContext, period: Period) {
  const [spending, incomeRows, budget] = await Promise.all([
    spendingForPeriod(ctx.db, period),
    ctx.db.all<{ amount_minor: number }>(
      `SELECT amount_minor FROM transactions WHERE deleted = 0 AND flow = 'income' AND direction = 'credit'
       AND occurred_at >= ? AND occurred_at < ?`,
      [period.from, period.to],
    ),
    readBudget(ctx, period),
  ]);
  const income = sumMinor(incomeRows.map((row) => minor(Number(row.amount_minor))));
  return { period, spending, income, net: subMinor(income, spending.totalMinor), budget };
}

export type MonthReport = Awaited<ReturnType<typeof monthReport>>;

export async function monthlyReports(ctx: EngineContext, end: Period): Promise<MonthReport[]> {
  const reports: MonthReport[] = [];
  for (let delta = -5; delta <= 0; delta++) {
    reports.push(await monthReport(ctx, shiftMonthNpt(end.from, delta)));
  }
  return reports;
}
