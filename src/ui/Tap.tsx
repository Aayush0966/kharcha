import { surfaceTransition } from '../theme/transition';
import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { touch } from '../theme/tokens';

const APressable = Animated.createAnimatedComponent(Pressable);

export type HapticKind = 'none' | 'selection' | 'light' | 'confirm';

export function haptic(kind: HapticKind): void {
  if (kind === 'none') return;
  const p =
    kind === 'selection'
      ? Haptics.selectionAsync()
      : kind === 'light'
        ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
        : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  p.catch(() => undefined);
}

export interface TapProps extends Omit<PressableProps, 'style' | 'children'> {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  haptics?: HapticKind;
  /** Pressed-state background (defaults to the sunk surface). */
  pressTint?: boolean;
  /** Scale on press; rows keep 1 and only tint. */
  pressScale?: number;
}

/**
 * Every touchable in the app: 48dp minimum, tinted and slightly scaled while
 * pressed (in over 90ms, eased; released on a quick spring that does not
 * visibly overshoot), optional haptic on press. Runs on the UI thread.
 */
/** The tint is an overlay so it never replaces a row's own (e.g. selected) background. Only rows that ask for it pay for it. */
function PressTint({ pressed, color }: { pressed: SharedValue<number>; color: string }) {
  const tint = useAnimatedStyle(() => ({ opacity: pressed.get() }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: color }, tint]} />;
}

export function Tap({ style, children, haptics = 'none', pressTint = false, pressScale = 0.97, onPress, disabled, ...rest }: TapProps) {
  const { palette } = useTheme();
  const m = useMotion();
  const pressed = useSharedValue(0);
  const reduced = m.reduced;
  // Reduced motion keeps the tint (a state change) and drops the scale (movement).
  const anim = useAnimatedStyle(() => ({ transform: [{ scale: reduced ? 1 : 1 - (1 - pressScale) * pressed.get() }] }));

  return (
    <APressable
      {...rest}
      disabled={disabled}
      hitSlop={rest.hitSlop ?? 4}
      onPressIn={(e) => {
        pressed.set(withTiming(1, m.press));
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        pressed.set(reduced ? withTiming(0, m.state) : withSpring(0, m.snappy));
        rest.onPressOut?.(e);
      }}
      onPress={(e) => {
        haptic(haptics);
        onPress?.(e);
      }}
      style={[{ minHeight: touch.min, opacity: disabled ? 0.45 : 1 }, !reduced && surfaceTransition, style, anim]}
    >
      {pressTint ? <PressTint pressed={pressed} color={palette.sunk} /> : null}
      {children}
    </APressable>
  );
}
