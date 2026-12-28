/**
 * Receipts shared into Kharcha from a wallet or bank app: work out whose
 * money it was, recognise a payment that is already recorded, and save the
 * rest. The receipt's text is kept in the encrypted ledger with what became
 * of it, so a misread layout can be found and fixed later.
 */
import { CATEGORY } from '../domain/categories';
import type { Account, Id, Transaction } from '../domain/models';
import { formatMinor } from '../domain/money';
import { MINUTE, startOfDayNpt, DAY } from '../domain/time';
import type { EngineContext } from '../engine/context';
import type { Ops } from '../engine/links';
import {
  canAutoSaveReceipt,
  parseReceiptText,
  receiptCategory,
  receiptCounterparty,
  receiptDirection,
  type ReceiptDirection,
  type SharedReceipt,
} from '../import/receipt';
import type { SqlExecutor } from '../storage/driver';
import { repos } from '../storage/repositories';
import { insertManual, inTx, LedgerError } from './ledger';

/** An alert this close to the receipt's own time is the same payment. */
const SAME_PAYMENT = 10 * MINUTE;
/** Further apart than that, up to here, the user is asked. */
const MAYBE_SAME_PAYMENT = 30 * MINUTE;
const MAX_TEXT = 20_000;

export type ReceiptSource = 'pdf' | 'image' | 'text';

export interface PreparedReceipt {
  sourceId: Id;
  /** Null when no amount could be read. */
  receipt: SharedReceipt | null;
  direction: ReceiptDirection | null;
  accountId: Id | null;
  counterparty: string;
  categoryId: Id | null;
  /** The payment is already in the ledger under one of the receipt's codes. */
  duplicate: boolean;
  transactionId?: Id | null;
  /** Clear enough to save without asking. */
  auto: boolean;
}

export interface ReceiptChoice {
  sourceId: Id;
  receipt: SharedReceipt;
  direction: ReceiptDirection;
  accountId: Id;
  counterparty: string | null;
  categoryId: Id | null;
  /** The user's answer when a similar payment exists. */
  match?: { sameAs: Id } | 'separate';
}

export type ReceiptResult =
  | { status: 'saved' | 'merged' | 'duplicate'; transactionId: Id | null }
  | { status: 'ask'; similar: Transaction };

/** Which side of the receipt is the user, by the numbers saved under Phones and SIMs. */
async function ownSides(ctx: EngineContext, receipt: SharedReceipt): Promise<{ payer: boolean; payee: boolean }> {
  const phones = await repos(ctx.db).phones.list();
  const isOwn = async (phone: string | null) => {
    if (!phone || !phones.length) return false;
    const fingerprint = await ctx.fingerprintPhone?.(phone).catch(() => null);
    return phones.some((p) =>
      p.numberFingerprint && fingerprint ? p.numberFingerprint === fingerprint : p.numberHint === phone.slice(-4));
  };
  const [payer, payee] = await Promise.all([isOwn(receipt.payer.phone), isOwn(receipt.payee.phone)]);
  return { payer, payee };
}

/** Keeps the receipt's text once, however many times it is shared. */
async function rememberText(ctx: EngineContext, source: ReceiptSource, text: string, receipt: SharedReceipt | null): Promise<Id> {
  const body = text.trim().slice(0, MAX_TEXT);
  const seen = await ctx.db.first<{ id: string }>('SELECT id FROM receipt_sources WHERE body = ?', [body]);
  if (seen) return seen.id;
  const id = ctx.newId();
  await ctx.db.run(
    'INSERT INTO receipt_sources (id, received_at, source, body, parsed_json, outcome) VALUES (?, ?, ?, ?, ?, ?)',
    [id, ctx.now(), source, body, JSON.stringify(receipt), receipt ? 'review' : 'unreadable'],
  );
  return id;
}

async function recordedAs(x: SqlExecutor, references: readonly string[]): Promise<Id | undefined> {
  if (!references.length) return undefined;
  const marks = references.map(() => '?').join(',');
  const shared = await x.first<{ transaction_id: string }>(
    `SELECT r.transaction_id FROM shared_receipts r JOIN transactions t ON t.id = r.transaction_id
      WHERE r.reference IN (${marks}) AND t.deleted = 0`,
    [...references],
  );
  if (shared) return shared.transaction_id;
  // The same payment may already be recorded from its SMS or notification.
  const observed = await x.first<{ id: string }>(
    `SELECT t.id FROM sms_observations o JOIN transactions t ON t.id = o.transaction_id
      WHERE UPPER(o.reference_value) IN (${marks}) AND o.status <> 'ignored' AND t.deleted = 0 LIMIT 1`,
    [...references],
  );
  return observed?.id;
}

/** Reads one shared receipt and decides what can be filled in. Saves nothing to the ledger's payments. */
export async function prepareReceipt(
  ctx: EngineContext, source: ReceiptSource, text: string, accounts: readonly Account[],
): Promise<PreparedReceipt> {
  const receipt = parseReceiptText(text);
  const sourceId = await rememberText(ctx, source, text, receipt);
  const active = accounts.filter((a) => !a.archived);
  if (!receipt) {
    return { sourceId, receipt, direction: null, accountId: null, counterparty: '', categoryId: null, duplicate: false, auto: false };
  }
  const own = await ownSides(ctx, receipt);
  const direction = receiptDirection(receipt, own);
  // A forwarded deposit may belong to another wallet. Preselect income but ask
  // before saving when a named recipient number isn't one of the user's.
  const checkRecipient = direction === 'credit' && !!receipt.payee.phone && !own.payee;
  const matching = receipt.provider ? active.filter((a) => a.institutionId === receipt.provider) : [];
  const account = receipt.provider
    ? (matching.length === 1 ? matching[0] : undefined)
    : active.length === 1 ? active[0] : undefined;
  const transactionId = await recordedAs(ctx.db, receipt.references);
  const duplicate = transactionId !== undefined;
  return {
    sourceId,
    receipt,
    direction,
    accountId: account?.id ?? null,
    counterparty: direction ? receiptCounterparty(receipt, direction) ?? '' : '',
    categoryId: direction ? receiptCategory(receipt, direction) : null,
    duplicate, transactionId,
    // A digit can be misread on a picture, so the user always checks it.
    auto: !duplicate && !checkRecipient && source !== 'image' && canAutoSaveReceipt(receipt, direction, matching.length),
  };
}

