import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';
import { Tap } from './Tap';
import { Txt } from './Text';

/**
 * Filter pill. Selected pills fill with the accent; unselected sit on the
 * raised surface. The fill changes over 220ms (instant with reduced motion).
 */
export function Chip({
  label,
  selected,
  onPress,
  count,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  count?: number;
  testID?: string;
}) {
  const { palette } = useTheme();
  const m = useMotion();
  const on = useSharedValue(selected ? 1 : 0);
  useEffect(() => {
    on.set(withTiming(selected ? 1 : 0, m.state));
  }, [selected, on, m.state]);
  const fill = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(on.get(), [0, 1], [palette.raised, palette.accent]),
    borderColor: interpolateColor(on.get(), [0, 1], [palette.rule, palette.accent]),
  }));
  return (
    <Tap
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={count === undefined ? label : `${label}, ${count}`}
      haptics="selection"
      onPress={onPress}
      pressScale={0.95}
      style={styles.tap}
    >
      <Animated.View style={[styles.chip, fill]}>
        <Txt variant="label" color={selected ? palette.onAccent : palette.inkSoft}>
          {label}
          {count !== undefined ? `  ${count}` : ''}
        </Txt>
      </Animated.View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  tap: { justifyContent: 'center', marginVertical: 0 },
  chip: {
    minHeight: 40,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: space.lg,
    justifyContent: 'center',
  },
});
