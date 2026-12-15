import { CATEGORY } from '../domain/categories';
import type { Id, Transaction, Transfer } from '../domain/models';
import { minMinor, minor, subMinor, sumMinor, ZERO, type Minor } from '../domain/money';
import type { Period } from '../domain/time';
import type { SqlExecutor } from '../storage/driver';
import { repos } from '../storage/repositories';

/** Reporting bucket only; never assigned as a stored or selectable category. */
export const UNCATEGORISED_EXPENSES = 'uncategorised';

export interface CategorySpend {
  categoryId: Id;
  amountMinor: Minor;
}

export interface SpendingSummary {
  /** Net spending: expenses minus their refunds/reversals, plus transfer fees. */
  totalMinor: Minor;
  grossMinor: Minor;
  offsetsMinor: Minor;
  transferFeesMinor: Minor;
  expenseCount: number;
  byCategory: CategorySpend[];
}

/**
 * Pure spending calculation. Integer minor units throughout.
 *
 * - Only flow = 'expense' counts. Internal transfers, income and excluded
 *   transactions never count, whatever their direction.
 * - A refund/reversal linked to an expense reduces that expense (never below
 *   zero) and is attributed to the expense's period, whenever it arrived.
 * - An unlinked refund/reversal in the period reduces its category, floored at
 *   zero for that category.
 * - Fees charged on a transfer between owned accounts (debit leg larger than
 *   credit leg) are spending, under "Other expense".
 */
export function computeSpending(input: {
  expenses: readonly Transaction[];
  linkedOffsets: readonly Transaction[];
  unlinkedOffsets: readonly Transaction[];
  transferFees: readonly Pick<Transfer, 'feeMinor'>[];
}): SpendingSummary {
  const offsetsByExpense = new Map<Id, Minor>();
  for (const o of input.linkedOffsets) {
    if (o.deleted || o.linkedTransactionId === null) continue;
    if (o.flow !== 'refund' && o.flow !== 'reversal') continue;
    const prev = offsetsByExpense.get(o.linkedTransactionId) ?? ZERO;
    offsetsByExpense.set(o.linkedTransactionId, sumMinor([prev, o.amountMinor]));
  }

  const byCategory = new Map<Id, Minor>();
  const add = (cat: Id, amt: Minor) => byCategory.set(cat, sumMinor([byCategory.get(cat) ?? ZERO, amt]));

  let gross = ZERO;
  let offsets = ZERO;
  let count = 0;
  for (const e of input.expenses) {
    if (e.deleted || e.flow !== 'expense' || e.direction !== 'debit') continue;
    count += 1;
    gross = sumMinor([gross, e.amountMinor]);
    const offset = minMinor(offsetsByExpense.get(e.id) ?? ZERO, e.amountMinor);
    offsets = sumMinor([offsets, offset]);
    add(e.categoryId ?? UNCATEGORISED_EXPENSES, subMinor(e.amountMinor, offset));
  }

  for (const o of input.unlinkedOffsets) {
    if (o.deleted || o.linkedTransactionId !== null) continue;
    if (o.flow !== 'refund' && o.flow !== 'reversal') continue;
    // Keep the former fallback offset behaviour after splitting Other and Uncategorised.
    const buckets = o.categoryId === null ? [UNCATEGORISED_EXPENSES, CATEGORY.otherExpense] : [o.categoryId];
    let remaining = o.amountMinor;
    for (const cat of buckets) {
      const current = byCategory.get(cat) ?? ZERO;
      const applied = minMinor(current, remaining);
      if (applied <= 0) continue;
      byCategory.set(cat, subMinor(current, applied));
      remaining = subMinor(remaining, applied);
      offsets = sumMinor([offsets, applied]);
    }
  }

  const fees = sumMinor(input.transferFees.map((t) => t.feeMinor));
  if (fees > 0) add(CATEGORY.otherExpense, fees);

  const list = [...byCategory.entries()]
    .filter(([, amt]) => amt > 0)
    .map(([categoryId, amountMinor]) => ({ categoryId, amountMinor }))
    .sort((a, b) => b.amountMinor - a.amountMinor || a.categoryId.localeCompare(b.categoryId));

  return {
    totalMinor: sumMinor(list.map((c) => c.amountMinor)),
    grossMinor: gross,
    offsetsMinor: offsets,
    transferFeesMinor: fees,
    expenseCount: count,
    byCategory: list,
  };
}

/** Loads what computeSpending needs for a period and runs it. */
export async function spendingForPeriod(x: SqlExecutor, period: Period, accountId?: Id): Promise<SpendingSummary> {
  const r = repos(x);
  const expenses = await r.transactions.find({ accountId, from: period.from, to: period.to, flows: ['expense'] });
  const linkedOffsets = await r.transactions.offsetsFor(expenses.map((e) => e.id));
  const unlinkedOffsets = (
    await r.transactions.find({ accountId, from: period.from, to: period.to, flows: ['refund', 'reversal'] })
  ).filter((t) => t.linkedTransactionId === null);
  const feeRows = await x.all<{ fee_minor: number }>(
    `SELECT tr.fee_minor FROM transfers tr JOIN transactions t ON t.id = tr.debit_transaction_id
     WHERE tr.fee_minor > 0 AND t.deleted = 0 AND t.occurred_at >= ? AND t.occurred_at < ?
     ${accountId ? 'AND t.account_id = ?' : ''}`,
    accountId ? [period.from, period.to, accountId] : [period.from, period.to],
  );
  return computeSpending({
    expenses,
    linkedOffsets,
    unlinkedOffsets,
    transferFees: feeRows.map((f) => ({ feeMinor: minor(Number(f.fee_minor)) })),
  });
}
