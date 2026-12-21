/**
 * Shared-receipt parsing: turns the text of an eSewa/Khalti transaction
 * receipt (shared as a PDF or plain text) into one expense the user checks
 * before anything is saved. Pure and deterministic; no layout is assumed
 * beyond labelled fields, so a receipt that cannot be read confidently
 * returns null and the review screen says so instead of guessing.
 */
import { CATEGORY } from '../domain/categories';
import { normalizeDigits, parseAmountToMinor, type Minor } from '../domain/money';
import { NPT_OFFSET_MS } from '../domain/time';

export type ReceiptProvider = 'esewa' | 'khalti';

export type ReceiptStatus = 'complete' | 'failed' | 'pending' | 'unknown';

export interface SharedReceipt {
  provider: ReceiptProvider | null;
  amountMinor: Minor;
  /** Nepal time. Null when the receipt carries no readable date. */
  occurredAt: number | null;
  hasTime: boolean;
  /** Reference/transaction code, upper-cased; the dedupe key. Null if absent. */
  reference: string | null;
  status: ReceiptStatus;
  /** What was paid for / who was paid, with any phone number removed. */
  title: string | null;
  /** Category guessed from the title, or null to let the user pick. */
  categoryId: string | null;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function providerOf(text: string): ReceiptProvider | null {
  if (/\be-?sewa\b/i.test(text)) return 'esewa';
  if (/\bkhalti\b/i.test(text)) return 'khalti';
  return null;
}

/** Amount on a labelled line first; otherwise the first Rs/NPR amount that is not a balance. */
function amountOf(lines: string[]): Minor | null {
  const labelled = /^(?:total\s+|paid\s+|transaction\s+|payment\s+)?amount(?:\s+paid)?\s*[:\-]?\s*(?:npr|rs\.?)?\s*(-?[\d,]+(?:\.\d{1,2})?)/i;
  for (const line of lines) {
    const m = labelled.exec(line);
    if (m) {
      const value = parseAmountToMinor(m[1]!.replace(/^-/, ''));
      if (value !== null) return value;
    }
  }
  for (const line of lines) {
    if (/\bbalance\b/i.test(line)) continue;
    const m = /(?:^|[\s:\-])(?:npr|rs\.?)\s*(-?[\d,]+(?:\.\d{1,2})?)/i.exec(line);
    if (m) {
      const value = parseAmountToMinor(m[1]!.replace(/^-/, ''));
      if (value !== null) return value;
    }
  }
  return null;
}

const REFERENCE_LABEL =
  /(?:reference\s*(?:code|id|no\.?|number)?|transaction\s*(?:id|code|no\.?|number)|txn\s*(?:id|code|no\.?)?|ref(?:erence)?\s*(?:code|id|no\.?)?)\s*[:#\-]?\s*([A-Za-z0-9][A-Za-z0-9\-_/]{3,63})/i;

function referenceOf(text: string): string | null {
  const m = REFERENCE_LABEL.exec(text);
  if (!m) return null;
  const ref = m[1]!.replace(/[-_/]+$/, '').toUpperCase();
  // A bare word after "ref" (e.g. "Ref: payment") is not a code.
  if (!/\d/.test(ref) && ref.length < 6) return null;
  return ref;
}

function statusOf(text: string): ReceiptStatus {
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

/** First readable date in the text, with the clock that follows it (or a labelled Time line). */
function dateOf(text: string, lines: string[]): { at: number; hasTime: boolean } | null {
  const patterns: { re: RegExp; ymd: (m: RegExpExecArray) => [number, number, number] | null }[] = [
    { re: /\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})\b/, ymd: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
    { re: /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\b/, ymd: (m) => [Number(m[3]), Number(m[2]), Number(m[1])] },
    {
      re: /\b(\d{1,2})[\s-]([A-Za-z]{3,9})[\s-,]+(\d{4})\b/,
      ymd: (m) => (MONTHS[m[2]!.toLowerCase().slice(0, 3)] ? [Number(m[3]), MONTHS[m[2]!.toLowerCase().slice(0, 3)]!, Number(m[1])] : null),
    },
    {
      re: /\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b/,
      ymd: (m) => (MONTHS[m[1]!.toLowerCase().slice(0, 3)] ? [Number(m[3]), MONTHS[m[1]!.toLowerCase().slice(0, 3)]!, Number(m[2])] : null),
    },
  ];
  for (const p of patterns) {
    const m = p.re.exec(text);
    if (!m) continue;
    const ymd = p.ymd(m);
    if (!ymd) continue;
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 24);
    const clock = clockOf(after) ?? clockOf(lines.find((l) => /^time\s*[:\-]/i.test(l)) ?? '');
    const at = toEpoch(ymd[0], ymd[1], ymd[2], clock);
    if (at !== null) return { at, hasTime: clock !== null };
  }
  return null;
}

const TITLE_LABEL = /^(?:title|purpose|remarks?|description|paid\s+to|payment\s+for|service|merchant|receiver|recipient)\s*[:\-]\s*(.+)$/i;
const NOT_TITLE =
  /^(?:e-?sewa|khalti|transaction\s+receipt|payment\s+receipt|receipt|amount|total|date|time|status|reference|transaction|txn|ref|balance|from|to|npr|rs\.?)\b/i;

function cleanTitle(raw: string): string | null {
  const title = raw
    .replace(/\b9\d{9}\b/g, '') // never keep a phone number as the counterparty
    .replace(/\s+/g, ' ')
    .replace(/^[\s:\-–—·]+|[\s:\-–—·]+$/g, '')
    .trim()
    .slice(0, 60);
  return title.length >= 3 && /[A-Za-z]/.test(title) ? title : null;
}

function titleOf(lines: string[]): string | null {
  for (const line of lines) {
    const m = TITLE_LABEL.exec(line);
    if (m) {
      const title = cleanTitle(m[1]!);
      if (title) return title;
    }
  }
  // Unlabelled layout: the first plain line that is not a field, amount or date.
  for (const line of lines) {
    if (NOT_TITLE.test(line)) continue;
    if (/\d{4}[-/.]\d{1,2}[-/.]\d{1,2}/.test(line)) continue;
    if (/(?:npr|rs\.?)\s*[\d,]/i.test(line) || /^[\d,]+(?:\.\d{1,2})?$/.test(line)) continue;
    if (/^(?:complete|completed|success|successful|failed|pending)$/i.test(line)) continue;
    const title = cleanTitle(line);
    if (title) return title;
  }
  return null;
}

function categoryOf(title: string | null): string | null {
  if (!title) return null;
  if (/\b(?:topup|top-up|recharge|ncell|ntc|nepal\s+telecom|internet|broadband|fiber|fibre|data\s+pack)\b/i.test(title)) {
    return CATEGORY.mobileInternet;
  }
  if (/\b(?:electricity|nea|water|khanepani|utility|utilities)\b/i.test(title)) return CATEGORY.rent;
  if (/\b(?:movie|cinema|game|gaming|netflix|spotify|youtube)\b/i.test(title)) return CATEGORY.entertainment;
  return null;
}

/** One receipt from shared text, or null when no amount can be read. */
export function parseReceiptText(raw: string): SharedReceipt | null {
  const text = normalizeDigits(raw).replace(/\r\n?/g, '\n');
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const amountMinor = amountOf(lines);
  if (amountMinor === null) return null;
  const date = dateOf(text, lines);
  const title = titleOf(lines);
  return {
    provider: providerOf(text),
    amountMinor,
    occurredAt: date?.at ?? null,
    hasTime: date?.hasTime ?? false,
    reference: referenceOf(text),
    status: statusOf(text),
    title,
    categoryId: categoryOf(title),
  };
}

/**
 * Auto-save gate for the share flow: only a receipt that needs no human
 * judgement is saved without opening the review screen. The payment must
 * be complete, carry a reference code (the dedupe key), a readable date,
 * a title and a confidently guessed category, and exactly one active
 * account must match the wallet provider. Anything else falls back to
 * the review screen instead of guessing.
 */
export function canAutoSaveReceipt(
  receipt: SharedReceipt,
  matchingAccountCount: number,
): boolean {
  return (
    receipt.provider !== null &&
    receipt.status === 'complete' &&
    receipt.amountMinor > 0 &&
    receipt.reference !== null &&
    receipt.occurredAt !== null &&
    receipt.title !== null &&
    receipt.categoryId !== null &&
    matchingAccountCount === 1
  );
}
