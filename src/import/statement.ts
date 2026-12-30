/**
 * Statement import: turns a CSV file or the text of a PDF statement into rows
 * the user checks before anything is saved. Pure and deterministic.
 *
 * No bank's statement layout is assumed. CSV columns are found by their
 * header names; PDF lines are read as "date … description … amount
 * [balance]". Where the direction cannot be read from a debit/credit column,
 * a Dr/Cr marker or the change in the running balance, the row is marked
 * `uncertain` and the user picks it in the preview.
 */
import { normalizeDigits } from '../domain/money';
import { HOUR, MINUTE, parseLocalDate, startOfDayNpt } from '../domain/time';

export interface ImportRow {
  category?: string;
  note?: string;
  sourceAccount?: string;
  /** Flow from a Kharcha export; absent for bank statements. */
  flow?: 'expense' | 'income' | 'internal_transfer' | 'refund' | 'reversal' | 'excluded';
  /** Capture/source label from a Kharcha export (manual, inferred, sms…). */
  source?: string;
  /** Nepal time, defaulting to noon for date-only records. */
  occurredAt: number;
  description: string;
  amountMinor: number;
  direction: 'debit' | 'credit';
  /** The direction is a guess; the preview asks the user. */
  uncertain: boolean;
  hasTime?: boolean;
  balanceMinor?: number;
  reference?: string;
}

/** Most rows read from one file; a statement longer than this should be split. */
export const MAX_ROWS = 2000;

// -- amounts and dates -----------------------------------------------------------

