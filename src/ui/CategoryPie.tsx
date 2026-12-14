import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';

import type { Category } from '../domain/models';
import { categoryColor } from '../theme/categoryColors';
import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { PIE_DEAD_RADIUS, pieOuterRadius, piePoint, pieSlicePath, shortCategoryLabel } from './categoryPie';
import { Txt } from './Text';

/**
 * Full-screen pie shown while a Review transaction is held: drag the finger
 * onto a slice and let go to throw the transaction into that category.
 * Purely visual — the gesture lives on the card underneath.
 */
export function CategoryPie({
  categories,
  hoverId,
  amount,
  width,
  height,
  fingerX,
  fingerY,
}: {
  categories: Category[];
  hoverId: string | null;
  amount: string;
  width: number;
  height: number;
  fingerX: SharedValue<number>;
  fingerY: SharedValue<number>;
}) {
  const { palette, scheme, look } = useTheme();
  const m = useMotion();
  const cx = width / 2;
  const cy = height / 2;
  const radius = pieOuterRadius(width, height);
  const count = categories.length;
  const step = count > 0 ? (Math.PI * 2) / count : 0;
  const hovered = categories.find((c) => c.id === hoverId) ?? null;

  const chipStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: fingerX.get() - 56 }, { translateY: fingerY.get() - 72 }],
  }));

  return (
    <Animated.View
      entering={m.enter}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: palette.scrim }]}
      testID="category-pie"
      accessibilityLabel={hovered ? `Release to file under ${hovered.name}` : 'Drag onto a category and release'}
    >
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        {categories.map((category, i) => {
          const start = i * step;
          const end = start + step;
          const mid = start + step / 2;
          const isHover = category.id === hoverId;
          const push = isHover ? 12 : 0;
          const center = piePoint(cx, cy, push, mid);
          return (
            <Path
              key={category.id}
              d={pieSlicePath(center.x, center.y, radius, start, end)}
              fill={categoryColor(category.id, scheme)}
              opacity={hoverId === null ? 0.88 : isHover ? 1 : 0.4}
              stroke={palette.paper}
              strokeWidth={2}
            />
          );
        })}
        {categories.map((category, i) => {
          const mid = i * step + step / 2;
          const isHover = category.id === hoverId;
          const center = piePoint(cx, cy, isHover ? 12 : 0, mid);
          const label = piePoint(center.x, center.y, radius * 0.72, mid);
          return (
            <SvgText
              key={`label-${category.id}`}
              x={label.x}
              y={label.y}
              fill={palette.paper}
              fontSize={isHover ? 14 : 12}
              fontWeight={isHover ? '700' : '600'}
              textAnchor="middle"
              alignmentBaseline="middle"
              opacity={hoverId === null || isHover ? 1 : 0.55}
            >
              {shortCategoryLabel(category)}
            </SvgText>
          );
        })}
        <Circle cx={cx} cy={cy} r={PIE_DEAD_RADIUS} fill={palette.paper} stroke={palette.ruleStrong} strokeWidth={1} />
      </Svg>
      <View
        style={[
          styles.center,
          { left: cx - PIE_DEAD_RADIUS, top: cy - PIE_DEAD_RADIUS, width: PIE_DEAD_RADIUS * 2, height: PIE_DEAD_RADIUS * 2 },
        ]}
      >
        <Txt variant="amount" align="center" numberOfLines={1} adjustsFontSizeToFit>
          {amount}
        </Txt>
        <Txt variant="caption" tone="inkSoft" align="center" numberOfLines={2}>
          {hovered ? hovered.name : 'Throw into a category'}
        </Txt>
      </View>
      <Animated.View
        style={[
          styles.chip,
          { backgroundColor: palette.accent, borderRadius: look.radius.control },
          chipStyle,
        ]}
      >
        <Txt variant="amount" color={palette.onAccent} numberOfLines={1} adjustsFontSizeToFit>
          {amount}
        </Txt>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { position: 'absolute', alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm, gap: 2 },
  chip: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 112,
    alignItems: 'center',
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
});
