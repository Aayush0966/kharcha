import { CATEGORY, selectableCategory } from '../domain/categories';
import type { Account, AccountKind, Id, SmsObservation, Transaction } from '../domain/models';
import { minor as toMinor } from '../domain/money';
import { DAY, MINUTE, formatLocalDate, startOfDayNpt, NPT_OFFSET_MS, type Period } from '../domain/time';
import type { EngineContext } from '../engine/context';
import { categorizeByKeywords } from '../engine/categorizer';
import type { CsvAccountBalance, ImportRow } from '../import/statement';
import { repos } from '../storage/repositories';
import type { Ops } from '../engine/links';
import { saveImported } from './ledger';

type Signal = Pick<SmsObservation, 'amountMinor' | 'direction' | 'receivedAt' | 'reference' | 'balanceMinor'>;
export type StatementMatch =
  | { kind: 'recorded' }
  | { kind: 'sms'; transactionId: Id; confirmed: boolean }
  | { kind: 'review' };

function statementSmsWindow(rows: readonly ImportRow[]) {
  return rows.length ? {
    from: startOfDayNpt(Math.min(...rows.map(r => r.occurredAt))) - DAY,
    to: startOfDayNpt(Math.max(...rows.map(r => r.occurredAt))) + 2 * DAY,
  } : null;
}

const reference = (s: string) => /^[A-Z0-9][A-Z0-9_/-]{4,62}[A-Z0-9]$/i.test(s) && /[0-9]/.test(s) ? s.toUpperCase() : null;

function referenceTokens(description: string) {
  const refs = new Set<string>();
  for (const run of description.toUpperCase().match(/[A-Z0-9_-]+(?:\/[A-Z0-9_-]+)*/g) ?? []) {
    const parts = run.split('/');
    for (let from = 0; from < parts.length; from++) {
      for (let end = from + 1; end <= parts.length; end++) {
        const token = parts.slice(from, end).join('/');
        if (token.length > 64) break;
        if (reference(token)) refs.add(token);
      }
    }
  }
  return refs;
}

const payment = (t: { direction: string; amountMinor: number }) => t.direction + ':' + t.amountMinor;

const normName = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');

/** Account a row belongs to: its Account column when it names a known account. */
function routedAccount(accounts: readonly Account[], fallbackId: Id, row: ImportRow): Id | null {
  if (!row.sourceAccount) return fallbackId;
  const named = accounts.find((a) => !a.archived && normName(a.name) === normName(row.sourceAccount!));
  return named ? named.id : null; // unknown account: created on import, nothing to match yet
}

export async function matchStatement(
  ctx: EngineContext, accountId: Id, rows: readonly ImportRow[],
): Promise<Map<number, StatementMatch>> {
  return matchAll(repos(ctx.db), accountId, rows);
}

async function matchAll(r: ReturnType<typeof repos>, accountId: Id, rows: readonly ImportRow[]) {
  const accounts = await r.accounts.listAll();
  const groups = new Map<Id, number[]>();
  rows.forEach((row, i) => {
    const target = routedAccount(accounts, accountId, row);
    if (target) groups.set(target, [...(groups.get(target) ?? []), i]);
  });
  const out = new Map<number, StatementMatch>();
  for (const [target, indices] of groups) {
    const matches = await matchRows(r, target, indices.map((i) => rows[i]!));
    for (const [j, match] of matches) out.set(indices[j]!, match);
  }
  return out;
}

