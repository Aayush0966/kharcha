import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, useWindowDimensions, View, type TextStyle } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';

import { formatMinor, type Minor } from '../domain/money';
import { MASKED_AMOUNT, useAmountVisibility } from '../state/amountVisibility';
import { inkTransition } from '../theme/transition';
import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { type TypeVariant } from '../theme/typography';
import { textStyle, Txt } from './Text';

const AnimatedInput = Animated.createAnimatedComponent(TextInput);

/**
 * Worklet twin of formatMinor (whole rupees while counting, exact value at
 * rest). Parity with formatMinor is tested in src/ui/__tests__.
 */
export function formatRupeesWorklet(minorValue: number): string {
  'worklet';
  const negative = minorValue < 0;
  const abs = Math.abs(Math.round(minorValue));
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  const digits = String(whole);
  let grouped = digits;
  if (digits.length > 3) {
    const head = digits.slice(0, digits.length - 3);
    const tail = digits.slice(digits.length - 3);
    let h = '';
    for (let i = head.length; i > 0; i -= 2) h = head.slice(Math.max(0, i - 2), i) + (h ? ',' + h : '');
    grouped = h + ',' + tail;
  }
  const fracText = frac !== 0 ? '.' + (frac < 10 ? '0' + frac : String(frac)) : '';
  return (negative ? '-' : '') + 'Rs ' + grouped + fracText;
}

/**
 * A money figure that counts from its previous value to the new one when the
 * month or the data changes (one focal motion, 680ms, eased out). With reduced
 * motion it changes in place. The accessible label is always the exact value.
 */
export function AnimatedAmount({
  value,
  variant = 'display',
  color,
  testID,
}: {
  value: Minor;
  variant?: TypeVariant;
  color?: string;
  testID?: string;
}) {
  const { palette, look } = useTheme();
  const m = useMotion();
  const { masked } = useAmountVisibility();
  const [width, setWidth] = useState(0);
  const { fontScale } = useWindowDimensions();
  const shown = useSharedValue<number>(value);
  useEffect(() => {
    shown.value = withTiming(value, m.focal, (done) => {
      if (done) shown.value = value;
    });
  }, [value, m.focal, shown]);
  const animatedProps = useAnimatedProps(() => {
    // While counting, whole rupees only; at rest, the exact figure.
    const v = shown.value === value ? value : Math.round(shown.value / 100) * 100;
    return { text: formatRupeesWorklet(v), defaultValue: formatRupeesWorklet(v) } as never;
  });
  const base: TextStyle = textStyle(variant, palette, 'ink', undefined, look.face);
  const exact = formatMinor(value);
  // TextInput cannot auto-fit. Reserve space for every digit and let native
  // Text size longer totals, including the fractional part, without clipping.
  const size = Math.min(base.fontSize ?? 44, Math.floor(width / (exact.length * 0.65 * fontScale)));
  if (masked) {
    return (
      <Txt variant={variant} color={color} numberOfLines={1} accessibilityLabel="Amount hidden" testID={testID}>
        {MASKED_AMOUNT}
      </Txt>
    );
  }
  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {size >= 24 && !m.reduced ? (
        <AnimatedInput
          testID={testID}
          editable={false}
          underlineColorAndroid="transparent"
          accessibilityLabel={exact}
          defaultValue={exact}
          animatedProps={animatedProps}
          style={[inkTransition, base, styles.input, { fontSize: size, color: color ?? base.color }]}
        />
      ) : (
        <Txt variant={variant} color={color} numberOfLines={1} adjustsFontSizeToFit testID={testID}>
          {exact}
        </Txt>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ input: { padding: 0, margin: 0 } });
