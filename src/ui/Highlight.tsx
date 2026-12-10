import { useEffect, useRef, type ReactNode } from 'react';
import { type ViewStyle } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';

/**
 * Marks a corrected value: when `watch` changes, the row warms with the
 * accent tint and cools back over ~1s. Not on first render. With reduced
 * motion the tint appears and clears without a fade.
 */
export function Highlight({ watch, children, style }: { watch: unknown; children: ReactNode; style?: ViewStyle }) {
  const { palette } = useTheme();
  const m = useMotion();
  const first = useRef(true);
  const glow = useSharedValue(0);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    glow.value = withSequence(withTiming(1, { duration: m.reduced ? 0 : 140 }), withTiming(0, { duration: m.reduced ? 0 : 900 }));
  }, [watch, glow, m.reduced]);
  const anim = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(glow.value, [0, 1], ['rgba(0,0,0,0)', palette.accentTint]),
  }));
  return <Animated.View style={[style, anim]}>{children}</Animated.View>;
}
