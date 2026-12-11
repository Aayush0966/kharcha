import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { fontFor } from '../theme/fonts';
import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Txt } from './Text';

export interface FieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  error?: string | null;
  hint?: string;
  mono?: boolean;
  large?: boolean;
}

/**
 * Text field set like a form on paper: a label above, the entry on a rule.
 * The rule thickens and takes the accent while focused; errors are written
 * under the rule, never only signalled by colour. A new error nudges the
 * field sideways once (not with reduced motion).
 */
export function Field({ label, error, hint, mono, large, onFocus, onBlur, value, ...rest }: FieldProps) {
  const { palette } = useTheme();
  const m = useMotion();
  const [focused, setFocused] = useState(false);
  const nudge = useSharedValue(0);
  useEffect(() => {
    if (!error || m.reduced) return;
    nudge.set(withSequence(withTiming(-5, { duration: 50 }), withTiming(5, { duration: 70 }), withSpring(0, m.snappy)));
  }, [error, nudge, m.reduced, m.snappy]);
  const nudgeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: nudge.get() }] }));
  const ruleColor = error ? palette.danger : focused ? palette.accent : palette.ruleStrong;
  const family = fontFor(mono ? 'mono' : large ? 'display' : 'ui', mono ? 'medium' : 'regular', value ?? '');
  return (
    <Animated.View style={[styles.wrap, nudgeStyle]}>
      <Txt variant="caption" tone="inkSoft" nativeID={`${label}-label`}>
        {label}
      </Txt>
      <TextInput
        {...rest}
        value={value}
        accessibilityLabel={label}
        accessibilityLabelledBy={`${label}-label`}
        placeholderTextColor={palette.inkMuted}
        selectionColor={palette.accent}
        cursorColor={palette.accent}
        maxFontSizeMultiplier={1.6}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          { fontFamily: family, color: palette.ink, fontSize: large ? 32 : 17, minHeight: large ? 56 : 48 },
          mono && { fontVariant: ['tabular-nums'] },
        ]}
      />
      <View style={{ height: focused || error ? 2 : StyleSheet.hairlineWidth * 2, backgroundColor: ruleColor }} />
      {error ? (
        <Animated.View entering={FadeIn.duration(m.reduced ? 0 : 160)}>
          <Txt variant="caption" tone="danger" accessibilityLiveRegion="polite">
            {error}
          </Txt>
        </Animated.View>
      ) : hint ? (
        <Txt variant="caption" tone="inkMuted">
          {hint}
        </Txt>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.xs, marginVertical: space.sm },
  input: { paddingVertical: space.sm, paddingHorizontal: 0 },
});
