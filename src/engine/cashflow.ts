import type { Direction, Flow } from '../domain/models';
import { subMinor, sumMinor, ZERO, type Minor } from '../domain/money';
import { startOfDayNpt } from '../domain/time';

/**
 * Cash-flow view for Activity: money that really came in from outside or
 * really went out. Unlike spending (engine/spending.ts), refunds are money in
 * here, not a reduction of spending.
 *
 * - Expenses, income, refunds and reversals count by direction: credit is
 *   money in, debit is money out.
 * - Transfers between the user's own accounts never count, except a fee taken
 *   on the sending side: that money is gone, so it is money out.
 * - Rows the user left out of totals ('excluded') never count.
 */
export interface CashflowEntry {
  flow: Flow;
  direction: Direction;
  amountMinor: Minor;
  occurredAt: number;
  /** Fee on a transfer between own accounts; set only on the transfer's sending leg. */
  transferFeeMinor?: Minor;
}

export interface DayCashflow {
  /** Start of the Nepal-time day. */
  day: number;
  inMinor: Minor;
  spentMinor: Minor;
  /** In minus spent; negative when more went out than came in. */
  netMinor: Minor;
}

export function cashflowOf(e: CashflowEntry): { inMinor: Minor; spentMinor: Minor } {
  if (e.flow === 'excluded') return { inMinor: ZERO, spentMinor: ZERO };
  if (e.flow === 'internal_transfer') {
    const fee = e.direction === 'debit' ? (e.transferFeeMinor ?? ZERO) : ZERO;
    return { inMinor: ZERO, spentMinor: fee > 0 ? fee : ZERO };
  }
  return e.direction === 'credit' ? { inMinor: e.amountMinor, spentMinor: ZERO } : { inMinor: ZERO, spentMinor: e.amountMinor };
}

/** Totals per Nepal-time day, keyed by the day's start. Integer minor units throughout. */
export function dailyCashflow(entries: Iterable<CashflowEntry>): Map<number, DayCashflow> {
  const days = new Map<number, { in: Minor[]; spent: Minor[] }>();
  for (const e of entries) {
    const { inMinor, spentMinor } = cashflowOf(e);
    const day = startOfDayNpt(e.occurredAt);
    const d = days.get(day) ?? { in: [], spent: [] };
    if (inMinor > 0) d.in.push(inMinor);
    if (spentMinor > 0) d.spent.push(spentMinor);
    days.set(day, d);
  }
  const out = new Map<number, DayCashflow>();
  for (const [day, d] of days) {
    const inMinor = sumMinor(d.in);
    const spentMinor = sumMinor(d.spent);
    out.set(day, { day, inMinor, spentMinor, netMinor: subMinor(inMinor, spentMinor) });
  }
  return out;
}
