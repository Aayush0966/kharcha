import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import type { Category } from '../domain/models';
import { categoryColor } from '../theme/categoryColors';
import { useTheme } from '../theme/ThemeProvider';
import { CategoryMark } from './CategoryMark';
import { PIE_DEAD_RADIUS, pieOuterRadius, piePoint, pieSlicePath, shortCategoryLabel } from './categoryPie';
import { Txt } from './Text';

export interface Wheel {
  width: number;
  height: number;
  categories: Category[];
  visible: SharedValue<boolean>;
  hover: SharedValue<number | null>;
  fingerX: SharedValue<number>;
  fingerY: SharedValue<number>;
}

// The ring and labels stay mounted. Only opacity and transforms change during a drag.
function Target({ wheel, index, category }: { wheel: Wheel; index: number; category: Category }) {
  const { palette, scheme, reducedMotion } = useTheme();
  const { width, height, categories, hover } = wheel;
  const radius = pieOuterRadius(width, height);
  const step = 2 * Math.PI / categories.length;
  const distance = (radius + PIE_DEAD_RADIUS) / 2 + 8;
  const point = piePoint(width / 2, height / 2, distance, step * (index + 0.5));
  const size = Math.min(64, 2 * distance * Math.sin(step / 2) - 3);
  const tint = categoryColor(category.id, scheme);
  const tile = useAnimatedStyle(() => ({
    opacity: hover.get() === null || hover.get() === index ? 1 : 0.48,
    transform: [{ scale: !reducedMotion && hover.get() === index ? 1.12 : 1 }],
  }));
  const preview = useAnimatedStyle(() => ({ opacity: hover.get() === index ? 1 : 0 }));
  return (
    <>
      <Animated.View style={[styles.target, tile, { width: size, height: size, left: point.x - size / 2, top: point.y - size / 2 }]}>
        <View style={[styles.badge, { backgroundColor: palette.raised, borderColor: tint }]}>
          <CategoryMark categoryId={category.id} size={20} />
        </View>
        {size >= 54 && <Txt variant="meta" numberOfLines={1} adjustsFontSizeToFit>{shortCategoryLabel(category)}</Txt>}
      </Animated.View>
      <Animated.View style={[styles.preview, preview]}>
        <Txt variant="title" align="center" numberOfLines={2} adjustsFontSizeToFit>{category.name}</Txt>
        <Txt variant="caption" tone="inkSoft">Release to save</Txt>
      </Animated.View>
    </>
  );
}

export const CategoryPie = memo(function CategoryPie({ wheel }: { wheel: Wheel }) {
  const { palette, scheme } = useTheme();
  const { width, height, visible, hover, categories, fingerX, fingerY } = wheel;
  const radius = pieOuterRadius(width, height);
  const step = 2 * Math.PI / categories.length;
  const layer = useAnimatedStyle(() => ({ opacity: visible.get() ? 1 : 0 }));
  const hint = useAnimatedStyle(() => ({ opacity: hover.get() === null ? 1 : 0 }));
  const cursor = useAnimatedStyle(() => ({
    transform: [{ translateX: fingerX.get() - 10 }, { translateY: fingerY.get() - 10 }],
  }));
  return (
    <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      style={[StyleSheet.absoluteFill, { backgroundColor: palette.paper }, layer]} testID="category-pie">
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        {categories.map((category, i) => (
          <Path key={category.id} d={pieSlicePath(width / 2, height / 2, radius, i * step, (i + 1) * step)}
            stroke={palette.paper} strokeWidth={3} fill={categoryColor(category.id, scheme)} fillOpacity={0.16} />
        ))}
      </Svg>
      <View style={[styles.center, { backgroundColor: palette.paper, left: width / 2 - PIE_DEAD_RADIUS, top: height / 2 - PIE_DEAD_RADIUS }]}>
        <Txt variant="label" align="center">Center to cancel</Txt>
      </View>
      <Animated.View style={[styles.preview, hint]}><Txt variant="title">Slide to a category</Txt></Animated.View>
      {categories.map((category, index) => <Target key={category.id} wheel={wheel} category={category} index={index} />)}
      <Animated.View style={[styles.cursor, { borderColor: palette.paper, backgroundColor: palette.ink }, cursor]} />
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  target: { position: 'absolute', alignItems: 'center', justifyContent: 'center', gap: 2 },
  badge: { padding: 6, borderRadius: 18, borderWidth: 1.5 },
  center: { position: 'absolute', borderRadius: PIE_DEAD_RADIUS, width: PIE_DEAD_RADIUS * 2, height: PIE_DEAD_RADIUS * 2, padding: 10, justifyContent: 'center' },
  preview: { position: 'absolute', left: 20, right: 20, top: 4, alignItems: 'center' },
  cursor: { position: 'absolute', width: 20, height: 20, borderRadius: 10, borderWidth: 3 },
});