/** Payments on the account that could be this receipt: captured alerts near its time, or hand-typed entries that day. */
async function similarPayments(o: Ops, x: SqlExecutor, c: ReceiptChoice, at: number) {
  const day = startOfDayNpt(at);
  const nearby = await o.r.transactions.find({
    accountId: c.accountId,
    direction: c.direction,
    amountMinor: c.receipt.amountMinor,
    from: Math.min(day, at - MAYBE_SAME_PAYMENT),
    to: Math.max(day + DAY, at + MAYBE_SAME_PAYMENT + 1),
  });
  const out: { tx: Transaction; certain: boolean }[] = [];
  for (const tx of nearby) {
    const captured = tx.source === 'sms';
    const gap = Math.abs(tx.occurredAt - at);
    if (captured && c.receipt.hasTime && gap > MAYBE_SAME_PAYMENT) continue;
    // Already explained by a different receipt: two payments of the same amount.
    if (await x.first('SELECT 1 AS ok FROM shared_receipts WHERE transaction_id = ?', [tx.id])) continue;
    const otherCode = (await o.r.observations.forTransaction(tx.id)).some((obs) => obs.reference != null);
    out.push({ tx, certain: captured && c.receipt.hasTime && gap <= SAME_PAYMENT && !otherCode });
  }
  return out;
}

function noteFor(receipt: SharedReceipt): string {
  return [
    receipt.remarks,
    receipt.feeMinor > 0 ? `Charge ${formatMinor(receipt.feeMinor)}` : null,
    receipt.reference ? `Ref ${receipt.reference}` : null,
  ].filter(Boolean).join(' · ');
}

/** The payment is already recorded: add what only the receipt knows, never overriding the user. */
async function enrich(o: Ops, tx: Transaction, c: ReceiptChoice): Promise<void> {
  const free = tx.confidence !== 'user_verified';
  const open = free && tx.flow === 'expense' && (tx.categoryId === null || tx.categorySource === 'fallback');
  await o.r.transactions.update(tx.id, {
    ...(free && c.counterparty && !tx.transferId ? { counterparty: c.counterparty.slice(0, 60) } : {}),
    ...(open && c.categoryId ? { categoryId: c.categoryId, categorySource: 'keyword' as const } : {}),
    ...(free ? { confidence: 'confirmed' as const } : {}),
    ...(tx.note ? {} : { note: noteFor(c.receipt) || null }),
  }, o.now());
  await o.r.reviews.closeForTransaction(tx.id, ['low_confidence'], o.now());
}

/** Saves a receipt, or attaches it to the payment an alert already recorded. */
export function saveReceipt(ctx: EngineContext, c: ReceiptChoice): Promise<ReceiptResult> {
  return inTx(ctx, async (o, x) => {
    const { receipt } = c;
    if (receipt.status === 'failed' || receipt.status === 'pending') {
      throw new LedgerError(`This payment is ${receipt.status}, so it was not saved.`);
    }
    const finish = async (status: 'saved' | 'merged' | 'duplicate', transactionId: Id | null): Promise<ReceiptResult> => {
      if (transactionId && status !== 'duplicate') {
        for (const reference of receipt.references) {
          await x.run('INSERT OR REPLACE INTO shared_receipts (reference, provider, transaction_id, created_at) VALUES (?, ?, ?, ?)',
            [reference, receipt.provider, transactionId, o.now()]);
        }
      }
      await x.run('UPDATE receipt_sources SET outcome = ?, transaction_id = COALESCE(?, transaction_id) WHERE id = ?',
        [status, transactionId, c.sourceId]);
      return { status, transactionId };
    };

    const existing = await recordedAs(x, receipt.references);
    if (existing !== undefined) return finish('duplicate', existing);

    const at = receipt.occurredAt ?? o.now();
    if (c.match !== 'separate') {
      const similar = await similarPayments(o, x, c, at);
      const chosen = c.match
        ? similar.find((s) => s.tx.id === (c.match as { sameAs: Id }).sameAs)
        : similar.length === 1 && similar[0]!.certain ? similar[0] : undefined;
      if (chosen) {
        await enrich(o, chosen.tx, c);
        return finish('merged', chosen.tx.id);
      }
      if (similar[0]) return { status: 'ask', similar: similar[0].tx };
    }

    const out = c.direction === 'debit';
    const guessed = c.categoryId !== null && c.categoryId === receiptCategory(receipt, c.direction);
    const tx = await insertManual(
      o,
      {
        accountId: c.accountId,
        amountMinor: receipt.amountMinor,
        occurredAt: at,
        categoryId: c.categoryId ?? (out ? null : CATEGORY.otherIncome),
        categorySource: guessed ? 'keyword' : 'user',
        counterparty: c.counterparty,
        note: noteFor(receipt),
      },
      c.direction,
      out ? 'expense' : 'income',
      out ? (c.counterparty ? 'purchase' : 'other') : 'income',
      'confirmed',
    );
    return finish('saved', tx.id);
  });
}

