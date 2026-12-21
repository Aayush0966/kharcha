import { Stack } from 'expo-router';

import { ReleaseLaunch } from '../../state/launch';
import { useTheme } from '../../theme/ThemeProvider';

export default function OnboardingLayout() {
  const { reducedMotion, palette } = useTheme();
  return (
    <>
    <ReleaseLaunch />
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: palette.paper },
        animation: reducedMotion ? 'fade' : 'slide_from_right',
      }}
    />
    </>
  );
}
