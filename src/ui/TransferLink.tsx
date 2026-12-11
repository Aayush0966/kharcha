import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { interpolateColor, useAnimatedProps, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Txt } from './Text';

const APath = Animated.createAnimatedComponent(Path);

/**
 * Two legs of a transfer joined by a rail. Unconfirmed: a dashed rail in the
 * review colour. On confirmation the rail draws solid in the transfer colour
 * and a check is inked at the join (transfer confirmation motion).
 */
export function TransferLink({
  fromLabel,
  toLabel,
  amount,
  fee,
  confirmed,
}: {
  fromLabel: string;
  toLabel: string;
  amount: string;
  fee: string | null;
  confirmed: boolean;
}) {
  const { palette } = useTheme();
  const m = useMotion();
  const c = useSharedValue(confirmed ? 1 : 0);
  useEffect(() => {
    c.value = withTiming(confirmed ? 1 : 0, m.layout);
  }, [confirmed, c, m.layout]);
  const rail = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(c.value, [0, 1], [palette.review, palette.transfer]),
    opacity: 0.35 + 0.65 * c.value,
  }));
  const check = useAnimatedProps(() => ({ strokeDashoffset: 24 * (1 - c.value) }));
  const tick = useSharedValue(confirmed ? 1 : 0);
  useEffect(() => {
    tick.value = confirmed ? withDelay(m.reduced ? 0 : 120, withTiming(1, m.state)) : 0;
  }, [confirmed, tick, m.reduced, m.state]);
  const tickStyle = useAnimatedStyle(() => ({ opacity: tick.value }));

  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityLabel={`Transfer of ${amount} from ${fromLabel} to ${toLabel}${fee ? `, fee ${fee}` : ''}. ${confirmed ? 'Confirmed.' : 'Not confirmed yet.'}`}
      testID="transfer-link"
    >
      <View style={styles.leg}>
        <View style={[styles.node, { borderColor: palette.transfer }]} />
        <View style={styles.flex}>
          <Txt variant="caption" tone="inkMuted">
            From
          </Txt>
          <Txt variant="bodyStrong">{fromLabel}</Txt>
        </View>
      </View>
      <View style={styles.middle}>
        <Animated.View style={[styles.rail, rail, !confirmed && styles.dashed]} />
        <View style={styles.amount}>
          <Txt variant="amount" tone="transfer">
            {amount}
          </Txt>
          {fee ? (
            <Txt variant="meta" tone="inkMuted">
              fee {fee} (counted as spending)
            </Txt>
          ) : null}
        </View>
        <Animated.View style={[styles.check, tickStyle]}>
          <Svg width={22} height={22} viewBox="0 0 22 22">
            <APath d="M4 11.5l4.5 4.5L18 6.5" stroke={palette.transfer} strokeWidth={2} fill="none" strokeDasharray="24" animatedProps={check} strokeLinecap="round" />
          </Svg>
        </Animated.View>
      </View>
      <View style={styles.leg}>
        <View style={[styles.node, { borderColor: palette.transfer, backgroundColor: palette.transfer }]} />
        <View style={styles.flex}>
          <Txt variant="caption" tone="inkMuted">
            To
          </Txt>
          <Txt variant="bodyStrong">{toLabel}</Txt>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingVertical: space.md },
  flex: { flex: 1 },
  leg: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  node: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, marginLeft: 6 },
  middle: { flexDirection: 'row', alignItems: 'center', minHeight: 56 },
  rail: { width: 2, alignSelf: 'stretch', marginLeft: 11, marginRight: space.xl },
  dashed: { opacity: 0.5 },
  amount: { flex: 1, gap: 2 },
  check: { width: 22, height: 22 },
});
