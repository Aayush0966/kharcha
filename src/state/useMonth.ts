import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { monthPeriodNpt, shiftMonthNpt, type Period } from '../domain/time';

/** A selected Nepal-time month, starting at `initialAt` (defaults to now), never past the current month. */
export function useMonth(initialAt?: number) {
  const [now, setNow] = useState(() => Date.now());
  const [anchor, setAnchor] = useState(() => initialAt && Number.isFinite(initialAt) ? Math.min(initialAt, now) : now);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      const next = Date.now();
      if (next >= monthPeriodNpt(now).to) {
        setAnchor((at) => monthPeriodNpt(at).from === monthPeriodNpt(now).from ? next : at);
        setNow(next);
      }
    });
    return () => sub.remove();
  }, [now]);
  const period: Period = useMemo(() => monthPeriodNpt(anchor), [anchor]);
  const current = useMemo(() => monthPeriodNpt(now), [now]);
  const prev = useCallback(() => setAnchor((a) => shiftMonthNpt(a, -1).from), []);
  const next = useCallback(() => setAnchor((a) => Math.min(shiftMonthNpt(a, 1).from, now)), [now]);
  return { period, prev, next, canNext: period.from < current.from, now };
}
