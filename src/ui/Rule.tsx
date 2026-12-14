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
 * Section heading: a bold title with an optional trailing value or action
 * pushed to the right edge. Not an eyebrow: it is the heading itself.
 */
export function SectionHead({ title, trailing }: { title: string; trailing?: React.ReactNode }) {
  return (
    <View style={styles.head} accessibilityRole="header">
      <Txt variant="title" style={styles.title}>
        {title}
      </Txt>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.xl, marginBottom: space.sm },
  title: { flex: 1, fontSize: 18, lineHeight: 24 },
});
