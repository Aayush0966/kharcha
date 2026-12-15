import type { ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View, type ViewProps } from 'react-native';

import { useTheme } from '../theme/ThemeProvider';
import { scenic, space } from '../theme/tokens';
import { Spot } from './Postcard';

export function SummaryCard({ subject, heading, children, style, ...props }: ViewProps & {
  subject: 'bank' | 'lock' | 'chart' | 'files' | 'message';
  heading: ReactNode;
}) {
  const { look } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  return (
    <View {...props} style={[styles.card, { borderRadius: look.radius.card }, style]}>
      <View style={styles.row}>
        <View style={styles.heading}>{heading}</View>
        {width / fontScale >= 355 && <Spot subject={subject} size={72} />}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: scenic.shade, padding: space.lg, gap: space.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  heading: { flex: 1, gap: space.xs },
});
