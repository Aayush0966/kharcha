import { surfaceTransition } from '../theme/transition';
import Animated from 'react-native-reanimated';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type RefreshControlProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Icon } from './Icon';
import { Tap } from './Tap';
import { Txt } from './Text';

/** Page title for tab roots: a large editorial headline, left-aligned. */
export function PageTitle({ title, trailing }: { title: string; trailing?: ReactNode }) {
  return (
    <View style={styles.pageTitle}>
      <Txt variant="headline" accessibilityRole="header" style={[styles.flex, styles.title]}>
        {title}
      </Txt>
      {trailing}
    </View>
  );
}

/** Top bar for pushed screens: system-style back, compact title. */
export function TopBar({ title, trailing, onBack }: { title?: string; trailing?: ReactNode; onBack?: () => void }) {
  const { palette } = useTheme();
  return (
    <View style={styles.topBar}>
      <Tap
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        style={styles.iconButton}
        testID="back"
      >
        <Icon name="back" color={palette.ink} />
      </Tap>
      {title ? (
        <Txt variant="label" accessibilityRole="header" numberOfLines={1} style={styles.flex}>
          {title}
        </Txt>
      ) : (
        <View style={styles.flex} />
      )}
      {trailing}
    </View>
  );
}

export function Screen({
  children,
  scroll = true,
  header,
  footer,
  refreshControl,
  testID,
  padded = true,
}: {
  children: ReactNode;
  scroll?: boolean;
  header?: ReactNode;
  footer?: ReactNode;
  refreshControl?: React.ReactElement<RefreshControlProps>;
  testID?: string;
  padded?: boolean;
}) {
  const { palette, reducedMotion } = useTheme();
  const insets = useSafeAreaInsets();
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={[padded && styles.padded, { paddingBottom: space.xxxl }]}
      keyboardShouldPersistTaps="handled"
      refreshControl={refreshControl}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.flex, padded && styles.padded]}>{children}</View>
  );
  return (
    <Animated.View testID={testID} style={[styles.flex, !reducedMotion && surfaceTransition, { backgroundColor: palette.paper, paddingTop: insets.top }]}>
      {header}
      {body}
      {footer ? <View style={{ paddingBottom: Math.max(insets.bottom, space.md) }}>{footer}</View> : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  padded: { paddingHorizontal: space.xl },
  pageTitle: { flexDirection: 'row', alignItems: 'center', paddingTop: space.lg, paddingBottom: space.sm, gap: space.sm },
  title: { fontSize: 27, lineHeight: 36, letterSpacing: -0.9 },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.sm, gap: space.xs, minHeight: 56 },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
