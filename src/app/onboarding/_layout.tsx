import { Stack } from 'expo-router';

import { scenic } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';

export default function OnboardingLayout() {
  const { reducedMotion } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: scenic.shade },
        animation: reducedMotion ? 'fade' : 'slide_from_right',
      }}
    />
  );
}
