import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';

/**
 * A rounded surface that groups related content. `padded={false}` for lists
 * whose rows bring their own padding; the card clips their press tint to its
 * corners.
 */
export function Card({ children, padded = true, style, testID }: { children: ReactNode; padded?: boolean; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { palette, look } = useTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.card,
        { backgroundColor: palette.raised, borderColor: palette.rule, borderRadius: look.radius.card },
        padded && styles.padded,
        style,
      ]}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  padded: { padding: space.lg },
});
