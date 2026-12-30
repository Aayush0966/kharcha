/**
 * Shared-receipt parsing: turns the text of a wallet or bank receipt (shared
 * as a PDF or plain text) into one payment, in or out. Pure and
 * deterministic. Labelled fields are read first; a receipt that cannot be
 * read confidently leaves fields null, so the review screen asks instead of
 * guessing.
 */
import { normalizeDigits, parseAmountToMinor, ZERO, type Minor } from '../domain/money';
import { NPT_OFFSET_MS } from '../domain/time';
import { categorizeByKeywords } from '../engine/categorizer';

export type ReceiptProvider = 'esewa' | 'khalti';

export type ReceiptStatus = 'complete' | 'failed' | 'pending' | 'unknown';

/** One side of the payment. `phone` is used to recognise the user and is never saved as text on a payment. */
export interface ReceiptParty {
  name: string | null;
  phone: string | null;
}

export interface SharedReceipt {
  provider: ReceiptProvider | null;
  amountMinor: Minor;
  /** Charge on top of the amount; 0 when the receipt shows none. */
  feeMinor: Minor;
  /** Nepal time. Null when the receipt carries no readable date. */
  occurredAt: number | null;
  hasTime: boolean;
  /** Reference/transaction code, upper-cased; the dedupe key. Null if absent. */
  reference: string | null;
  /** Every code on the receipt, `reference` first. A bank alert may quote any of them. */
  references: string[];
  status: ReceiptStatus;
  payer: ReceiptParty;
  payee: ReceiptParty;
  /** Paid by scanning or at a merchant: money out even when the user's own number is not on the receipt. */
  merchantPayment: boolean;
  /** Explicit direction on the receipt, independent of inferred ownership. */
  statedDirection: ReceiptDirection | 'conflict' | null;
  /** The note the payer typed, e.g. "petrol". */
  remarks: string | null;
  /** What the payment is for, on receipts that name no other party (a top-up, a bill). */
  title: string | null;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/** Label spellings seen on receipts, longest first so "Transaction Date" wins over "Transaction". */
const LABELS: Record<string, readonly string[]> = {
  amount: ['total price', 'total amount', 'paid amount', 'transaction amount', 'payment amount', 'amount paid', 'amount'],
  fee: ['service charge', 'charge', 'fee'],
  reference: ['reference code', 'reference number', 'reference no', 'reference id', 'transaction id', 'transaction code',
    'transaction number', 'transaction no', 'txn id', 'txn code', 'txn no', 'reference'],
  otherReference: ['ref_no', 'ref no', 'ref id', 'ref'],
  date: ['transaction date', 'payment date', 'date & time', 'date/time', 'date'],
  time: ['time'],
  status: ['transaction state', 'transaction status', 'payment status', 'status'],
  payer: ['received from', 'initiator name', 'sender name', 'paid by', 'from'],
  payerPhone: ['sender esewa id', 'initiator esewa id', 'sender id'],
  payee: ['sent to', 'receiver name', 'recipient name', 'merchant name', 'paid to', 'merchant', 'receiver', 'recipient', 'to'],
  payeePhone: ['receiver esewa id', 'receiver id', 'recipient id'],
  type: ['transaction type', 'payment type'],
  user: ['user'],
  bank: ['bank'],
  title: ['title', 'service name', 'service', 'payment for', 'description'],
  product: ['product name', 'product id'],
  purpose: ['purpose'],
  remarks: ['remarks', 'remark'],
  ignored: ['bank reference', 'request unique id', 'payment method', 'payment network', 'channel', 'discount', 'cashback', 'balance', 'signature'],
};

type Field = keyof typeof LABELS;

const escapeLabel = (label: string) => label.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/ /g, '\\s+');
const LABEL_LIST = Object.entries(LABELS)
  .flatMap(([field, labels]) => labels.map((label) => ({ field, label })))
  .sort((a, b) => b.label.length - a.label.length);
const FIELD_OF = new Map(LABEL_LIST.map(({ field, label }) => [label, field]));
const ANY_LABEL = LABEL_LIST.map(({ label }) => escapeLabel(label)).join('|');
const LINE_FIELD = new RegExp(`^(${ANY_LABEL})(?:\\s*[:#]\\s*|\\s+-\\s+|\\s+)(\\S.*)$`, 'i');
/** A second "Label :" printed on the same row, as eSewa's two-column header does. */
const INLINE_FIELD = new RegExp(`\\s+(?=(?:${ANY_LABEL})\\s*:)`, 'gi');

