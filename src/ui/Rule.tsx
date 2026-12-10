import { StyleSheet, View, type ViewStyle } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Txt } from './Text';

/** Hairline rule. `strong` for the double rule that closes a section, as in a ledger. */
export function Rule({ strong, inset = 0, style }: { strong?: boolean; inset?: number; style?: ViewStyle }) {
  const { palette } = useTheme();
  if (strong) {
    return (
      <View style={[{ marginHorizontal: inset, gap: 2 }, style]} accessible={false}>
        <View style={{ height: StyleSheet.hairlineWidth * 2, backgroundColor: palette.ink }} />
        <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: palette.ink }} />
      </View>
    );
  }
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: palette.rule, marginHorizontal: inset }, style]} />;
}

/**
 * Editorial section heading: a heading with a rule running to the margin,
 * plus an optional trailing value or action. Not an eyebrow: it is the
 * heading itself.
 */
export function SectionHead({ title, trailing }: { title: string; trailing?: React.ReactNode }) {
  const { palette } = useTheme();
  return (
    <View style={styles.head} accessibilityRole="header">
      <Txt variant="title">{title}</Txt>
      <View style={[styles.line, { backgroundColor: palette.rule }]} />
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.xl, marginBottom: space.sm },
  line: { flex: 1, height: StyleSheet.hairlineWidth, marginTop: 4 },
});
