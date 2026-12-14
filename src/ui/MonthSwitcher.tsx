import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInLeft, FadeInRight } from 'react-native-reanimated';

import { monthLabel, type Period } from '../domain/time';
import { easeOut } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { motion } from '../theme/tokens';
import { Icon } from './Icon';
import { Tap } from './Tap';
import { Txt } from './Text';

export function MonthSwitcher({
  period,
  onPrev,
  onNext,
  canNext,
}: {
  period: Period;
  onPrev: () => void;
  onNext: () => void;
  canNext: boolean;
}) {
  const { palette, reducedMotion } = useTheme();
  const label = monthLabel(period);
  // The label slides in from the side the user is moving toward (forward: from the right).
  const [last, setLast] = useState({ from: period.from, dir: 0 });
  if (last.from !== period.from) setLast({ from: period.from, dir: period.from > last.from ? 1 : -1 });
  const entering =
    reducedMotion || last.dir === 0
      ? FadeIn.duration(120)
      : (last.dir > 0 ? FadeInRight : FadeInLeft).duration(motion.state).easing(easeOut).withInitialValues({ transform: [{ translateX: 14 * last.dir }] });
  return (
    <View style={styles.row}>
      <Tap accessibilityRole="button" accessibilityLabel="Previous month" haptics="selection" onPress={onPrev} style={styles.btn} testID="month-prev">
        <Icon name="prev" color={palette.ink} />
      </Tap>
      <Animated.View key={period.from} entering={entering} style={styles.label}>
        <Txt variant="label" numberOfLines={1} adjustsFontSizeToFit accessibilityLiveRegion="polite" testID="month-label" align="center">
          {label}
        </Txt>
      </Animated.View>
      <Tap
        accessibilityRole="button"
        accessibilityLabel="Next month"
        haptics="selection"
        onPress={onNext}
        disabled={!canNext}
        style={styles.btn}
        testID="month-next"
      >
        <Icon name="next" color={palette.ink} />
      </Tap>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  btn: { width: 48, alignItems: 'center', justifyContent: 'center' },
  label: { width: 148, flexShrink: 1 },
});
