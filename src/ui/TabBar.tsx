import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Icon, type IconName } from './Icon';
import { Tap } from './Tap';
import { Txt } from './Text';

const ICONS: Record<string, IconName> = {
  index: 'overview',
  activity: 'activity',
  accounts: 'accounts',
  review: 'review',
  settings: 'settings',
};

/** The active icon lifts a touch; inactive ones sit level. */
function TabIcon({ name, focused, color }: { name: IconName; focused: boolean; color: string }) {
  const m = useMotion();
  const lift = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    lift.set(m.reduced ? (focused ? 1 : 0) : withSpring(focused ? 1 : 0, m.snappy));
  }, [focused, lift, m.reduced, m.snappy]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -2 * lift.get() }, { scale: 1 + 0.06 * lift.get() }] }));
  return (
    <Animated.View style={style}>
      <Icon name={name} color={color} strokeWidth={focused ? 1.9 : 1.6} />
    </Animated.View>
  );
}

/**
 * Bottom navigation (Material: five destinations, labels always shown).
 * The active destination takes the accent colour and its icon lifts.
 */
export function KharchaTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { palette } = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { backgroundColor: palette.navBar, borderTopColor: palette.rule, paddingBottom: insets.bottom }]}
    >
      {state.routes.map((route, index) => {
        const focused = index === state.index;
        const options = descriptors[route.key]?.options;
        const label = typeof options?.title === 'string' ? options.title : route.name;
        const color = focused ? palette.onAccent : palette.navInactive;
        return (
          <Tap
            key={route.key}
            testID={`tab-${route.name}`}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: focused }}
            haptics={focused ? 'none' : 'selection'}
            pressScale={0.94}
            onPress={() => {
              const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!focused && !event.defaultPrevented) navigateToTab(route.key);
            }}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            style={styles.item}
          >
            <View style={[styles.indicator, { backgroundColor: focused ? palette.navActive : 'transparent' }]}>
              <TabIcon name={ICONS[route.name] ?? 'overview'} focused={focused} color={color} />
            </View>
            <Txt variant="meta" adjustsFontSizeToFit color={focused ? palette.navActive : palette.navInactive} numberOfLines={1} style={focused ? styles.activeLabel : undefined}>
              {label}
            </Txt>
          </Tap>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: space.sm, paddingBottom: space.xs, gap: 2, minHeight: 64 },
  indicator: { width: 46, height: 32, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  activeLabel: { fontFamily: 'Jakarta-Bold' },
});
