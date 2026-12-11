import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { easeOut } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { motion } from '../theme/tokens';

/**
 * Theme change without a hard cut: the previous paper colour is laid over the
 * app for one frame and fades out, so the new theme develops like a print.
 * Never blocks touches. Reduced motion: a 120ms fade.
 */
export function ThemeWash() {
  const { scheme, palette, reducedMotion } = useTheme();
  const [shown, setShown] = useState({ scheme, paper: palette.paper, wash: palette.paper });
  const opacity = useSharedValue(0);
  if (shown.scheme !== scheme) setShown({ scheme, paper: palette.paper, wash: shown.paper });

  useEffect(() => {
    if (shown.wash === shown.paper) return;
    opacity.set(1);
    opacity.set(withTiming(0, { duration: reducedMotion ? 120 : motion.screen, easing: easeOut }));
  }, [shown, opacity, reducedMotion]);

  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: shown.wash }, style]} />;
}
