import { CATEGORY, selectableCategory } from '../domain/categories';
import type { Id } from '../domain/models';
import { formatLocalDate, NPT_OFFSET_MS, type Period } from '../domain/time';
import type { EngineContext } from '../engine/context';
import { categorizeByKeywords } from '../engine/categorizer';
import type { ImportRow } from '../import/statement';
import { repos } from '../storage/repositories';
import { addImported } from './ledger';

const DAY_MS = 24 * 60 * 60 * 1000;

function nptDay(at: number): number {
  return Math.floor((at + NPT_OFFSET_MS) / DAY_MS);
}

/**
 * Indexes of rows that look already recorded on this account: same day,
 * direction and amount as a transaction there. Each existing transaction
 * vouches for one row only, so two real Rs 800 payments on one day are
 * not both hidden by one recorded payment.
 */
export async function findAlreadyRecorded(ctx: EngineContext, accountId: Id, rows: readonly ImportRow[]): Promise<Set<number>> {
  if (rows.length === 0) return new Set();
  const from = Math.min(...rows.map((r) => r.occurredAt)) - DAY_MS;
  const to = Math.max(...rows.map((r) => r.occurredAt)) + DAY_MS;
  const existing = await repos(ctx.db).transactions.find({ accountId, from, to });
  const pool = new Map<string, number>();
  for (const t of existing) {
    const k = `${nptDay(t.occurredAt)}:${t.direction}:${t.amountMinor}`;
    pool.set(k, (pool.get(k) ?? 0) + 1);
  }
  const out = new Set<number>();
  rows.forEach((r, i) => {
    const k = `${nptDay(r.occurredAt)}:${r.direction}:${r.amountMinor}`;
    const left = pool.get(k) ?? 0;
    if (left > 0) {
      pool.set(k, left - 1);
      out.add(i);
    }
  });
  return out;
}

export async function importRows(ctx: EngineContext, accountId: Id, rows: readonly ImportRow[], fileName: string): Promise<number> {
  const categories = (await repos(ctx.db).categories.list()).filter(selectableCategory);
  const note = `Imported from ${fileName}`.slice(0, 120);
  return addImported(
    ctx,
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
  );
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
