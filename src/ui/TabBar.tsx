import { router } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Fragment, useEffect } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { fadeTransition, surfaceTransition } from '../theme/transition';
import { useMotion } from '../theme/motion';
import { useCaptureHealth } from '../features/CaptureHealth';
import { loadPendingCounts } from '../features/loaders';
import { useLedgerQuery } from '../state/useLedgerQuery';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Icon, type IconName } from './Icon';
import { Tap } from './Tap';
import { Txt } from './Text';

const ICONS: Record<string, IconName> = {
  index: 'home', activity: 'transfer', accounts: 'accounts', review: 'review', settings: 'settings',
};

// Keep the add action centered while the selected destination lifts.
function IslandTab({ route, focused, label, compact, badge, onPress, onLongPress }: {
  route: string;
  focused: boolean;
  label: string;
  compact: boolean;
  badge?: number;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { mode } = useTheme();
  const glass = mode === 'dark';
  const ink = glass ? (focused ? '#10212B' : '#344857') : (focused ? '#FFF7DF' : '#BCCFC4');
  const m = useMotion();
  const progress = useSharedValue(focused ? 1 : 0);
  useEffect(() => {
    const next = focused ? 1 : 0;
    progress.set(m.reduced ? next : withSpring(next, { ...m.snappy, overshootClamping: true }));
  }, [focused, m, progress]);
  const size = useAnimatedStyle(() => ({ transform: [{ translateY: -2 * progress.get() }, { scale: 1 + 0.045 * progress.get() }] }));
  const active = useAnimatedStyle(() => ({ opacity: progress.get() }));
  return (
    <Animated.View style={[styles.slot, size]}>
      <Tap testID={'tab-' + route} accessibilityRole="tab" accessibilityLabel={label}
        accessibilityState={{ selected: focused }} hitSlop={0}
        haptics={focused ? 'none' : 'selection'} pressScale={0.94}
        onPress={onPress} onLongPress={onLongPress} style={styles.item}>
        <Animated.View pointerEvents="none" style={[glass ? styles.bubble : styles.pill, { backgroundColor: glass ? 'rgba(255,255,255,0.65)' : '#EDAA79' }, active]} />
        <View>
          <Icon name={ICONS[route] ?? 'overview'} size={22}
            color={ink} strokeWidth={focused ? 2 : 1.7} />
          {badge ? (
            <View style={styles.badge} testID={`tab-badge-${route}`}>
              <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
            </View>
          ) : null}
        </View>
        {!compact ? (
          <Txt variant="label" color={ink} adjustsFontSizeToFit numberOfLines={1} style={styles.label}>{label}</Txt>
        ) : null}
      </Tap>
    </Animated.View>
  );
}

export function KharchaTabBar({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { mode, palette, reducedMotion } = useTheme();
  const { health } = useCaptureHealth();
  const pendingQ = useLedgerQuery(loadPendingCounts, [], 'pending-counts');
  const activityBadge = (pendingQ.data?.total ?? 0) + (health?.review ?? 0);
  const glass = mode === 'dark';
  const { width, fontScale } = useWindowDimensions();
  const usable = width - insets.left - insets.right;
  const compact = usable < 330 || fontScale > 1.5;
  return (
    <View pointerEvents="box-none" style={[styles.dock, { paddingBottom: insets.bottom + space.sm,
      paddingLeft: insets.left + space.md, paddingRight: insets.right + space.md }]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { top: 38, backgroundColor: palette.paper }, !reducedMotion && surfaceTransition]} />
      <Animated.View accessibilityRole="tablist" style={[styles.bar, !reducedMotion && surfaceTransition, {
        backgroundColor: glass ? 'rgba(224,234,242,0.82)' : '#173A2E',
        borderColor: glass ? 'rgba(255,255,255,0.89)' : '#345548', shadowColor: glass ? '#07111D' : palette.artShadow,
      }]}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, !reducedMotion && fadeTransition, { opacity: glass ? 1 : 0 }]}>
          <Svg width="100%" height="100%">
            <Defs>
              <LinearGradient id="rim" x1="0%" y1="0%" x2="15%" y2="100%">
                <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.62} />
                <Stop offset="0.48" stopColor="#FFFFFF" stopOpacity={0.14} />
                <Stop offset="1" stopColor="#C7D8EB" stopOpacity={0.24} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height="100%" rx="32" fill="url(#rim)" />
          </Svg>
        </Animated.View>
        {state.routes.map((route, index) => {
          if (route.name === 'review') return null;
          const focused = index === state.index;
          const title = descriptors[route.key]?.options.title;
          return (
            <Fragment key={route.key}>
              {route.name === 'accounts' && (
                <Tap accessibilityRole="button" accessibilityLabel="Add a transaction" haptics="light"
                  style={[styles.add, glass && { backgroundColor: '#263C4A' }]} testID="add-button" onPress={() => router.push('/add')}>
                  <Icon name="plus" color={glass ? '#F9FCFF' : '#173A2E'} strokeWidth={2} />
                </Tap>
              )}
              <IslandTab route={route.name} focused={focused} compact={compact}
              badge={route.name === 'activity' ? activityBadge : undefined}
              label={typeof title === 'string' ? title : route.name}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              }}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })} />
            </Fragment>
          );
        })}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Underlap stays within the lists’ 48dp bottom padding in both modes.
  dock: { marginTop: -38, alignItems: 'center', paddingTop: space.sm },
  bar: {
    width: '100%', maxWidth: 416, padding: 6, flexDirection: 'row', borderRadius: 40, borderWidth: 1,
    elevation: 9, shadowOffset: { width: 0, height: 5 }, shadowRadius: 12, shadowOpacity: 0.16,
  },
  slot: { flex: 1 },
  add: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#EDAA79', alignItems: 'center', justifyContent: 'center' },
  item: { minHeight: 50, gap: 3, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xs },
  bubble: { position: 'absolute', top: 2, bottom: -1, left: 1, right: 1, borderRadius: 26, borderWidth: 1, borderColor: '#FFFFFF' },
  pill: { position: 'absolute', top: -6, width: 19, height: 3, borderRadius: 4 },
  label: { fontSize: 10, lineHeight: 14, flexShrink: 1 },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700', lineHeight: 14 },
  badge: { position: 'absolute', top: -6, right: -12, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: '#B3261E', alignItems: 'center', justifyContent: 'center' },
});
