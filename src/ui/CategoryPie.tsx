import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, withSpring, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Path, Text as SvgText } from 'react-native-svg';

import type { Category } from '../domain/models';
import { categoryColor } from '../theme/categoryColors';
import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { PIE_DEAD_RADIUS, pieOuterRadius, piePoint, pieSlicePath, shortCategoryLabel } from './categoryPie';
import { Txt } from './Text';

/**
 * Review panel pie shown while a Review transaction is held: drag the finger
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
  const { palette, scheme } = useTheme();
  const m = useMotion();
  const cx = width / 2;
  const cy = height / 2;
  const radius = pieOuterRadius(width, height);
  const count = categories.length;
  const step = count > 0 ? (Math.PI * 2) / count : 0;
  const hovered = categories.find((c) => c.id === hoverId) ?? null;

  const active = hovered !== null;
  const spring = m.snappy;
  const cursorStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: fingerX.get() - 13 },
      { translateY: fingerY.get() - 13 },
      { scale: withSpring(active ? 1.35 : 1, spring) },
    ],
  }));

  return (
    <Animated.View
      entering={m.enter}
      exiting={m.exit}
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: palette.sunk }]}
      testID="category-pie"
      accessibilityLabel={hovered ? `Release to file under ${hovered.name}` : 'Drag onto a category and release'}
    >
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        {categories.map((category, i) => {
          const start = i * step;
          const end = start + step;
          const mid = start + step / 2;
          const isHover = category.id === hoverId;
          const push = isHover && !m.reduced ? 7 : 0;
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
          const center = piePoint(cx, cy, isHover && !m.reduced ? 7 : 0, mid);
          const label = piePoint(center.x, center.y, (radius + PIE_DEAD_RADIUS) / 2, mid);
          return (
            <SvgText
              key={`label-${category.id}`}
              x={label.x}
              y={label.y}
              fill={palette.paper}
              rotation={(mid * 180) / Math.PI - (mid > Math.PI ? 270 : 90)}
              originX={label.x}
              originY={label.y}
              fontSize={Math.min(isHover ? 14 : 12, (radius - PIE_DEAD_RADIUS - 8) / (shortCategoryLabel(category).length * 0.65))}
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
          {hovered ? hovered.name : 'Slide to choose'}
        </Txt>
      </View>
      {cy - radius > 68 && (
        <Animated.View key={hoverId ?? 'idle'} entering={m.enter} style={[styles.preview, { top: cy - radius - 62 }]}>
          <Txt variant="bodyStrong" align="center" numberOfLines={1} adjustsFontSizeToFit>
            {hovered ? `Release for ${hovered.name}` : 'Slide to a category'}
          </Txt>
          <Txt variant="caption" tone="inkSoft" align="center">Center to cancel</Txt>
        </Animated.View>
      )}
      <Animated.View style={[styles.cursor, { borderColor: palette.paper, backgroundColor: palette.ink }, cursorStyle]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  center: { position: 'absolute', alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm, gap: 2 },
  preview: { position: 'absolute', left: space.md, right: space.md },
  cursor: { position: 'absolute', width: 26, height: 26, borderRadius: 13, borderWidth: 4 },
});
