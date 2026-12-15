import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Icon, type IconName } from './Icon';
import { Tap, type HapticKind } from './Tap';
import { Txt } from './Text';

export type ButtonKind = 'primary' | 'secondary' | 'quiet' | 'danger';

export function Button({
  label,
  onPress,
  kind = 'primary',
  icon,
  disabled,
  busy,
  haptics = 'light',
  accessibilityHint,
  testID,
  stretch,
  forward,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  disabled?: boolean;
  busy?: boolean;
  haptics?: HapticKind;
  accessibilityHint?: string;
  testID?: string;
  stretch?: boolean;
  forward?: boolean;
}) {
  const { palette, look } = useTheme();
  const fg =
    kind === 'primary' ? palette.onAccent : kind === 'danger' ? palette.danger : kind === 'quiet' ? palette.accent : palette.ink;
  const bg = kind === 'primary' ? palette.accent : kind === 'secondary' ? palette.raised : kind === 'danger' ? palette.dangerTint : 'transparent';
  const border = kind === 'secondary' ? palette.ruleStrong : kind === 'danger' ? palette.danger : 'transparent';
  return (
    <Tap
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      disabled={disabled || busy}
      haptics={haptics}
      onPress={onPress}
      style={[
        styles.base,
        { backgroundColor: bg, borderColor: border, borderRadius: Math.max(12, look.radius.control) },
        kind === 'quiet' && styles.quiet,
        stretch && styles.stretch,
      ]}
    >
      <View style={styles.row}>
        {busy ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={20} color={fg} /> : null}
        <Txt variant={stretch ? "bodyStrong" : "label"} color={fg} align="center" style={styles.label}>
          {label}
        </Txt>
        {forward && !busy ? <Icon name="next" size={20} color={fg} strokeWidth={2.3} /> : null}
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    minHeight: 52,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  quiet: { paddingHorizontal: space.sm, minHeight: 48 },
  label: { flexShrink: 1 },
  stretch: { alignSelf: 'stretch', minHeight: 56 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
