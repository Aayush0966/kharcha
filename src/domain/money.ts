/**
 * Money is stored and computed only as integer minor units (paisa for NPR).
 * Floating point never touches an amount: parsing works on the decimal string,
 * and every arithmetic step checks that the result is a safe integer.
 */

declare const minorBrand: unique symbol;
/** An integer count of minor units (1 NPR = 100 paisa). */
export type Minor = number & { readonly [minorBrand]: true };

export type CurrencyCode = 'NPR';
export const MINOR_PER_MAJOR = 100;

export class MoneyError extends Error {
  override name = 'MoneyError';
}

export function minor(value: number): Minor {
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`Not a safe integer amount of minor units: ${value}`);
  }
  return value as Minor;
}

export const ZERO = minor(0);

export function subMinor(a: Minor, b: Minor): Minor {
  return minor(a - b);
}

export function sumMinor(values: Iterable<Minor>): Minor {
  let total = 0;
  for (const v of values) {
    total += v;
    if (!Number.isSafeInteger(total)) throw new MoneyError('Sum overflowed safe integer range');
  }
  return minor(total);
}

/** Rounded to whole rupees, so a suggestion never reads "Rs 1,155.38". */
export function wholeRupees(amount: number, round: 'up' | 'down'): Minor {
  return minor((round === 'up' ? Math.ceil(amount / MINOR_PER_MAJOR) : Math.floor(amount / MINOR_PER_MAJOR)) * MINOR_PER_MAJOR);
}

export function minMinor(a: Minor, b: Minor): Minor {
  return a < b ? a : b;
}

export function maxMinor(a: Minor, b: Minor): Minor {
  return a > b ? a : b;
}

const DEVANAGARI_ZERO = 0x0966;

/** Converts Devanagari digits (०-९) to ASCII digits; other characters are kept. */
export function normalizeDigits(input: string): string {
  let out = '';
  for (const ch of input) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= DEVANAGARI_ZERO && code <= DEVANAGARI_ZERO + 9) {
      out += String.fromCharCode(0x30 + (code - DEVANAGARI_ZERO));
    } else {
      out += ch;
    }
  }
  return out;
}

const AMOUNT_PATTERN = /^(\d+)(?:\.(\d{1,2}))?$/;

/**
 * Parses a user- or parser-supplied amount into minor units.
 * Accepts ASCII or Devanagari digits, Western (1,000,000) and South Asian
 * (10,00,000) grouping, an optional currency prefix, and up to two decimals.
 * Returns null for anything else, including negative or zero amounts.
 */
export function parseAmountToMinor(input: string): Minor | null {
  let s = normalizeDigits(input).trim();
  s = s.replace(/^(?:NPR|NRs\.?|Rs\.?|रु\.?|रू\.?)\s*/i, '');
  if (!/^[\d,]+(?:\.\d+)?$/.test(s)) return null;
  if (s.startsWith(',') || s.includes(',,') || /,(\.|$)/.test(s)) return null;
  s = s.replace(/,/g, '');
  const m = AMOUNT_PATTERN.exec(s);
  if (!m) return null;
  const whole = m[1] ?? '0';
  const frac = (m[2] ?? '').padEnd(2, '0');
  if (whole.length > 13) return null; // > 9.9 trillion NPR is not a personal expense
  const value = Number(whole) * MINOR_PER_MAJOR + Number(frac);
  if (!Number.isSafeInteger(value) || value <= 0) return null;
  return minor(value);
}

/** Groups an integer string in the Nepali/South Asian style: 12,34,567. */
function groupSouthAsian(whole: string): string {
  if (whole.length <= 3) return whole;
  const last3 = whole.slice(-3);
  let rest = whole.slice(0, -3);
  const parts: string[] = [];
  while (rest.length > 2) {
    parts.unshift(rest.slice(-2));
    rest = rest.slice(0, -2);
  }
  if (rest.length > 0) parts.unshift(rest);
  return `${parts.join(',')},${last3}`;
}

export interface FormatOptions {
  /** Show the currency prefix (default true). */
  currency?: boolean;
  /** Always show paisa (default: only when non-zero). */
  forceDecimals?: boolean;
}

/** Formats minor units as e.g. "Rs 1,25,000.50". Pure integer arithmetic. */
export function formatMinor(amount: Minor, options: FormatOptions = {}): string {
  const negative = amount < 0;
  const abs = Math.abs(amount);
  const whole = Math.floor(abs / MINOR_PER_MAJOR);
  const frac = abs % MINOR_PER_MAJOR;
  let text = groupSouthAsian(String(whole));
  if (frac !== 0 || options.forceDecimals) text += `.${String(frac).padStart(2, '0')}`;
  const prefix = options.currency === false ? '' : 'Rs ';
  return `${negative ? '-' : ''}${prefix}${text}`;
}
