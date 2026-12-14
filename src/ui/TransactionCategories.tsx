import { useRef, useState, type ComponentProps } from 'react';
import { StyleSheet, View, type LayoutRectangle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { categoryAt } from './categoryDrop';
import { CategoryPicker } from './Pickers';
import { haptic } from './Tap';
import { Txt } from './Text';

type Props = ComponentProps<typeof CategoryPicker> & { amount: string };

export function TransactionCategories({ amount, ...props }: Props) {
  const { palette, look } = useTheme();
  const { reduced, snappy, feedback } = useMotion();
  const [hover, setHover] = useState<string | null>(null);
  const pending = useRef(false);
  const rects = useSharedValue<Record<string, LayoutRectangle>>({});
  const width = useSharedValue(0);
  const origin = useSharedValue({ x: 0, y: 0 });
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const scale = useSharedValue(1);
  const target = useSharedValue<string | null>(null);

  const choose = async (id: string) => {
    if (pending.current) return;
    pending.current = true;
    try {
      await props.onChange(id);
    } finally {
      pending.current = false;
    }
  };
  const highlight = (id: string | null) => {
    setHover(id);
    if (id) haptic('selection');
  };
  // The handle is the first full-width child of the grid. All hit boxes
  // share that origin, even when the transaction page has been scrolled.
  const pan = usePanGesture({
    minDistance: 4,
    maxPointers: 1,
    onBegin: e => {
      'worklet';
      origin.set({ x: e.x, y: e.y });
    },
    onUpdate: e => {
      'worklet';
      x.set(e.translationX);
      y.set(e.translationY);
      const id = categoryAt(rects.get(), origin.get().x + e.translationX, origin.get().y + e.translationY);
      if (target.get() !== id) {
        target.set(id);
        scheduleOnRN(highlight, id);
      }
      if (!reduced) scale.set(id ? 0.76 : 0.92);
    },
    onDeactivate: e => {
      'worklet';
      const id = e.canceled ? null : categoryAt(rects.get(), origin.get().x + e.translationX, origin.get().y + e.translationY);
      target.set(null);
      scheduleOnRN(highlight, null);
      if (id && !reduced) {
        const cell = rects.get()[id]!;
        x.set(withTiming(cell.x + cell.width / 2 - width.get() / 2, feedback));
        y.set(withTiming(cell.y + cell.height / 2 - 24, feedback));
        scale.set(withTiming(0.1, feedback, finished => {
          if (finished) scheduleOnRN(choose, id);
          x.set(0);
          y.set(0);
          scale.set(withSpring(1, snappy));
        }));
      } else {
        x.set(withSpring(0, snappy));
        y.set(withSpring(0, snappy));
        scale.set(withSpring(1, snappy));
        if (id) scheduleOnRN(choose, id);
      }
    },
  });
  const animated = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }],
  }));
  const handle = (
    <GestureDetector gesture={pan}>
      <Animated.View onLayout={e => width.set(e.nativeEvent.layout.width)} style={styles.handle} testID="category-drag">
        <Animated.View style={[styles.chip, { backgroundColor: palette.accent, borderRadius: look.radius.control }, animated]}>
          <Txt variant="amount" color={palette.onAccent} numberOfLines={1} adjustsFontSizeToFit>{amount}</Txt>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
  return (
    <View>
      <Txt variant="caption" tone="inkSoft" align="center">Drag the amount onto a category or tap a tile.</Txt>
      <CategoryPicker {...props} onChange={choose} drop={{
        handle, hover,
        measure: (id, rect) => rects.set(previous => ({ ...previous, [id]: rect })),
      }} />
    </View>
  );
}

const styles = StyleSheet.create({
  handle: { width: '100%', alignItems: 'center', height: 48, justifyContent: 'center', zIndex: 2 },
  chip: { maxWidth: '50%', paddingHorizontal: space.md, paddingVertical: space.md },
});
