import { maxMinor, minMinor, subMinor, sumMinor, ZERO, type Minor } from '../domain/money';
import type { Period } from '../domain/time';
import type { SqlExecutor } from '../storage/driver';
import { repos } from '../storage/repositories';
import { spendingForPeriod, type SpendingSummary } from './spending';

export interface SpendingWithCertainty {
  summary: SpendingSummary;
  /** Spending backed by confirmed or user-verified transactions. */
  confirmedMinor: Minor;
  /** Spending still `probable` or `needs_review` (net of linked refunds). */
  unconfirmedMinor: Minor;
  unconfirmedCount: number;
}

/**
 * Splits a period's spending into confirmed and unconfirmed parts. Uses the
 * same spending calculation as everything else; the unconfirmed part is the
 * net amount of expenses the user has not yet confirmed, and confirmed is the
 * remainder (never below zero).
 */
export async function spendingWithCertainty(x: SqlExecutor, period: Period): Promise<SpendingWithCertainty> {
  const summary = await spendingForPeriod(x, period);
  const r = repos(x);
  const unsettled = await r.transactions.find({
    from: period.from,
    to: period.to,
    flows: ['expense'],
    confidences: ['probable', 'needs_review'],
  });
  const offsets = await r.transactions.offsetsFor(unsettled.map((t) => t.id));
  const nets = unsettled.map((e) => {
    const offset = sumMinor(offsets.filter((o) => o.linkedTransactionId === e.id).map((o) => o.amountMinor));
    return subMinor(e.amountMinor, minMinor(offset, e.amountMinor));
  });
  const unconfirmed = minMinor(sumMinor(nets), summary.totalMinor);
  return {
    summary,
    unconfirmedMinor: unconfirmed,
    confirmedMinor: maxMinor(ZERO, subMinor(summary.totalMinor, unconfirmed)),
    unconfirmedCount: unsettled.length,
  };
}

