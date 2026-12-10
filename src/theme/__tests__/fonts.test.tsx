import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { Txt } from '../../ui/Text';
import { allReferencedFonts, containsDevanagari, FONT_ASSETS, fontFor } from '../fonts';
import { ThemeProvider } from '../ThemeProvider';
import { palettes } from '../tokens';
import { type } from '../typography';

test('every family the type scale uses is bundled', () => {
  for (const name of allReferencedFonts()) expect(FONT_ASSETS[name]).toBeDefined();
});

test('roles map to the three families', () => {
  expect(fontFor('display', 'semibold')).toBe('Fraunces-SemiBold');
  expect(fontFor('ui', 'regular')).toBe('Jakarta-Regular');
  expect(fontFor('mono', 'medium')).toBe('PlexMono-Medium');
  expect(type.amount.role).toBe('ui');
  expect(type.display.role).toBe('display');
  expect(type.body.role).toBe('ui');
});

test('Devanagari text always uses Noto Sans Devanagari', () => {
  expect(containsDevanagari('खाना')).toBe(true);
  expect(containsDevanagari('Rs 800')).toBe(false);
  expect(fontFor('display', 'semibold', 'किराना पसल')).toBe('NotoDeva-SemiBold');
  expect(fontFor('ui', 'regular', 'Momo पसल')).toBe('NotoDeva-Regular');
  expect(fontFor('mono', 'medium', '१००')).toBe('NotoDeva-Regular');
});

describe.each([
  ['light', 'day'],
  ['dark', 'night'],
] as const)('Txt in %s appearance', (pref, scheme) => {
  test('renders Latin and Nepali text with the right family and theme ink', async () => {
    await render(
      <ThemeProvider initialPreference={pref}>
        <Txt variant="title" testID="latin">
          Groceries
        </Txt>
        <Txt variant="title" testID="nepali">
          किराना
        </Txt>
        <Txt variant="amount" tone="income" testID="amount">
          +Rs 5,000
        </Txt>
      </ThemeProvider>,
    );
    const latin = StyleSheet.flatten(screen.getByTestId('latin').props.style);
    const nepali = StyleSheet.flatten(screen.getByTestId('nepali').props.style);
    const amount = StyleSheet.flatten(screen.getByTestId('amount').props.style);
    // The Kharcha family sets display roles in the sans, one weight heavier.
    expect(latin.fontFamily).toBe('Jakarta-Bold');
    expect(nepali.fontFamily).toBe('NotoDeva-SemiBold');
    expect(amount.fontFamily).toBe('Jakarta-SemiBold');
    expect(amount.fontVariant).toContain('tabular-nums');
    expect(latin.color).toBe(palettes[scheme].ink);
    expect(amount.color).toBe(palettes[scheme].income);
    // Display sizes follow the system font scale but are capped.
    expect(screen.getByTestId('latin').props.maxFontSizeMultiplier).toBe(2);
  });
});
