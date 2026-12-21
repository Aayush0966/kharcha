/**
 * Nepal Standard Time is UTC+05:45 all year (no daylight saving), so period
 * boundaries can be computed with a fixed offset and no timezone database.
 * Phase 1 reports by Gregorian month; Bikram Sambat periods are a later phase.
 */
export const NPT_OFFSET_MS = (5 * 60 + 45) * 60 * 1000;

export interface Period {
  /** Inclusive start, epoch ms. */
  from: number;
  /** Exclusive end, epoch ms. */
  to: number;
}

// Keep the local time of day and clamp dates such as May 31 to February's last day.
export function threeMonthsAgoNpt(at: number): number {
  const target = shiftMonthNpt(at, -3);
  const elapsed = at - monthPeriodNpt(at).from;
  return Math.min(target.from + elapsed, target.to - DAY + elapsed % DAY);
}

/** The Gregorian calendar month (in Nepal time) that contains `at`. */
export function monthPeriodNpt(at: number): Period {
  const local = new Date(at + NPT_OFFSET_MS);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth();
  return {
    from: Date.UTC(y, m, 1) - NPT_OFFSET_MS,
    to: Date.UTC(y, m + 1, 1) - NPT_OFFSET_MS,
  };
}

/** Parses "YYYY-MM-DD" as midday Nepal time (midday avoids edge-of-day surprises). */
export function parseLocalDate(input: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const utc = Date.UTC(y, mo, d, 12, 0, 0);
  const check = new Date(utc);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo || check.getUTCDate() !== d) {
    return null;
  }
  return utc - NPT_OFFSET_MS;
}

export function formatLocalDate(at: number): string {
  const local = new Date(at + NPT_OFFSET_MS);
  const y = local.getUTCFullYear();
  const m = String(local.getUTCMonth() + 1).padStart(2, '0');
  const d = String(local.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** Start of the current calendar day in Nepal time. */
export function startOfDayNpt(at: number): number {
  return Math.floor((at + NPT_OFFSET_MS) / DAY) * DAY - NPT_OFFSET_MS;
}

/** The Nepal-time month `delta` months away from the month containing `at`. */
export function shiftMonthNpt(at: number, delta: number): Period {
  const local = new Date(at + NPT_OFFSET_MS);
  const y = local.getUTCFullYear();
  const m = local.getUTCMonth() + delta;
  return {
    from: Date.UTC(y, m, 1) - NPT_OFFSET_MS,
    to: Date.UTC(y, m + 1, 1) - NPT_OFFSET_MS,
  };
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "November 2026" for the Nepal-time month starting at `period.from`. */
export function monthLabel(period: Period): string {
  const local = new Date(period.from + NPT_OFFSET_MS);
  return `${MONTHS[local.getUTCMonth()]} ${local.getUTCFullYear()}`;
}

/** "30 April", or "30 April 2027" outside the current year. */
export function longDate(at: number, now: number = Date.now()): string {
  const d = new Date(at + NPT_OFFSET_MS);
  const base = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return d.getUTCFullYear() === new Date(now + NPT_OFFSET_MS).getUTCFullYear() ? base : `${base} ${d.getUTCFullYear()}`;
}

/** Whole calendar months from `now`'s month to `at`'s month, in Nepal time. Negative in the past. */
export function monthsUntilNpt(at: number, now: number): number {
  const index = (t: number) => { const d = new Date(t + NPT_OFFSET_MS); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };
  return index(at) - index(now);
}

/** "15 Nov" (or "15 Nov 2025" outside the current year). */
export function shortDate(at: number, now: number = Date.now()): string {
  const d = new Date(at + NPT_OFFSET_MS);
  const n = new Date(now + NPT_OFFSET_MS);
  const base = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]!.slice(0, 3)}`;
  return d.getUTCFullYear() === n.getUTCFullYear() ? base : `${base} ${d.getUTCFullYear()}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Today", "Yesterday", or "Mon 15 Dec" (with the year outside the current one), in Nepal time. */
export function dayLabel(at: number, now: number = Date.now()): string {
  const day = startOfDayNpt(at);
  const today = startOfDayNpt(now);
  if (day === today) return 'Today';
  if (day === today - DAY) return 'Yesterday';
  return `${WEEKDAYS[new Date(day + NPT_OFFSET_MS).getUTCDay()]} ${shortDate(at, now)}`;
}

/** "14:05" in Nepal time. */
export function clockTime(at: number): string {
  const d = new Date(at + NPT_OFFSET_MS);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}