/** Whether a line is only a label, with its value printed below it. */
export const isReceiptLabel = (line: string) => FIELD_OF.has(line.toLowerCase().replace(/\s*[:#-]\s*$/, '').replace(/\s+/g, ' ').trim());

/** First value of each labelled field. */
function fieldsOf(lines: string[]): Map<Field, string> {
  const out = new Map<Field, string>();
  for (const part of lines.flatMap((line) => line.split(INLINE_FIELD))) {
    const m = LINE_FIELD.exec(part.trim());
    const field = m && FIELD_OF.get(m[1]!.toLowerCase().replace(/\s+/g, ' '));
    if (field && !out.has(field)) out.set(field, m[2]!.trim());
  }
  return out;
}

const AMOUNT = /^(?:npr|rs\.?)?\s*[+-]?([\d,]+(?:\.\d{1,2})?)(?![\d.])/i;

function moneyOf(value: string | undefined): Minor | null {
  const m = value ? AMOUNT.exec(value) : null;
  return m ? parseAmountToMinor(m[1]!) : null;
}

function providerOf(text: string): ReceiptProvider | null {
  if (/\be-?sewa\b/i.test(text)) return 'esewa';
  if (/\bkhalti\b/i.test(text)) return 'khalti';
  return null;
}

/** The labelled amount; otherwise the first Rs/NPR amount that is not a balance, fee or discount. */
function amountOf(fields: Map<Field, string>, lines: string[]): Minor | null {
  const labelled = moneyOf(fields.get('amount'));
  if (labelled !== null) return labelled;
  for (const line of lines) {
    if (/\b(?:balance|charge|fee|discount|cashback)\b/i.test(line)) continue;
    const m = /(?:^|[\s:-])(?:npr|rs\.?)\s*[+-]?([\d,]+(?:\.\d{1,2})?)/i.exec(line);
    const value = m ? parseAmountToMinor(m[1]!) : null;
    if (value !== null) return value;
  }
  return null;
}

/** A code, not a bare word: "Ref: payment" is not a reference. */
function codeOf(value: string | undefined): string | null {
  const m = value ? /^[A-Za-z0-9][A-Za-z0-9\-_/]{3,63}/.exec(value) : null;
  const code = m?.[0].replace(/[-_/]+$/, '').toUpperCase();
  return code && (/\d/.test(code) || code.length >= 6) ? code : null;
}

function statusOf(fields: Map<Field, string>, all: string): ReceiptStatus {
  const text = fields.get('status') ?? all;
  if (/\b(?:failed|failure|declined|cancelled|canceled|rejected)\b/i.test(text)) return 'failed';
  if (/\b(?:pending|processing|initiated|in\s+progress)\b/i.test(text)) return 'pending';
  if (/\b(?:complete|completed|success|successful|paid)\b/i.test(text)) return 'complete';
  return 'unknown';
}

interface Clock { hour: number; minute: number; second: number }

function clockOf(text: string): Clock | null {
  const m = /\b([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?\s*(am|pm)?\b/i.exec(text);
  if (!m) return null;
  let hour = Number(m[1]);
  const meridiem = m[4]?.toLowerCase();
  if (meridiem === 'pm' && hour < 12) hour += 12;
  if (meridiem === 'am' && hour === 12) hour = 0;
  return { hour, minute: Number(m[2]), second: Number(m[3] ?? 0) };
}

function toEpoch(y: number, mo: number, d: number, clock: Clock | null): number | null {
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const utc = Date.UTC(y, mo - 1, d, clock?.hour ?? 12, clock?.minute ?? 0, clock?.second ?? 0);
  const check = new Date(utc);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return utc - NPT_OFFSET_MS;
}

type Ymd = [number, number, number];
const monthOf = (name: string) => MONTHS[name.toLowerCase().slice(0, 3)];

const DATE_PATTERNS: { re: RegExp; ymd: (m: RegExpMatchArray) => Ymd | null }[] = [
  { re: /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/g, ymd: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
  { re: /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/g, ymd: (m) => [Number(m[3]), Number(m[2]), Number(m[1])] },
  {
    re: /\b(\d{1,2})[\s-]([A-Za-z]{3,9})[\s-,]+(\d{4})\b/g,
    ymd: (m) => { const month = monthOf(m[2]!); return month ? [Number(m[3]), month, Number(m[1])] : null; },
  },
  {
    re: /\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b/g,
    ymd: (m) => { const month = monthOf(m[1]!); return month ? [Number(m[3]), month, Number(m[2])] : null; },
  },
];

/**
 * The payment's date. A receipt often prints a bare date in its header and
 * the full date and time further down, so a date with a clock always wins.
 */
function dateOf(fields: Map<Field, string>, text: string): { at: number; hasTime: boolean } | null {
  let dayOnly: number | null = null;
  for (const source of [fields.get('date') ?? '', text]) {
    for (const { re, ymd } of DATE_PATTERNS) {
      for (const m of source.matchAll(re)) {
        const date = ymd(m);
        if (!date) continue;
        const end = m.index + m[0].length;
        const clock = clockOf(source.slice(end, end + 24)) ?? clockOf(fields.get('time') ?? '');
        const at = toEpoch(...date, clock);
        if (at === null) continue;
        if (clock) return { at, hasTime: true };
        dayOnly ??= at;
      }
    }
  }
  return dayOnly === null ? null : { at: dayOnly, hasTime: false };
}

const NOT_TITLE =
  /^(?:e-?sewa|khalti|send\s+money|(?:transaction|payment)\s+(?:receipt|info|successful|details)|(?:money|payment|funds?) (?:received|sent)|receipt|npr|rs\.?|customer\s+support|contact\s+support|thank\s+you)\b/i;

function cleanLabel(raw: string): string | null {
  const label = raw
    .replace(/\s*\([^()\s]+@[^()\s]+\)\s*$/, '')
    .replace(/\(?(?:\+?977[\s-]?)?9\d(?:[ -]?\d){8}\b\)?/g, '') // never keep a phone number as the counterparty
    .replace(/\s+/g, ' ')
    .replace(/^[\s:\-–—·]+|[\s:\-–—·]+$/g, '')
    .trim()
    .slice(0, 60);
  return label.length >= 3 && /\p{L}/u.test(label) ? label : null;
}

const phoneOf = (value: string | undefined) =>
  value?.match(/(?:^|\D)(?:\+?977[ -]?)?(9[678](?:[ -]?\d){8})(?!\d)/)?.[1]?.replace(/\D/g, '') ?? null;

function partyOf(name: string | undefined, phone: string | undefined): ReceiptParty {
  return { name: name ? cleanLabel(name) : null, phone: phoneOf(phone) ?? phoneOf(name) };
}

/** The labelled title, or the first plain line that is not a field, heading, amount or date. */
function titleOf(fields: Map<Field, string>, lines: string[]): string | null {
  const labelled = fields.get('title');
  if (labelled) return cleanLabel(labelled);
  for (const line of lines) {
    if (NOT_TITLE.test(line) || LINE_FIELD.test(line) || /\d{4}|(?:npr|rs\.?)\s*\d|^[\d,.]+$/i.test(line)) continue;
    if (/^(?:complete|completed|success|successful|failed|pending)$/i.test(line)) continue;
    const title = cleanLabel(line);
    if (title) return title;
  }
  return null;
}

/** One receipt from shared text, or null when no amount can be read. */
export function parseReceiptText(raw: string): SharedReceipt | null {
  const text = normalizeDigits(raw).replace(/\r\n?/g, '\n');
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  // PDF text extraction can place a field's value immediately below its label.
  const rows: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const next = lines[i + 1];
    // "Bank deposit" is the value of Transaction Type, not a second Bank field.
    const depositType = /^(?:transaction|payment) type\s*[:#-]?$/i.test(line) && /^bank deposit$/i.test(next ?? '');
    if (next && isReceiptLabel(line) && !isReceiptLabel(next) && (depositType || !LINE_FIELD.test(next))) {
      rows.push(line + '  ' + next);
      i++;
    } else rows.push(line);
  }
  const fields = fieldsOf(rows);
  const amountMinor = amountOf(fields, lines);
  if (amountMinor === null) return null;
  const date = dateOf(fields, text);
  const references = [codeOf(fields.get('reference')), codeOf(fields.get('otherReference'))].filter((r): r is string => r !== null);
  const provider = providerOf(text);
  const type = fields.get('type') ?? '';
  // On a Khalti bank deposit, User is the wallet receiving the money. Bank is
  // the source. Neither is labelled From or To on the exported PDF.
  const deposit = provider === 'khalti' && /^bank deposit$/i.test(type);
  const payer = partyOf(fields.get('payer') ?? (deposit ? fields.get('bank') : undefined), fields.get('payerPhone'));
  const payee = partyOf(fields.get('payee') ?? (deposit ? fields.get('user') : undefined), fields.get('payeePhone'));
  // Use explicit directions, never keywords from a remark, name or product description.
  const incoming = deposit || /^(?:credit(?:ed)?|income|money in|(?:money |payment |funds? )?received)$/i.test(type) ||
    rows.some((l) => /^(?:(?:money|payment|funds?) received|received from\b.+)$/i.test(l));
  const outgoing = /^(?:debit(?:ed)?|expense|money out|(?:money |payment |funds? )?sent)$/i.test(type) ||
    rows.some((l) => /^(?:(?:money|payment|funds?) sent|sent to\b.+)$/i.test(l));
  const statedDirection = incoming && outgoing ? 'conflict' : incoming ? 'credit' : outgoing ? 'debit' : null;

  // A wallet transfer can be shared by either party. Missing fields and a product ID
  // alone don't prove a Khalti checkout. Keep known shop and scan layouts working.
  const checkout = provider === 'khalti' && /^wallet payment$/i.test(type) &&
    fields.has('product') && /@/.test(fields.get('payee') ?? '');
  const scan = /\bscan\b|\bmerchant\b|\bqr\b/i.test(type);
  const service = /^service payment$/i.test(type) && fields.has('title') && !fields.has('user');
  const merchantPayment = provider === 'khalti'
    ? service || (!!payee.name && !payee.phone && !/[x*•]{3,}/i.test(fields.get('payee') ?? '') && (checkout || scan))
    : scan || (!payer.name && !payer.phone && !payee.phone);
  return {
    provider,
    amountMinor,
    feeMinor: moneyOf(fields.get('fee')) ?? ZERO,
    occurredAt: date?.at ?? null,
    hasTime: date?.hasTime ?? false,
    reference: references[0] ?? null,
    references,
    status: statusOf(fields, text),
    payer,
    payee,
    merchantPayment,
    statedDirection,
    remarks: cleanLabel(fields.get('remarks') ?? ''),
    title: payer.name || payee.name ? null : titleOf(fields, rows) ?? cleanLabel(fields.get('purpose') ?? ''),
  };
}

export type ReceiptDirection = 'debit' | 'credit';

/**
 * Money in or out, or null when the receipt alone cannot say: both sides of
 * a wallet transfer get the same receipt, so the user's own number decides.
 */
export function receiptDirection(receipt: SharedReceipt, isOwn: { payer: boolean; payee: boolean }): ReceiptDirection | null {
  if (isOwn.payer && isOwn.payee) return null; // Between the user's own wallets.
  const own = isOwn.payer ? 'debit' : isOwn.payee ? 'credit' : null;
  const stated = receipt.statedDirection;
  if (stated === 'conflict' || (own && stated && own !== stated)) return null;
  return own ?? stated ?? (receipt.merchantPayment ? 'debit' : null);
}

/** Who the money went to or came from. */
export function receiptCounterparty(receipt: SharedReceipt, direction: ReceiptDirection): string | null {
  return (direction === 'credit' ? receipt.payer.name : receipt.payee.name) ?? receipt.title;
}

/** Category for a payment out: the payee's name first, then what the payer typed. */
export function receiptCategory(receipt: SharedReceipt, direction: ReceiptDirection): string | null {
  if (direction === 'credit') return null;
  return categorizeByKeywords(receiptCounterparty(receipt, direction)) ?? categorizeByKeywords(receipt.remarks);
}

/**
 * Auto-save gate for the share flow: only a receipt that needs no human
 * judgement is saved without opening the review screen. Anything else falls
 * back to the review screen instead of guessing.
 */
export function canAutoSaveReceipt(
  receipt: SharedReceipt,
  direction: ReceiptDirection | null,
  matchingAccountCount: number,
): boolean {
  return (
    receipt.provider !== null &&
    receipt.status === 'complete' &&
    receipt.amountMinor > 0 &&
    receipt.feeMinor === 0 &&
    receipt.reference !== null &&
    receipt.occurredAt !== null &&
    direction !== null &&
    receiptCounterparty(receipt, direction) !== null &&
    matchingAccountCount === 1
  );
}