async function matchRows(r: ReturnType<typeof repos>, accountId: Id, rows: readonly ImportRow[]) {
  const out = new Map<number, StatementMatch>();
  const window = statementSmsWindow(rows);
  if (!window) return out;
  const [existing, savedSms] = await Promise.all([
    r.transactions.find({ accountId, ...window }),
    r.observations.statementSms(accountId, window.from, window.to),
  ]);

  type Candidate = { id: string; signals: Signal[]; match: StatementMatch; tx?: Transaction };
  const saved = new Map<Id, Candidate>();
  const byAmount = new Map<string, Candidate[]>();
  const byRef = new Map<string, Candidate[]>();
  const push = (map: Map<string, Candidate[]>, k: string, c: Candidate) => {
    const list = map.get(k);
    if (!list) map.set(k, [c]);
    else if (!list.includes(c)) list.push(c);
  };
  for (const tx of existing) {
    const c: Candidate = { id: tx.id, signals: [], tx, match: { kind: 'recorded' } };
    saved.set(tx.id, c);
    push(byAmount, payment(tx), c);
  }
  for (const o of savedSms) {
    const c = saved.get(o.transactionId!);
    if (!c) continue;
    c.match = { kind: 'sms', transactionId: c.id, confirmed: c.tx?.statementAt != null };
    c.signals.push(o);
    const ref = o.reference && reference(o.reference);
    if (ref) push(byRef, ref, c);
  }
  const options = rows.map(row => {
    if (row.uncertain) return { exact: [], close: [], conflict: false };
    const day = startOfDayNpt(row.occurredAt);
    const explicit = row.reference && reference(row.reference);
    const rowTokens = explicit ? new Set([explicit]) : referenceTokens(row.description);
    const close: Candidate[] = [];
    const exact: Candidate[] = [];
    let conflict = false;
    const candidates = new Set([...byAmount.get(payment(row)) ?? [], ...[...rowTokens].flatMap(t => byRef.get(t) ?? [])]);
    for (const c of candidates) {
      if (!c.signals.length) {
        if (c.tx && startOfDayNpt(c.tx.occurredAt) === day && payment(c.tx) === payment(row)) {
          const rowText = normName(row.description);
          const txText = normName(c.tx.counterparty ?? '');
          const textAgrees = !rowText || !txText || rowText === txText || rowText.includes(txText) || txText.includes(rowText);
          const flowAgrees = !row.flow || row.flow === c.tx.flow;
          if (textAgrees && flowAgrees) close.push(c);
        }
        continue;
      }
      let closeHit = false;
      let exactHit = false;
      let conflictHit = false;
      for (const signal of c.signals) {
        const gap = Math.abs(signal.receivedAt - row.occurredAt);
        const sameDay = startOfDayNpt(signal.receivedAt) === day;
        const ref = signal.reference && reference(signal.reference);
        const sameRef = !!ref && rowTokens.has(ref) && gap < 2 * DAY;
        const sameTime = row.hasTime ? gap <= 15 * MINUTE : sameDay;
        const sameBalance = sameDay && row.balanceMinor != null && row.balanceMinor === signal.balanceMinor;
        if (!sameRef && !sameTime && !sameDay) continue;
        if ((explicit && ref && explicit !== ref) ||
            (row.balanceMinor != null && signal.balanceMinor != null && row.balanceMinor !== signal.balanceMinor) ||
            payment(signal) !== payment(row) || (c.tx && payment(c.tx) !== payment(row))) {
          if (sameRef || sameTime) conflictHit = true;
        } else if (sameRef || sameBalance) exactHit = true;
        else if (sameTime) closeHit = true;
        else conflictHit = true;
      }
      if (exactHit && !conflictHit) exact.push(c);
      else if (closeHit && !conflictHit) close.push(c);
      else if (conflictHit) conflict = true;
    }
    return { exact, close, conflict };
  });

  const used = new Set<string>();
  // Mutual uniqueness: one SMS may never match two rows, even if both have the same amount.
  for (const pass of ['exact', 'close'] as const) {
    const claims = new Map<string, number>();
    const choices = options.map((o, i) => {
      if (out.has(i) || (pass === 'close' && (o.exact.length || o.conflict))) return [];
      const available = o[pass].filter(c => !used.has(c.id));
      for (const c of available) claims.set(c.id, (claims.get(c.id) ?? 0) + 1);
      return available;
    });
    choices.forEach(([c, ...others], i) => {
      if (c && !others.length && claims.get(c.id) === 1) {
        out.set(i, c.match);
        used.add(c.id);
      }
    });
  }
  options.forEach((o, i) => {
    if (!out.has(i) && (o.exact.length || o.close.length || o.conflict)) out.set(i, { kind: 'review' });
  });
  return out;
}

type Opening = { amountMinor: number; at: number };

async function insertRows(o: Ops, accountId: Id, rows: readonly ImportRow[], fileName: string, opening?: Opening,
  fingerprintPhone?: EngineContext['fingerprintPhone'],
) {
  const categories = (await o.r.categories.list()).filter(selectableCategory);
  const note = `Imported from ${fileName}`.slice(0, 120);
  return saveImported(
    o,
    rows.map((r) => {
      const named = categories.find((c) => c.name === r.category && c.kind === (r.direction === 'debit' ? 'expense' : 'income'));
      const guessed = !named && !r.flow && r.direction === 'debit' ? categorizeByKeywords(r.description) : null;
      return {
        accountId,
        direction: r.direction,
        flow: r.flow,
        amountMinor: r.amountMinor,
        occurredAt: r.occurredAt,
        counterparty: r.description || null,
        categoryId: named?.id ?? guessed ?? (r.direction === 'credit' ? CATEGORY.otherIncome : null),
        categorySource: named ? 'user' as const : guessed ? 'keyword' as const : 'fallback' as const,
        note: r.note ?? note,
      };
    }),
    opening && { ...opening, accountId },
    fingerprintPhone,
  );
}

