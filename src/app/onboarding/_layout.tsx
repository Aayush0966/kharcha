import { Stack } from 'expo-router';

import { useTheme } from '../../theme/ThemeProvider';

export default function OnboardingLayout() {
  const { reducedMotion, palette } = useTheme();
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
