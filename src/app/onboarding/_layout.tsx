import { Stack } from 'expo-router';

import { useTheme } from '../../theme/ThemeProvider';

export default function OnboardingLayout() {
  const { palette, reducedMotion } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: palette.paper },
        animation: reducedMotion ? 'fade' : 'slide_from_right',
      }}
    />
  );
}