export async function importRows(ctx: EngineContext, accountId: Id, rows: readonly ImportRow[], fileName: string, opening?: Opening): Promise<number> {
  return ctx.db.transaction(db => insertRows({ r: repos(db), newId: ctx.newId, now: ctx.now }, accountId, rows, fileName, opening, ctx.fingerprintPhone));
}

async function ensureAccount(o: Ops, name: string): Promise<Account> {
  const accounts = await o.r.accounts.listAll();
  const existing = accounts.find((a) => !a.archived && normName(a.name) === normName(name));
  if (existing) return existing;
  const institutions = await o.r.institutions.list();
  const institution = institutions.find((i) =>
    normName(i.name) === normName(name) || i.aliases.some((a) => normName(a) === normName(name)));
  const kind: AccountKind = institution?.kind === 'wallet' || institution?.kind === 'payment_network' ? 'wallet'
    : institution?.kind === 'cash' ? 'cash'
    : institution?.kind === 'bank' || /bank/i.test(name) ? 'bank_account'
    : /esewa|khalti|wallet/i.test(name) ? 'wallet' : 'other';
  const at = o.now();
  const account: Account = {
    id: o.newId(), institutionId: institution?.id ?? null, name: name.trim().slice(0, 60), kind,
    currency: 'NPR', numberHint: null, openingBalanceMinor: toMinor(0), openingBalanceAt: null,
    archived: false, createdAt: at, updatedAt: at,
  };
  await o.r.accounts.insert(account);
  return account;
}

const signature = (match?: StatementMatch) => match?.kind === 'sms' ? 'sms:' + match.transactionId + ':' + Number(match.confirmed) : match?.kind;

