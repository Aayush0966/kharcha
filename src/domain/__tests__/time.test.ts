import { dayLabel, startOfDayNpt } from '../time';

test('today changes at Nepal midnight rather than UTC midnight or 24 hours ago', () => {
  const midnight = Date.parse('2026-12-14T18:15:00.000Z');
  expect(startOfDayNpt(midnight - 1)).toBe(Date.parse('2026-12-13T18:15:00.000Z'));
  expect(startOfDayNpt(midnight)).toBe(midnight);
  expect(startOfDayNpt(Date.parse('2026-12-15T10:00:00.000Z'))).toBe(midnight);
});

test('day labels say Today and Yesterday by Nepal days, then weekday and date', () => {
  const now = Date.parse('2026-12-20T17:00:00.000Z'); // 22:45 on Sunday 20 Dec in Nepal
  expect(dayLabel(now, now)).toBe('Today');
  expect(dayLabel(Date.parse('2026-12-19T18:15:00.000Z'), now)).toBe('Today'); // 00:00 Nepal
  expect(dayLabel(Date.parse('2026-12-19T18:14:59.999Z'), now)).toBe('Yesterday');
  expect(dayLabel(Date.parse('2026-12-18T12:00:00.000Z'), now)).toBe('Fri 18 Dec');
  expect(dayLabel(Date.parse('2025-12-31T12:00:00.000Z'), now)).toBe('Wed 31 Dec 2025');
});
