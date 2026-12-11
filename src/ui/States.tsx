import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Button } from './Button';
import { Illustration, type IllustrationName } from './Illustration';
import { Txt } from './Text';

/** Loading placeholder shaped like ledger rows. Pulses gently unless motion is reduced. */
export function LoadingRows({ rows = 4 }: { rows?: number }) {
  const { palette } = useTheme();
  const m = useMotion();
  const o = useSharedValue(1);
  useEffect(() => {
    if (!m.reduced) o.value = withRepeat(withTiming(0.45, { duration: 900 }), -1, true);
  }, [m.reduced, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View style={[styles.loading, style]} accessible accessibilityLabel="Loading" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.skRow}>
          <View style={[styles.skMark, { backgroundColor: palette.sunk }]} />
          <View style={{ flex: 1, gap: 6 }}>
            <View style={[styles.skLine, { width: `${70 - i * 9}%`, backgroundColor: palette.sunk }]} />
            <View style={[styles.skLine, { width: '35%', height: 8, backgroundColor: palette.sunk }]} />
          </View>
          <View style={[styles.skLine, { width: 64, backgroundColor: palette.sunk }]} />
        </View>
      ))}
    </Animated.View>
  );
}

export function EmptyState({
  title,
  body,
  action,
  art = 'noTransactions',
  testID,
}: {
  title: string;
  body: string;
  art?: IllustrationName;
  action?: { label: string; onPress: () => void };
  testID?: string;
}) {
  return (
    <View style={styles.empty} testID={testID}>
      <Illustration name={art} width={220} />
      <Txt variant="title" align="center">
        {title}
      </Txt>
      <Txt variant="body" tone="inkSoft" align="center">
        {body}
      </Txt>
      {action ? <Button label={action.label} onPress={action.onPress} /> : null}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { palette } = useTheme();
  return (
    <View style={[styles.error, { borderColor: palette.danger }]} accessibilityRole="alert">
      <Txt variant="bodyStrong" tone="danger">
        Something went wrong
      </Txt>
      <Txt variant="body" tone="inkSoft">
        {message}
      </Txt>
      {onRetry ? <Button kind="secondary" label="Try again" onPress={onRetry} /> : null}
    </View>
  );
}

/** Inline status for a transaction or item awaiting the user. */
export function ReviewTag({ label = 'Needs review' }: { label?: string }) {
  const { palette } = useTheme();
  return (
    <View style={[styles.tag, { backgroundColor: palette.reviewTint }]}>
      <View style={[styles.dot, { backgroundColor: palette.review }]} />
      <Txt variant="meta" tone="review">
        {label}
      </Txt>
    </View>
  );
}

/** Label for synthetic preview data. Always visible next to sample content. */
export function SampleTag({ label = 'SAMPLE DATA · NOT YOURS' }: { label?: string }) {
  const { palette } = useTheme();
  return (
    <View style={[styles.tag, { borderColor: palette.ruleStrong, borderWidth: 1 }]} testID="sample-tag">
      <Txt variant="meta" tone="inkSoft">
        {label}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { gap: space.lg, paddingVertical: space.md },
  skRow: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  skMark: { width: 18, height: 18, borderRadius: 2 },
  skLine: { height: 12, borderRadius: 2 },
  empty: { alignItems: 'center', gap: space.md, paddingVertical: space.xxl, paddingHorizontal: space.lg },
  error: { borderLeftWidth: 0, borderTopWidth: 2, paddingTop: space.md, gap: space.sm, marginVertical: space.lg },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 3 },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
