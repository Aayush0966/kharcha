import { CATEGORY, selectableCategory } from '../domain/categories';
import type { Id, SmsObservation, Transaction } from '../domain/models';
import { DAY, MINUTE, formatLocalDate, startOfDayNpt, NPT_OFFSET_MS, type Period } from '../domain/time';
import type { EngineContext } from '../engine/context';
import { categorizeByKeywords } from '../engine/categorizer';
import type { ImportRow } from '../import/statement';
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

export async function matchStatement(
  ctx: EngineContext, accountId: Id, rows: readonly ImportRow[],
): Promise<Map<number, StatementMatch>> {
  return matchRows(repos(ctx.db), accountId, rows);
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
        if (c.tx && startOfDayNpt(c.tx.occurredAt) === day && payment(c.tx) === payment(row)) close.push(c);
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
      const guessed = !named && r.direction === 'debit' ? categorizeByKeywords(r.description) : null;
      return {
        accountId,
        direction: r.direction,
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

const signature = (match?: StatementMatch) => match?.kind === 'sms' ? 'sms:' + match.transactionId + ':' + Number(match.confirmed) : match?.kind;

export async function commitStatement(
  ctx: EngineContext, accountId: Id, rows: readonly ImportRow[], include: readonly boolean[],
  reviewed: ReadonlyMap<number, StatementMatch>, fileName: string, opening?: Opening,
  pdf?: { text: string; pages: number },
): Promise<{ fresh: Map<number, StatementMatch> } | { count: number; saved: number }> {
  return ctx.db.transaction(async db => {
    const o: Ops = { r: repos(db), newId: ctx.newId, now: ctx.now };
    const account = await o.r.accounts.get(accountId);
    if (!account || account.archived) throw new Error('Choose an active account.');
    const fresh = await matchRows(o.r, accountId, rows);
    if (include.some((v, i) => v && signature(fresh.get(i)) !== signature(reviewed.get(i)))) return { fresh };
    const newRows: ImportRow[] = [];
    let saved = 0;
    for (const [i, row] of rows.entries()) {
      const match = fresh.get(i);
      if (match?.kind === 'sms') {
        if (!match.confirmed && signature(reviewed.get(i)) === signature(match)) {
          await o.r.transactions.confirmStatement(match.transactionId, row.occurredAt);
          saved++;
        }
        continue;
      }
      if (!include[i]) continue;
      newRows.push(row);
    }
    const count = await insertRows(o, accountId, newRows, fileName, opening, ctx.fingerprintPhone);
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
    return { count, saved };
  });
}

/** A cell that a spreadsheet would read as a formula is prefixed with ' so it stays text. */
function cell(v: string): string {
  const safe = /^(?:\s*[=+\-@]|[\t\r\n])/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function decimal(minor: number): string {
  return `${Math.trunc(minor / 100)}.${String(Math.abs(minor % 100)).padStart(2, '0')}`;
}

/**
 * Every transaction as CSV, oldest first, in Nepal time. The columns are the
 * ones `rowsFromCsv` reads back, so an export can be imported again.
 */
export async function exportCsv(ctx: EngineContext, filter: { accountId?: Id; period?: Period } = {}): Promise<{ csv: string; count: number }> {
  const r = repos(ctx.db);
  const [txs, accounts, categories] = await Promise.all([r.transactions.find({ accountId: filter.accountId, ...filter.period }), r.accounts.listAll(), r.categories.list()]);
  const acc = new Map(accounts.map((a) => [a.id, a.name]));
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  const lines = [['Date', 'Account', 'Direction', 'Amount', 'Flow', 'Category', 'Counterparty', 'Note', 'Source'].join(',')];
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
      ]
        .map(cell)
        .join(','),
    );
  }
  return { csv: lines.join('\n') + '\n', count: txs.length };
}
