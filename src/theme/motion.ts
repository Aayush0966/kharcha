import { useMemo } from 'react';
import {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutRight,
  LinearTransition,
  ReduceMotion,
  type WithSpringConfig,
  type WithTimingConfig,
} from 'react-native-reanimated';

import { useTheme } from './ThemeProvider';
import { motion } from './tokens';

export const easeOut = Easing.bezier(...motion.easeOut);

/** Gentle staggers: at most this many items get a delay; later ones arrive with the last. */
const STAGGER_MAX = 6;
const STAGGER_STEP = 45;

/**
 * Motion presets bound to the reduced-motion setting. With reduced motion,
 * movement becomes an instant change or a short crossfade: state changes are
 * still visible, nothing travels or scales.
 */
export function useMotion() {
  const { reducedMotion } = useTheme();
  return useMemo(() => {
    const timing = (duration: number): WithTimingConfig => ({
      duration: reducedMotion ? 0 : duration,
      easing: easeOut,
      reduceMotion: ReduceMotion.Never,
    });
    const spring = (config: { damping: number; stiffness: number; mass: number }): WithSpringConfig =>
      reducedMotion ? { duration: 0, reduceMotion: ReduceMotion.Never } : { ...config, reduceMotion: ReduceMotion.Never };
    const enter = reducedMotion ? FadeIn.duration(120) : FadeIn.duration(motion.state).easing(easeOut);
    return {
      reduced: reducedMotion,
      press: timing(motion.press),
      feedback: timing(motion.feedback),
      state: timing(motion.state),
      layout: timing(motion.layout),
      focal: timing(motion.focal),
      stack: timing(motion.stack),
      spring: spring(motion.spring),
      snappy: spring(motion.springSnappy),
      /** Layout transition for lists that grow, shrink or reorder. */
      listLayout: reducedMotion ? undefined : LinearTransition.duration(motion.layout).easing(easeOut),
      enter,
      /** A short rise for the n-th item of a small group (first screenful only, never on scroll). */
      rise: (index = 0) =>
        reducedMotion
          ? enter
          : FadeInDown.duration(motion.layout)
              .easing(easeOut)
              .withInitialValues({ transform: [{ translateY: 10 }] })
              .delay(Math.min(index, STAGGER_MAX) * STAGGER_STEP),
      exit: reducedMotion ? FadeOut.duration(80) : FadeOut.duration(motion.feedback),
      /** A resolved item is filed away to the side. */
      fileAway: reducedMotion ? FadeOut.duration(80) : FadeOutRight.duration(motion.state).easing(easeOut),
    };
  }, [reducedMotion]);
}
