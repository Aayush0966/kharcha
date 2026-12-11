import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AppShell } from '../state/AppShell';
import { deviceBackend } from '../state/deviceBackend';
import { FONT_ASSETS } from '../theme/fonts';
import { ThemeProvider, useTheme } from '../theme/ThemeProvider';
import { ThemeWash } from '../ui/ThemeWash';

function Routes() {
  return <AppShell backend={deviceBackend} />;
}

function Root() {
  const { mode, palette } = useTheme();
  const [loaded, error] = useFonts(FONT_ASSETS);
  // Fonts are bundled; if one fails to load the app still runs on system fonts.
  if (!loaded && !error) return <View style={{ flex: 1, backgroundColor: palette.paper }} />;
  return (
    <>
      <StatusBar style={mode === 'light' ? 'dark' : 'light'} />
      <Routes />
      <ThemeWash />
    </>
  );
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider>
        <Root />
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
