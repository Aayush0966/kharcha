import { formatLocalDate } from '../../domain/time';
import { parseAmount, parseCsv, parseStatementCsv, readDate, readStatementBalances, rowsFromCsv, rowsFromStatementText } from '../statement';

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

test('Kharcha export round-trips: multi-account, internal transfers and balances', () => {
  const csv = [
    'Date,Account,Direction,Amount,Flow,Category,Counterparty,Note,Source,Opening Balance,Closing Balance,Opening Date',
    '2026-12-07 14:36,Laxmi Sunrise Bank,debit,14659.00,internal_transfer,Transfer between my accounts,IBFT/257174997/GLBBN,Transfer to Global IME Bank,inferred,50000.00,35341.00,2026-12-01',
    '2026-12-07 12:00,Global IME Bank,credit,14649.00,internal_transfer,Transfer between my accounts,FPS:IBFT:2103218316,Imported,manual,1000.00,15649.00,',
    '2026-12-09 18:45,eSewa,credit,900.00,internal_transfer,Transfer between my accounts,,,inferred,0.00,900.00,',
    '2026-12-09 18:45,Khalti,debit,900.00,internal_transfer,Transfer between my accounts,,,inferred,2000.00,1100.00,',
    '2026-12-01 00:00,Cash,credit,0.00,opening_balance,,,Opening balance,manual,750.00,750.00,2026-11-01',
  ].join('\n');
  const parsed = parseStatementCsv(csv);
  expect(parsed.skipped).toBe(0);
  expect(parsed.rows).toHaveLength(4);
  expect(parsed.rows.map((r) => [r.sourceAccount, r.flow, r.amountMinor])).toEqual([
    ['Laxmi Sunrise Bank', 'internal_transfer', 1465900],
    ['Global IME Bank', 'internal_transfer', 1464900],
    ['eSewa', 'internal_transfer', 90000],
    ['Khalti', 'internal_transfer', 90000],
  ]);
  expect(parsed.accounts).toEqual(expect.arrayContaining([
    expect.objectContaining({ name: 'Laxmi Sunrise Bank', openingMinor: 5000000, closingMinor: 3534100 }),
    expect.objectContaining({ name: 'Global IME Bank', openingMinor: 100000, closingMinor: 1564900, openingAt: null }),
    expect.objectContaining({ name: 'Cash', openingMinor: 75000, closingMinor: 75000 }),
  ]));
  // A flow contradicting the direction is still not trusted.
  expect(rowsFromCsv('Date,Account,Direction,Amount,Flow\n2026-12-01,Wallet,debit,200,income')).toEqual([]);
});

test('PDF withdrawal and deposit columns decide direction even when balances cannot', () => {
  const rows = rowsFromStatementText([
    'TXN Date Value Date Description Remarks Withdrawal Deposit Balance',
    '2026-12-05 2026-12-06 Reference 421.22',
    'sample remark - 400.00 2,000.00',
    '2026-12-04 2026-12-05 Another payment 100.00 - 8,000.00',
    '2026-12-03 2026-12-04 Total 150.00 400.00 2,000.00',
  ].join('\n'));
  expect(rows).toEqual([
    expect.objectContaining({ description: 'Reference 421.22 sample remark', amountMinor: 40000, direction: 'credit', uncertain: false }),
    expect.objectContaining({ description: 'Another payment', amountMinor: 10000, direction: 'debit', uncertain: false }),
  ]);
});

test('PDF serial numbers and timestamps do not shift columns or become money', () => {
  const rows = rowsFromStatementText([
    'S.N Transaction Date Description Withdrawal Deposit Balance',
    '2026-12-02 Opening Balance - - 500.00',
    '1 2026-12-02 07:12:34 Payment 20.00 - 480.00',
    '2026-12-02 08:01:15 Transfer - 50.00 530.00 2',
    '2026-12-02 Closing Balance - - 530.00',
  ].join('\n'));
  expect(rows).toEqual([
    { occurredAt: Date.UTC(2026, 11, 2, 1, 27, 34), hasTime: true, balanceMinor: 48000, description: 'Payment', amountMinor: 2000, direction: 'debit', uncertain: false },
    { occurredAt: Date.UTC(2026, 11, 2, 2, 16, 15), hasTime: true, balanceMinor: 53000, description: 'Transfer', amountMinor: 5000, direction: 'credit', uncertain: false },
  ]);
});

test('PDF balance fields and period stay separate from transaction rows', () => {
  const text = [
    'Account Statement From 01-12-2026 To 15-12-2026',
    'Opening Balance : 2,000.00',
    'Closing Balance 15,000.00',
    'S.N Transaction Date Description Withdraw Deposit Balance',
    '2026-12-01 Opening Balance - - 2,000.00',
    '1 2026-12-02 Salary - 13,000.00 15,000.00',
    '2026-12-15 Closing Balance - - 15,000.00',
  ].join('\n');
  expect(readStatementBalances(text)).toEqual({
    openingMinor: 200000, closingMinor: 1500000,
    from: Date.UTC(2026, 10, 30, 18, 15), through: Date.UTC(2026, 11, 14, 18, 15),
  });
  expect(rowsFromStatementText(text)).toHaveLength(1);
  expect(readStatementBalances('Opening Balance 20.00 Dr\nOpening Balance 30.00').openingMinor).toBeNull();
  expect(readStatementBalances('Opening Balance 20.00 Dr')).toMatchObject({ openingMinor: -2000, from: null });
});

test('remarks are kept: CSV remarks column merges, PDF wrapped narration joins the row', () => {
  const csv = [
    'Date,Description,Remarks,Debit,Credit,Balance',
    '07/12/2026,IBFT transfer,IBFT/257174997/GLBBN/DEMO RENT,1010.00,,9000.00',
  ].join('\n');
  expect(rowsFromCsv(csv)[0]?.description).toBe('IBFT transfer · IBFT/257174997/GLBBN/DEMO RENT');

  const pdf = [
    '07/12/2026 IBFT/257174997/GLBBN 1,010.00 Dr 9,000.00',
    'DEMO RENT FOR DECEMBER',
    '08/12/2026 SALARY 50,000.00 Cr 59,000.00',
  ].join('\n');
  const rows = rowsFromStatementText(pdf);
  expect(rows[0]?.description).toContain('IBFT/257174997/GLBBN');
  expect(rows[0]?.description).toContain('DEMO RENT FOR DECEMBER');
});

test('payment received is a credit hint unless the statement has a stronger marker', () => {
  expect(rowsFromStatementText('05/12/2026 Payment received 250.00')).toMatchObject([{ direction: 'credit', uncertain: true }]);
  expect(rowsFromStatementText('05/12/2026 Payment received 250.00 Dr')).toMatchObject([{ direction: 'debit', uncertain: false }]);
  expect(rowsFromCsv('Date,Amount,Transaction Type\n2026-12-02,250.00,Payment received')).toMatchObject([{ direction: 'credit', uncertain: false }]);
});
