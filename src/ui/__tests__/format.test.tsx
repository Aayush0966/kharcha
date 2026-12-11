import { formatMinor, minor } from '../../domain/money';
import { formatRupeesWorklet } from '../AnimatedAmount';

test('the animated counter formats exactly like formatMinor', () => {
  const samples = [0, 1, 99, 100, 80_000, 500_000, 12_345_678, 1_00_00_000_00, 50, 10_000_05, -80_000];
  for (const v of samples) expect(formatRupeesWorklet(v)).toBe(formatMinor(minor(v)));
  // Property check over a deterministic spread of values.
  let x = 7;
  for (let i = 0; i < 2000; i++) {
    x = (x * 48271) % 2147483647;
    const v = x % 1_000_000_000;
    expect(formatRupeesWorklet(v)).toBe(formatMinor(minor(v)));
  }
});
