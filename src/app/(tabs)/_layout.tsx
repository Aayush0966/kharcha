import { Tabs } from 'expo-router/js-tabs';

import { useTheme } from '../../theme/ThemeProvider';
import { KharchaTabBar } from '../../ui/TabBar';

export default function TabsLayout() {
  const { reducedMotion } = useTheme();
  return (
    <Tabs
      tabBar={(props) => <KharchaTabBar {...props} />}
      // A quick crossfade between tabs (180ms); none with reduced motion.
      screenOptions={{
        headerShown: false,
        // Hidden tabs do not re-render until they are shown again.
        freezeOnBlur: true,
        animation: reducedMotion ? 'none' : 'fade',
        transitionSpec: { animation: 'timing', config: { duration: 180 } },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Overview' }} />
      <Tabs.Screen name="activity" options={{ title: 'Activity' }} />
      <Tabs.Screen name="accounts" options={{ title: 'Accounts' }} />
      <Tabs.Screen name="review" options={{ title: 'Review' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
