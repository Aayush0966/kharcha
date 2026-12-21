import type { Direction, Flow } from '../../domain/models';
import { minor } from '../../domain/money';
import { parseLocalDate, startOfDayNpt } from '../../domain/time';
import { cashflowOf, dailyCashflow, type CashflowEntry } from '../cashflow';

const noon = parseLocalDate('2026-12-20')!;
const entry = (flow: Flow, direction: Direction, amount: number, occurredAt = noon, fee?: number): CashflowEntry => ({
  flow,
  direction,
  amountMinor: minor(amount),
  occurredAt,
  transferFeeMinor: fee === undefined ? undefined : minor(fee),
});

test('real money in and out by direction; refunds are money in', () => {
  expect(cashflowOf(entry('expense', 'debit', 50_000))).toEqual({ inMinor: 0, spentMinor: 50_000 });
  expect(cashflowOf(entry('income', 'credit', 90_000))).toEqual({ inMinor: 90_000, spentMinor: 0 });
  expect(cashflowOf(entry('refund', 'credit', 1_000))).toEqual({ inMinor: 1_000, spentMinor: 0 });
  expect(cashflowOf(entry('reversal', 'credit', 2_000))).toEqual({ inMinor: 2_000, spentMinor: 0 });
});

test('transfers between own accounts never count, but the sending fee is money out', () => {
  expect(cashflowOf(entry('internal_transfer', 'debit', 500_000))).toEqual({ inMinor: 0, spentMinor: 0 });
  expect(cashflowOf(entry('internal_transfer', 'credit', 500_000))).toEqual({ inMinor: 0, spentMinor: 0 });
  expect(cashflowOf(entry('internal_transfer', 'debit', 501_000, noon, 1_000))).toEqual({ inMinor: 0, spentMinor: 1_000 });
  // A fee only ever sits on the sending leg.
  expect(cashflowOf(entry('internal_transfer', 'credit', 500_000, noon, 1_000))).toEqual({ inMinor: 0, spentMinor: 0 });
});

test('rows left out of totals do not count', () => {
  expect(cashflowOf(entry('excluded', 'debit', 7_000))).toEqual({ inMinor: 0, spentMinor: 0 });
});

test('days are Nepal days and net is in minus spent', () => {
  const yesterday = noon - 86_400_000;
  const days = dailyCashflow([
    entry('expense', 'debit', 120_000),
    entry('income', 'credit', 50_000),
    entry('internal_transfer', 'debit', 501_000, noon, 1_000),
    entry('internal_transfer', 'credit', 500_000),
    entry('refund', 'credit', 20_000, yesterday),
    entry('excluded', 'credit', 999_999, yesterday),
  ]);
  expect([...days.keys()]).toEqual([startOfDayNpt(noon), startOfDayNpt(yesterday)]);
  expect(days.get(startOfDayNpt(noon))).toMatchObject({ inMinor: 50_000, spentMinor: 121_000, netMinor: -71_000 });
  expect(days.get(startOfDayNpt(yesterday))).toMatchObject({ inMinor: 20_000, spentMinor: 0, netMinor: 20_000 });
});
