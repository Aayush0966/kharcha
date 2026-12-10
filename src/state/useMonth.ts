import { useCallback, useMemo, useState } from 'react';

import { monthPeriodNpt, shiftMonthNpt, type Period } from '../domain/time';

/** A selected Nepal-time month, starting at `initialAt` (defaults to now), never past the current month. */
export function useMonth(initialAt?: number) {
  const [now] = useState(() => Date.now());
  const [anchor, setAnchor] = useState(() => initialAt ?? now);
  const period: Period = useMemo(() => monthPeriodNpt(anchor), [anchor]);
  const current = useMemo(() => monthPeriodNpt(now), [now]);
  const prev = useCallback(() => setAnchor((a) => shiftMonthNpt(a, -1).from), []);
  const next = useCallback(() => setAnchor((a) => Math.min(shiftMonthNpt(a, 1).from, now)), [now]);
  return { period, prev, next, canNext: period.from < current.from, now };
}
