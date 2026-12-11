import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useState } from 'react';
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

/** One ribbon for the whole bar: it slides to the active tab on a quick spring. */
function Indicator({ index, count, width }: { index: number; count: number; width: number }) {
  const { palette } = useTheme();
  const m = useMotion();
  const slot = width / count;
  const x = useSharedValue(index * slot);
  useEffect(() => {
    x.set(withSpring(index * slot, m.snappy));
  }, [index, slot, x, m.snappy]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() + slot / 2 - 14 }] }));
  if (width === 0) return null;
  return <Animated.View pointerEvents="none" style={[styles.indicator, { backgroundColor: palette.navIndicator }, style]} />;
}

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
 * The active destination gets a short ribbon above its icon, like a
 * bookmark, instead of a filled pill; the ribbon slides between tabs.
 */
export function KharchaTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { palette } = useTheme();
  const [width, setWidth] = useState(0);
  return (
    <View
      accessibilityRole="tablist"
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.bar, { backgroundColor: palette.navBar, borderTopColor: palette.rule, paddingBottom: insets.bottom }]}
    >
      <Indicator index={state.index} count={state.routes.length} width={width} />
      {state.routes.map((route, index) => {
        const focused = index === state.index;
        const options = descriptors[route.key]?.options;
        const label = typeof options?.title === 'string' ? options.title : route.name;
        const color = focused ? palette.navActive : palette.navInactive;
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
            <TabIcon name={ICONS[route.name] ?? 'overview'} focused={focused} color={color} />
            <Txt variant="caption" color={color} numberOfLines={1}>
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
  indicator: { position: 'absolute', top: 0, left: 0, width: 28, height: 2.5 },
});