export async function commitStatement(
  ctx: EngineContext, accountId: Id, rows: readonly ImportRow[], include: readonly boolean[],
  reviewed: ReadonlyMap<number, StatementMatch>, fileName: string, opening?: Opening,
  pdf?: { text: string; pages: number },
  accountBalances?: readonly CsvAccountBalance[],
): Promise<{ fresh: Map<number, StatementMatch> } | { count: number; saved: number; skippedDuplicates: number; openingsApplied: number }> {
  return ctx.db.transaction(async db => {
    const o: Ops = { r: repos(db), newId: ctx.newId, now: ctx.now };
    const account = await o.r.accounts.get(accountId);
    if (!account || account.archived) throw new Error('Choose an active account.');
    const fresh = await matchAll(o.r, accountId, rows);
    if (include.some((v, i) => v && signature(fresh.get(i)) !== signature(reviewed.get(i)))) return { fresh };
    const newRows: ImportRow[] = [];
    let saved = 0;
    let skippedDuplicates = 0;
    for (const [i, row] of rows.entries()) {
      const match = fresh.get(i);
      if (match?.kind === 'sms') {
        if (!match.confirmed && signature(reviewed.get(i)) === signature(match)) {
          await o.r.transactions.confirmStatement(match.transactionId, row.occurredAt);
          saved++;
        }
        continue;
      }
      // Already recorded: reimporting an export over existing data must not duplicate.
      if (match?.kind === 'recorded') {
        skippedDuplicates++;
        continue;
      }
      if (!include[i]) continue;
      newRows.push(row);
    }
    // Route each row to its Account column, creating accounts the file names
    // but this phone does not have yet (fresh install reimport).
    const byAccount = new Map<Id, ImportRow[]>();
    for (const row of newRows) {
      const target = row.sourceAccount ? (await ensureAccount(o, row.sourceAccount)).id : accountId;
      byAccount.set(target, [...(byAccount.get(target) ?? []), row]);
    }
    // Restore opening balances from a Kharcha export where none is set yet;
    // an existing opening balance is never overwritten.
    let openingsApplied = 0;
    for (const balance of accountBalances ?? []) {
      if (balance.openingMinor === null || (balance.openingMinor === 0 && balance.openingAt === null)) continue;
      const target = await ensureAccount(o, balance.name);
      if (target.openingBalanceMinor === 0 && target.openingBalanceAt === null) {
        await o.r.accounts.update(target.id, {
          openingBalanceMinor: toMinor(balance.openingMinor),
          openingBalanceAt: balance.openingAt,
        }, o.now());
        openingsApplied++;
      }
    }
    let count = 0;
    for (const [target, group] of byAccount) {
      count += await insertRows(o, target, group, fileName,
        target === accountId ? opening : undefined, ctx.fingerprintPhone);
    }
    if (!byAccount.size && opening) {
      await insertRows(o, accountId, [], fileName, opening, ctx.fingerprintPhone);
    }
    if (pdf) {
      // Keep source data and the user's row decisions in the same encrypted
      // transaction as the posted entries. Never persist a URI or password.
      await db.run(
        `INSERT INTO statement_sources (id, account_id, imported_at, file_name, extracted_text, page_count, rows_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [ctx.newId(), accountId, ctx.now(), fileName, pdf.text, pdf.pages,
          JSON.stringify({ rows, include, matches: [...fresh], opening })],
      );
    }
    return { count, saved, skippedDuplicates, openingsApplied };
  });
}

/** A cell that a spreadsheet would read as a formula is prefixed with ' so it stays text. */
function cell(v: string): string {
  const safe = /^(?:\s*[=+\-@]|[\t\r\n])/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function decimal(minor: number): string {
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(minor);
  return `${sign}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

/**
 * Every transaction as CSV, oldest first, in Nepal time. The columns are the
 * ones `rowsFromCsv` reads back, so an export can be imported again: all
 * accounts in one file, transfers included, with each account's opening and
 * closing balance for restore and verification.
 */
export async function exportCsv(ctx: EngineContext, filter: { accountId?: Id; period?: Period } = {}): Promise<{ csv: string; count: number }> {
  const r = repos(ctx.db);
  const [txs, accounts, categories] = await Promise.all([r.transactions.find({ accountId: filter.accountId, ...filter.period }), r.accounts.listAll(), r.categories.list()]);
  const acc = new Map(accounts.map((a) => [a.id, a.name]));
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  // Closing balance per account, for verification after a reimport.
  const closing = new Map<Id, number>();
  for (const a of accounts) {
    const all = await r.transactions.find({ accountId: a.id });
    const net = all
      .filter((t) => a.openingBalanceAt === null || t.occurredAt >= a.openingBalanceAt)
      .reduce((sum, t) => sum + (t.direction === 'credit' ? t.amountMinor : -t.amountMinor), 0);
    closing.set(a.id, a.openingBalanceMinor + net);
  }
  const balanceCells = (a: Account | undefined) => a ? [
    decimal(a.openingBalanceMinor),
    decimal(closing.get(a.id) ?? a.openingBalanceMinor),
    a.openingBalanceAt === null ? '' : formatLocalDate(a.openingBalanceAt),
  ] : ['', '', ''];
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const lines = [['Date', 'Account', 'Direction', 'Amount', 'Flow', 'Category', 'Counterparty', 'Note', 'Source', 'Opening Balance', 'Closing Balance', 'Opening Date'].join(',')];
  for (const t of [...txs].sort((a, b) => a.occurredAt - b.occurredAt)) {
    const local = new Date(t.occurredAt + NPT_OFFSET_MS);
    const time = `${String(local.getUTCHours()).padStart(2, '0')}:${String(local.getUTCMinutes()).padStart(2, '0')}`;
    lines.push(
      [
        `${formatLocalDate(t.occurredAt)} ${time}`,
        acc.get(t.accountId) ?? '',
        t.direction,
        decimal(t.amountMinor),
        t.flow,
        t.categoryId ? (cat.get(t.categoryId) ?? '') : '',
        t.counterparty ?? '',
        t.note ?? '',
        t.capture ?? t.source,
        ...balanceCells(byId.get(t.accountId)),
      ]
        .map(cell)
        .join(','),
    );
  }
  // Accounts with no exported rows still carry their opening balance, so a
  // reimport restores it instead of starting from zero.
  const exported = new Set(txs.map((t) => t.accountId));
  for (const a of accounts) {
    if (exported.has(a.id)) continue;
    if (filter.accountId ? a.id !== filter.accountId : a.archived) continue;
    if (a.openingBalanceMinor === 0 && a.openingBalanceAt === null) continue;
    lines.push([
      `${formatLocalDate(a.openingBalanceAt ?? ctx.now())} 00:00`, a.name, 'credit',
      decimal(Math.abs(a.openingBalanceMinor)), 'opening_balance', '', '', 'Opening balance', 'manual',
      ...balanceCells(a),
    ].map(cell).join(','));
  }
  return { csv: lines.join('\n') + '\n', count: txs.length };
}
