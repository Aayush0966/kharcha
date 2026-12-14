import { formatLocalDate } from '../../domain/time';
import { parseAmount, parseCsv, readDate, rowsFromCsv, rowsFromStatementText } from '../statement';

const day = (at: number) => formatLocalDate(at);

test('amounts in paisa', () => {
  expect(parseAmount('1,23,456.50')).toBe(12_345_650);
  expect(parseAmount('Rs. 800')).toBe(80_000);
  expect(parseAmount('(500.00)')).toBe(-50_000);
  expect(parseAmount('-75')).toBe(-7_500);
  expect(parseAmount('12a')).toBeNull();
  expect(parseAmount('')).toBeNull();
});

test('dates, day first', () => {
  expect(day(readDate('05/11/2026 POS')!.at)).toBe('2026-11-05');
  expect(day(readDate('2026-11-05 10:30')!.at)).toBe('2026-11-05');
  expect(day(readDate('05-Nov-26 x')!.at)).toBe('2026-11-05');
  expect(day(readDate('Nov 5, 2026')!.at)).toBe('2026-11-05');
  expect(readDate('31/02/2026')).toBeNull();
  expect(readDate('Ref 123')).toBeNull();
});

test('CSV with quotes and a separate header row', () => {
  expect(parseCsv('a,"b, c","d ""e"""\n1,2,3')).toEqual([
    ['a', 'b, c', 'd "e"'],
    ['1', '2', '3'],
  ]);
  const csv = [
    'Account statement',
    'Date,Narration,Withdrawal,Deposit,Balance',
    '01/12/2026,Opening,,,"10,000.00"',
    '02/12/2026,"Bhatbhateni, Pokhara",800.00,,"9,200.00"',
    '03/12/2026,Salary,,"50,000.00","59,200.00"',
  ].join('\n');
  expect(rowsFromCsv(csv)).toEqual([
    expect.objectContaining({ description: 'Bhatbhateni, Pokhara', amountMinor: 80_000, direction: 'debit', uncertain: false }),
    expect.objectContaining({ description: 'Salary', amountMinor: 5_000_000, direction: 'credit', uncertain: false }),
  ]);
});

test('CSV with one amount column and a direction column (Kharcha export)', () => {
  const csv = 'Date,Account,Direction,Amount,Flow,Category,Counterparty,Note,Source\n2026-12-02 10:15,Cash,debit,800.00,expense,Food,Momo house,,manual';
  expect(rowsFromCsv(csv)).toEqual([expect.objectContaining({ amountMinor: 80_000, direction: 'debit', description: 'Momo house' })]);
});

test('PDF lines: direction from running balance, value date dropped, totals skipped', () => {
  const text = [
    'Txn Date Value Date Description Debit Credit Balance',
    '01/12/2026 Opening Balance 10,000.00',
    '02/12/2026 02/12/2026 POS BHATBHATENI 800.00 9,200.00',
    '03/12/2026 03/12/2026 SALARY DEC 50,000.00 59,200.00',
    '04/12/2026 ESEWA LOAD 1,000.00 Dr 58,200.00',
    'Total 1,800.00 50,000.00',
  ].join('\n');
  const rows = rowsFromStatementText(text);
  expect(rows.map((r) => [r.description, r.amountMinor, r.direction, r.uncertain])).toEqual([
    ['POS BHATBHATENI', 80_000, 'debit', false],
    ['SALARY DEC', 5_000_000, 'credit', false],
    ['ESEWA LOAD', 100_000, 'debit', false],
  ]);
});

test('PDF line without balance or marker is a guess', () => {
  const [row] = rowsFromStatementText('05/12/2026 Something 250.00');
  expect(row).toEqual(expect.objectContaining({ amountMinor: 25_000, direction: 'debit', uncertain: true }));
});

test('Nepali digits and semicolon headers after a preamble preserve Nepal clock time', () => {
  const rows = rowsFromCsv('My statement\nDate;Direction;Amount;Description\n२०२६-१२-०२ ०६:१५;credit;१,२००.५०;तलब');
  expect(rows).toMatchObject([{ amountMinor: 120050, occurredAt: Date.UTC(2026, 11, 2, 0, 30), direction: 'credit' }]);
});

test('oversized files fail before any partial import, and malformed quotes fail clearly', () => {
  expect(() => rowsFromCsv('Date,Amount\n' + '2026-12-01,-5\n'.repeat(2001))).toThrow('2000');
  expect(() => rowsFromStatementText('2026-12-01 Payment 5.00 Dr\n'.repeat(2001))).toThrow('2000');
  expect(() => rowsFromCsv('Date,Amount\n2026-12-01,"5')).toThrow('quote');
});

test('a PDF with a zero credit placeholder retains its debit and ignores an ambiguous line', () => {
  const rows = rowsFromStatementText('2026-12-01 POS 500.00 0.00 1,200.00\n2026-12-02 POS 10.00 22.00 1,190.00');
  expect(rows).toMatchObject([{ amountMinor: 50000, uncertain: true }]);
});

test('mixed accounts cannot silently merge, and transfers cannot turn into ordinary payments', () => {
  const header = 'Date,Account,Direction,Amount,Flow\n';
  const a = '2026-12-01,Wallet,debit,200,internal_transfer\n';
  const b = '2026-12-02,Bank,credit,200,income\n';
  expect(() => rowsFromCsv(header + a + b)).toThrow('one account');
  expect(rowsFromCsv(header + a)).toEqual([]);
});