/** "1,23,456.50", "Rs. 800", "(500.00)", "-75" to paisa; null if not an amount. */
export function parseAmount(raw: string): number | null {
  let s = normalizeDigits(raw).trim().replace(/^(?:NPR|Rs\.?|रु\.?)\s*/i, '').replace(/\s*(?:NPR)$/i, '');
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith('-')) {
    negative = true;
    s = s.slice(1);
  }
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(s)) return null;
  const [whole = '0', frac = ''] = s.replace(/,/g, '').split('.');
  const value = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(value)) return null;
  return negative ? -value : value;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const DATE_PATTERNS: { re: RegExp; ymd: (m: RegExpExecArray) => [number, number, number] | null }[] = [
  // 2026-12-01, 2026/12/01 (optionally with a time)
  { re: /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/, ymd: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
  // 01/12/2026, 1-12-26 (day first, as Nepali banks print them)
  { re: /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/, ymd: (m) => [year(m[3]!), Number(m[2]), Number(m[1])] },
  // 01 Dec 2026, 01-Dec-26
  {
    re: /^(\d{1,2})[\s-]([A-Za-z]{3,9})[\s-,]+(\d{4}|\d{2})(?!\d)/,
    ymd: (m) => (month(m[2]!) ? [year(m[3]!), month(m[2]!)!, Number(m[1])] : null),
  },
  // Dec 01, 2026
  {
    re: /^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/,
    ymd: (m) => (month(m[1]!) ? [Number(m[3]), month(m[1]!)!, Number(m[2])] : null),
  },
];

function year(s: string): number {
  return s.length === 2 ? 2000 + Number(s) : Number(s);
}

function month(name: string): number | null {
  return MONTHS[name.toLowerCase().slice(0, 3)] ?? null;
}

/** A date at the start of `text`, with the length it took; null if none. */
export function readDate(text: string): { at: number; length: number } | null {
  const t = normalizeDigits(text.trimStart());
  const lead = text.length - t.length;
  for (const p of DATE_PATTERNS) {
    const m = p.re.exec(t);
    if (!m) continue;
    const ymd = p.ymd(m);
    if (!ymd) continue;
    const [y, mo, d] = ymd;
    if (y < 2000 || y > 2100) continue;
    const at = parseLocalDate(`${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    if (at !== null) return { at, length: lead + m[0].length };
  }
  return null;
}

// -- CSV --------------------------------------------------------------------------

/** RFC 4180 records; the delimiter (comma, semicolon or tab) is taken from the first line. */
export function parseCsv(text: string): string[][] {
  const body = text.replace(/^﻿/, '');
  const lines = body.split(/\r?\n/, 30);
  const first = lines.find((line) => [',', ';', '\t'].some((sep) => mapHeader(line.replace(/"/g, '').split(sep)))) ?? lines[0] ?? '';
  const delim = [',', ';', '\t'].reduce((best, d) => (first.split(d).length > first.split(best).length ? d : best), ',');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i]!;
    if (quoted) {
      if (c === '"' && body[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && body[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((v) => v.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (quoted) throw new Error('A CSV field has an unfinished quote. Check the file and try again.');
  row.push(cell);
  if (row.some((v) => v.trim() !== '')) rows.push(row);
  return rows;
}

type Column = 'account' | 'flow' | 'category' | 'date' | 'description' | 'remarks' | 'note' | 'debit' | 'credit' | 'amount' | 'type' | 'balance' | 'reference' | 'source' | 'openingBalance' | 'closingBalance' | 'openingDate';

const HEADERS: [Column, RegExp][] = [
  ['account', /^account$/],
  ['flow', /^flow$/],
  ['category', /^category$/],
  ['date', /^(?:txn\.?\s*|transaction\s*|posting\s*|tran\s*)?date(?:\s*\(.*\))?$/],
  ['debit', /^(?:debit|withdrawal|withdrawals|dr|paid out|money out|debit amount|withdraw(?:al)? amount)(?:\s*\(.*\))?$/],
  ['credit', /^(?:credit|deposit|deposits|cr|paid in|money in|credit amount|deposit amount)(?:\s*\(.*\))?$/],
  ['amount', /^(?:amount|transaction amount|amt)(?:\s*\(.*\))?$/],
  ['type', /^(?:type|direction|dr\s*\/\s*cr|debit\s*\/\s*credit|transaction type)$/],
  ['openingBalance', /^opening balance(?:\s*\(.*\))?$/],
  ['closingBalance', /^closing balance(?:\s*\(.*\))?$/],
  ['openingDate', /^opening date(?:\s*\(.*\))?$/],
  ['source', /^source$/],
  ['balance', /^(?:balance|running balance)(?:\s*\(.*\))?$/],
  ['remarks', /^(?:remarks?|transaction remarks?|narration|purpose)$/],
  ['description', /^(?:description|particulars|details|payee|counterparty|merchant|transaction details)$/],
  ['reference', /^(?:reference(?:\s*(?:id|no\.?|number))?|(?:transaction|txn)\s+id)$/],
  ['note', /^(?:note|notes|memo)$/],
];

function mapHeader(cells: string[]): Partial<Record<Column, number>> | null {
  const out: Partial<Record<Column, number>> = {};
  cells.forEach((raw, i) => {
    const h = raw.trim().toLowerCase();
    for (const [col, re] of HEADERS) {
      if (out[col] === undefined && re.test(h)) {
        out[col] = i;
        break;
      }
    }
  });
  const hasAmount = out.amount !== undefined || out.debit !== undefined || out.credit !== undefined;
  return out.date !== undefined && hasAmount ? out : null;
}

function directionWord(v: string): 'debit' | 'credit' | null {
  const s = v.trim().toLowerCase();
  if (/^(?:debit|dr|d|out|expense|withdrawal|payment)$/.test(s)) return 'debit';
  if (/^(?:credit|cr|c|in|income|deposit|refund|received|money in|payment received)$/.test(s)) return 'credit';
  return null;
}

/** Rows from a CSV with a recognisable header (within its first 30 lines). */
export function rowsFromCsv(text: string): ImportRow[] {
  return parseStatementCsv(text).rows;
}

function checkLimit(rows: ImportRow[]) {
  if (rows.length >= MAX_ROWS) throw new Error(`Split the statement into files of up to ${MAX_ROWS} transactions.`);
}

export interface CsvAccountBalance {
  name: string;
  openingMinor: number | null;
  closingMinor: number | null;
  openingAt: number | null;
}

export function parseStatementCsv(text: string) {
  const rows: ImportRow[] = [];
  let skipped = 0;
  const records = parseCsv(text);
  const headerAt = records.slice(0, 30).findIndex((r) => mapHeader(r) !== null);
  if (headerAt < 0) return { rows, skipped, accounts: [] as CsvAccountBalance[] };
  const col = mapHeader(records[headerAt]!)!;
  const get = (r: string[], c: Column) => (col[c] === undefined ? '' : (r[col[c]!] ?? '').trim());
  const accountBalances = new Map<string, CsvAccountBalance>();
  const noteAccount = (name: string, r: string[]) => {
    if (!name) return;
    const opening = parseAmount(get(r, 'openingBalance'));
    const closing = parseAmount(get(r, 'closingBalance'));
    const openingDate = readDate(normalizeDigits(get(r, 'openingDate')));
    if (opening === null && closing === null && !openingDate) return;
    const prev = accountBalances.get(name.toLowerCase());
    accountBalances.set(name.toLowerCase(), {
      name,
      openingMinor: prev?.openingMinor ?? opening,
      closingMinor: prev?.closingMinor ?? closing,
      openingAt: prev?.openingAt ?? (openingDate ? startOfDayNpt(openingDate.at) : null),
    });
  };
  let prevBalance: number | null = null;
  for (const r of records.slice(headerAt + 1)) {
    const stamp = normalizeDigits(get(r, 'date'));
    const date = readDate(stamp);
    const sourceAccount = get(r, 'account');
    if (date && sourceAccount) noteAccount(sourceAccount, r);
    if (!date || r.length !== records[headerAt]!.length) {
      skipped++;
      prevBalance = null;
      continue;
    }
    if (get(r, 'flow').toLowerCase() === 'opening_balance') continue; // account meta, captured above
    const debit = parseAmount(get(r, 'debit'));
    const credit = parseAmount(get(r, 'credit'));
    const amount = parseAmount(get(r, 'amount'));
    const balance = parseAmount(get(r, 'balance'));
    const typed = directionWord(get(r, 'type'));
    let value: number;
    let direction: 'debit' | 'credit';
    let uncertain = false;
    if (debit && credit) {
      skipped++;
      prevBalance = balance;
      continue;
    }
    if (debit && debit !== 0) {
      value = Math.abs(debit);
      direction = 'debit';
    } else if (credit && credit !== 0) {
      value = Math.abs(credit);
      direction = 'credit';
    } else if (amount && amount !== 0) {
      value = Math.abs(amount);
      if (typed) direction = typed;
      else if (amount < 0) direction = 'debit';
      else if (prevBalance !== null && balance !== null && Math.abs(balance - prevBalance) === value) {
        direction = balance < prevBalance ? 'debit' : 'credit';
      } else {
        direction = 'debit';
        uncertain = true;
      }
    } else {
      skipped++;
      prevBalance = balance;
      continue;
    }
    prevBalance = balance;
    // Kharcha exports carry their flow, so transfers, refunds and excluded
    // rows round-trip instead of turning into ordinary payments. A flow that
    // contradicts the direction is not trusted.
    const flowRaw = get(r, 'flow').toLowerCase();
    const flow = (['expense', 'income', 'internal_transfer', 'refund', 'reversal', 'excluded'] as const)
      .find((f) => f === flowRaw);
    if (flowRaw && !flow) {
      skipped++;
      continue;
    }
    if (flow === 'expense' && direction !== 'debit') { skipped++; continue; }
    if (flow === 'income' && direction !== 'credit') { skipped++; continue; }
    const time = /^\s+([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(stamp.slice(date.length));
    const occurredAt = time ? date.at + (Number(time[1]) - 12) * HOUR + Number(time[2]) * MINUTE : date.at;
    checkLimit(rows);
    const description = [get(r, 'description'), get(r, 'remarks')]
      .filter((v, i, all) => v && all.indexOf(v) === i).join(' · ');
    rows.push({
      occurredAt, description: description.slice(0, 240), amountMinor: value, direction, uncertain,
      ...(time ? { hasTime: true } : {}), ...(balance !== null ? { balanceMinor: balance } : {}),
      ...(get(r, 'reference') ? { reference: get(r, 'reference').slice(0, 64) } : {}),
      category: get(r, 'category') || undefined, note: get(r, 'note') || undefined, sourceAccount: sourceAccount || undefined,
      ...(flow ? { flow } : {}), ...(get(r, 'source') ? { source: get(r, 'source') } : {}),
    });
  }
  // Multi-account files (Kharcha's own export) keep every row; the importer
  // routes each row by its Account column.
  return { rows, skipped, accounts: [...accountBalances.values()] };
}

// -- PDF text ----------------------------------------------------------------------

/** Amount tokens with exactly two decimals, so reference and cheque numbers are not read as money. */
const AMOUNT_TOKEN = /(?<![\w.])(?:\(?-?(?:\d{1,3}(?:,\d{2,3})+|\d+)\.\d{2}\)?)(?:\s*(Dr|Cr|DR|CR)\b)?/g;
const SKIP = /^(?:opening balance|closing balance|balance (?:b\/?f|c\/?f|brought|carried)|brought forward|carried forward|(?:grand )?totals?)\b/i;

const PDF_CLOCK = /^\s+([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?(?=\s|$)/;
const PDF_MONEY = String.raw`(?:\(?-?\d[\d,]*\.\d{2}\)?|[-–—])`;
const PDF_COLUMNS = new RegExp(String.raw`(?:^|\s)(${PDF_MONEY})\s+(${PDF_MONEY})\s+(${PDF_MONEY})(?:\s+\d+)?\s*$`);
const BANK_COLUMNS = /\b(?:txn|transaction|value)\s+date\b.*\bwithdraw(?:als?)?\s+deposits?\s+balance\b/i;
const EMPTY_PDF_CELL = /^[-–—]$/;

/** Keep the column direction even if text extraction collapses all spacing. */
export function rowsFromStatementText(text: string): ImportRow[] {
  const out: ImportRow[] = [];
  let prevBalance: number | null = null;
  let bankColumns = false;
  let pending: { occurredAt: number; rest: string; hasTime: boolean } | null = null;
  let lastRowLine = -2;
  let lineNo = -1;
  for (const line of normalizeDigits(text).split(/\r?\n/)) {
    lineNo++;
    // A wrapped narration line right after a row (no date, no amount) is
    // part of that row's remarks, not a new transaction.
    const trimmed = line.trim();
    if (out.length && lineNo === lastRowLine + 1 && trimmed && !readDate(line) &&
        ![...line.matchAll(AMOUNT_TOKEN)].length &&
        !/^(?:page\b|statement\b|account\b|date\b|balance\b|total\b|opening\b|closing\b)/i.test(trimmed) &&
        !SKIP.test(trimmed)) {
      const last = out[out.length - 1]!;
      if (!last.description.includes(trimmed)) {
        last.description = `${last.description} ${trimmed}`.replace(/\s+/g, ' ').trim().slice(0, 240);
      }
      lastRowLine = lineNo;
      continue;
    }
    if (BANK_COLUMNS.test(line)) {
      bankColumns = true;
      pending = null;
      continue;
    }
    const rowText = bankColumns ? line.replace(/^\s*\d+\s+(?=\d{4}[-/.]\d)/, '') : line;
    const date = readDate(rowText);
    let occurredAt: number;
    let rest: string;
    let hasTime = false;
    if (date) {
      pending = null;
      occurredAt = date.at;
      rest = rowText.slice(date.length);
      const clock = PDF_CLOCK.exec(rest);
      if (clock) {
        hasTime = true;
        occurredAt += (Number(clock[1]) - 12) * HOUR + Number(clock[2]) * MINUTE + Number(clock[3] ?? 0) * 1000;
        rest = rest.slice(clock[0].length);
      }
      // Value date is not the timestamp of the transaction.
      const second = readDate(rest);
      if (second) rest = rest.slice(second.length);
    } else if (bankColumns && pending && rowText.trim()) {
      ({ occurredAt, hasTime } = pending);
      rest = pending.rest + ' ' + rowText.trim();
    } else {
      continue;
    }
    if (bankColumns) {
      const cells = PDF_COLUMNS.exec(rest);
      if (!cells) {
        // Some statements wrap the narration before printing the amounts.
        pending = { occurredAt, hasTime, rest: rest.slice(0, 1600) };
        continue;
      }
      pending = null;
      const description = rest.slice(0, cells.index).replace(/\s+/g, ' ').trim();
      const [debit, credit, balance] = cells.slice(1, 4).map(s => EMPTY_PDF_CELL.test(s) ? 0 : parseAmount(s));
      if (SKIP.test(description) || debit == null || credit == null || balance == null || Boolean(debit) === Boolean(credit)) continue;
      checkLimit(out);
      lastRowLine = lineNo;
      out.push({
        occurredAt, description: description.slice(0, 240), amountMinor: Math.abs(debit || credit),
        direction: debit ? 'debit' : 'credit', uncertain: false,
        balanceMinor: balance, ...(hasTime ? { hasTime } : {}),
      });
      continue;
    }
    const tokens = [...rest.matchAll(AMOUNT_TOKEN)];
    if (tokens.length === 0) continue;
    const description = rest
      .slice(0, tokens[0]!.index)
      .replace(/\s+/g, ' ')
      .trim();
    const balanceTok = tokens.length >= 2 ? tokens[tokens.length - 1]! : null;
    // Debit and credit columns often print 0.00 in the unused column.
    const amounts = balanceTok ? tokens.slice(0, -1) : tokens;
    const nonZero = amounts.filter((t) => parseAmount(t[0].replace(/\s*(?:Dr|Cr)$/i, '')) !== 0);
    if (nonZero.length !== 1) continue;
    const amountTok = nonZero[0]!;
    const balance = balanceTok ? parseAmount(balanceTok[0].replace(/\s*(?:Dr|Cr)$/i, '')) : null;
    if (SKIP.test(description)) {
      if (balance !== null || tokens.length === 1) prevBalance = balance ?? parseAmount(tokens[0]![0].replace(/\s*(?:Dr|Cr)$/i, ''));
      continue;
    }
    const raw = parseAmount(amountTok[0].replace(/\s*(?:Dr|Cr)$/i, ''));
    if (raw === null || raw === 0) continue;
    const value = Math.abs(raw);
    const marker = amountTok[1]?.toLowerCase();
    let direction: 'debit' | 'credit';
    let uncertain = false;
    if (marker === 'dr' || marker === 'cr') direction = marker === 'dr' ? 'debit' : 'credit';
    else if (raw < 0) direction = 'debit';
    else if (prevBalance !== null && balance !== null && Math.abs(balance - prevBalance) === value) {
      direction = balance < prevBalance ? 'debit' : 'credit';
    } else if (/\b(?:payment|money|funds?) received\b/i.test(description)) {
      // The word "payment" alone is weaker than the complete description.
      direction = 'credit';
      uncertain = true;
    } else if (/\b(?:withdraw\w*|debit\w*|purchase|payment|paid|transfer to|fee|charge)\b/i.test(description)) {
      direction = 'debit';
      uncertain = true;
    } else if (/\b(?:deposit\w*|credit\w*|salary|interest|received|transfer from|refund)\b/i.test(description)) {
      direction = 'credit';
      uncertain = true;
    } else {
      direction = 'debit';
      uncertain = true;
    }
    if (balance !== null) prevBalance = balance;
    checkLimit(out);
    lastRowLine = lineNo;
    out.push({ occurredAt, description: description.slice(0, 240), amountMinor: value, direction, uncertain,
      ...(hasTime ? { hasTime } : {}), ...(balance !== null ? { balanceMinor: balance } : {}) });
  }
  return out;
}

export interface StatementBalances {
  openingMinor: number | null;
  closingMinor: number | null;
  /** Inclusive statement start, not the first transaction date. */
  from: number | null;
  through: number | null;
}

export function readStatementBalances(text: string): StatementBalances {
  const source = normalizeDigits(text);
  const balance = (label: string) => {
    const matches = [...source.matchAll(new RegExp(
      String.raw`\b${label}\s+balance\s*:?\s*(?:[-–—][ \t]+){0,2}(\(?-?\d[\d,]*\.\d{2}\)?)(?:[ \t]*(Dr|Cr)\b)?`, 'gi',
    ))];
    const unique = new Set(matches.flatMap(m => {
      const amount = parseAmount(m[1]!);
      return amount === null ? [] : [m[2]?.toLowerCase() === 'dr' ? -Math.abs(amount) : amount];
    }));
    return unique.size === 1 ? [...unique][0]! : null;
  };
  const fieldDate = (label: string) => {
    const raw = new RegExp(String.raw`\b${label}(?:[ \t]+date[ \t]*:?[ \t]*|[ \t]*:[ \t]*|[ \t]+)(?=\d)`, 'i').exec(source);
    const after = raw ? readDate(source.slice(raw.index + raw[0].length))?.at : undefined;
    // Some numbered statements print the period dates only on the balance rows.
    const row = source.split(/\r?\n/).find(line => new RegExp(String.raw`\b${label === 'from' ? 'opening' : 'closing'} balance\b`, 'i').test(line) && readDate(line));
    const at = after ?? (row ? readDate(row)?.at : undefined);
    return at === undefined ? null : startOfDayNpt(at);
  };
  const from = fieldDate('from');
  const through = fieldDate('to');
  return {
    openingMinor: balance('opening'), closingMinor: balance('closing'),
    from: from !== null && through !== null && through < from ? null : from,
    through,
  };
}
