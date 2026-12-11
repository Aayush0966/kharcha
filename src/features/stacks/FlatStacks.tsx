import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';

import { formatMinor } from '../../domain/money';
import { useMotion } from '../../theme/motion';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';
import type { StackScene, StackSpec } from '../../visual/stackGeometry';

function notesText(s: StackSpec, denominationMinor: number): string {
  const whole = Math.floor(s.noteCount);
  const part = s.noteCount - whole;
  const rupees = denominationMinor / 100;
  const n = part > 0.005 ? `${whole} and a part` : `${whole}`;
  return `${n} × Rs ${rupees.toLocaleString('en-IN')} note${whole === 1 && part <= 0.005 ? '' : 's'}`;
}

function Bar({ share, color }: { share: number; color: string }) {
  const { palette } = useTheme();
  const m = useMotion();
  const style = useAnimatedStyle(() => ({ transform: [{ scaleX: withTiming(Math.max(share, 0.008), m.layout) }] }));
  return (
    <View style={[styles.track, { backgroundColor: palette.sunk }]}>
      <Animated.View style={[styles.fill, { backgroundColor: color }, style]} />
    </View>
  );
}

/**
 * The accessible 2D view of the same scene: one row per stack, bar lengths in
 * the exact same proportion as the 3D heights (share of the tallest stack).
 * Default when a screen reader is running.
 */
export function FlatStacks({
  scene,
  names,
  colors,
  selectedId,
  onSelect,
  interactive,
}: {
  scene: StackScene;
  names: Record<string, string>;
  colors: Record<string, string>;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  interactive: boolean;
}) {
  const { palette } = useTheme();
  return (
    <View testID="money-stacks-2d">
      {scene.stacks.map((s) => {
        const selected = s.categoryId === selectedId;
        const name = names[s.categoryId] ?? 'Other';
        return (
          <Tap
            key={s.categoryId}
            disabled={!interactive}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled: !interactive }}
            accessibilityLabel={`${name}, ${formatMinor(s.amountMinor)}, ${notesText(s, scene.denominationMinor)}`}
            accessibilityHint={interactive ? 'Shows the payments in this category' : undefined}
            onPress={() => onSelect(selected ? null : s.categoryId)}
            haptics="selection"
            pressTint
            pressScale={1}
            style={[styles.row, selected && { backgroundColor: palette.sunk }]}
            testID={`stack-row-${s.categoryId}`}
          >
            <View style={styles.labels}>
              <Txt variant="bodyStrong" numberOfLines={1} style={styles.flex}>
                {name}
              </Txt>
              <Txt variant="amount">{formatMinor(s.amountMinor)}</Txt>
            </View>
            <Bar share={s.shareOfMax} color={colors[s.categoryId] ?? palette.inkMuted} />
            <Txt variant="meta" tone="inkMuted">
              {notesText(s, scene.denominationMinor)}
            </Txt>
          </Tap>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: space.md, paddingHorizontal: space.sm, gap: 6, marginHorizontal: -space.sm },
  labels: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
  flex: { flex: 1 },
  track: { height: 10, width: '100%' },
  fill: { height: 10, width: '100%', transformOrigin: 'left' },
});
