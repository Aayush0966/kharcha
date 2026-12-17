import { surfaceTransition } from '../theme/transition';
import Animated from 'react-native-reanimated';
import { StyleSheet } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';
import { Tap } from './Tap';
import { Txt } from './Text';

/** Swap both colors together so the label never fades into its background. */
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
  const { palette, reducedMotion } = useTheme();
  const fill = {
    backgroundColor: selected ? palette.accent : palette.raised,
    borderColor: selected ? palette.accent : palette.rule,
  };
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
      <Animated.View style={[styles.chip, !reducedMotion && surfaceTransition, fill]}>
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
