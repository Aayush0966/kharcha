import { startOfDayNpt } from '../time';

test('today changes at Nepal midnight rather than UTC midnight or 24 hours ago', () => {
  const midnight = Date.parse('2026-12-14T18:15:00.000Z');
  expect(startOfDayNpt(midnight - 1)).toBe(Date.parse('2026-12-13T18:15:00.000Z'));
  expect(startOfDayNpt(midnight)).toBe(midnight);
  expect(startOfDayNpt(Date.parse('2026-12-15T10:00:00.000Z'))).toBe(midnight);
});
