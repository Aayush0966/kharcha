import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Icon, type IconName } from './Icon';
import { Tap } from './Tap';
import { Txt } from './Text';

const ICONS: Record<string, IconName> = {
  index: 'overview', activity: 'activity', accounts: 'accounts', review: 'review', settings: 'settings',
};

// Each tab keeps a 48dp touch target. The selected one grows into the remaining space.
function IslandTab({ route, focused, label, compact, onPress, onLongPress }: {
  route: string;
  focused: boolean;
  label: string;
  compact: boolean;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { palette } = useTheme();
  const m = useMotion();
  const progress = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    const next = focused ? 1 : 0;
    progress.set(m.reduced ? next : withSpring(next, { ...m.snappy, overshootClamping: true }));
  }, [focused, m, progress]);
  const size = useAnimatedStyle(() => ({ flexGrow: 1 + progress.get() * 6 }));
  const active = useAnimatedStyle(() => ({ opacity: progress.get() }));
  return (
    <Animated.View style={[styles.slot, size]}>
      <Tap testID={'tab-' + route} accessibilityRole="tab" accessibilityLabel={label}
        accessibilityState={{ selected: focused }} hitSlop={0}
        haptics={focused ? 'none' : 'selection'} pressScale={0.94}
        onPress={onPress} onLongPress={onLongPress} style={styles.item}>
        <Animated.View pointerEvents="none" style={[styles.pill, { backgroundColor: palette.accentTint }, active]} />
        <Icon name={ICONS[route] ?? 'overview'} size={22}
          color={focused ? palette.accent : palette.navInactive} strokeWidth={focused ? 2 : 1.7} />
        {focused && !compact ? (
          <Txt variant="label" tone="accent" adjustsFontSizeToFit numberOfLines={1} style={styles.label}>{label}</Txt>
        ) : null}
      </Tap>
    </Animated.View>
  );
}

export function KharchaTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { palette } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const usable = width - insets.left - insets.right;
  const compact = usable < 330 || fontScale > 1.5;
  return (
    <View style={[styles.dock, { backgroundColor: palette.paper, paddingBottom: insets.bottom + space.sm,
      paddingLeft: insets.left + space.md, paddingRight: insets.right + space.md }]}>
      <View accessibilityRole="tablist" style={[styles.bar, {
        backgroundColor: palette.navBar, borderColor: palette.rule, shadowColor: palette.artShadow,
      }]}>
        {state.routes.map((route, index) => {
          const focused = index === state.index;
          const title = descriptors[route.key]?.options.title;
          return (
            <IslandTab key={route.key} route={route.name} focused={focused} compact={compact}
              label={typeof title === 'string' ? title : route.name}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              }}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })} />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  dock: { alignItems: 'center', paddingTop: space.sm },
  bar: {
    width: '100%', maxWidth: 416, padding: 6, flexDirection: 'row', borderRadius: 40, borderWidth: 1,
    elevation: 9, shadowOffset: { width: 0, height: 5 }, shadowRadius: 12, shadowOpacity: 0.16,
  },
  slot: { flexBasis: 48, flexShrink: 1 },
  item: { minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xs },
  pill: { ...StyleSheet.absoluteFill, borderRadius: 32 },
  label: { marginLeft: 6, flexShrink: 1 },
});
