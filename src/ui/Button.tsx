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
}) {
  const { palette, look } = useTheme();
  const fg =
    kind === 'primary' ? palette.onAccent : kind === 'danger' ? palette.danger : kind === 'quiet' ? palette.accent : palette.ink;
  const bg = kind === 'primary' ? palette.accent : 'transparent';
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
        { backgroundColor: bg, borderColor: border, borderRadius: look.radius.control },
        kind === 'quiet' && styles.quiet,
        stretch && styles.stretch,
      ]}
    >
      <View style={styles.row}>
        {busy ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={20} color={fg} /> : null}
        <Txt variant="label" color={fg}>
          {label}
        </Txt>
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    minHeight: 52,
    paddingHorizontal: space.xl,
    justifyContent: 'center',
    alignItems: 'center',
  },
  quiet: { paddingHorizontal: space.md, minHeight: 44 },
  stretch: { alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
