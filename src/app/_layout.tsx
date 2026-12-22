import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useRef } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { noteAppEvent } from '../diagnostics/appLog';
import { AppShell } from '../state/AppShell';
import { deviceBackend } from '../state/deviceBackend';
import { LaunchContext } from '../state/launch';
import { FONT_ASSETS } from '../theme/fonts';
import { ThemeProvider, useTheme } from '../theme/ThemeProvider';
import { motion } from '../theme/tokens';

// Keep the original K centered until the first screen is ready. Android fades
// the native splash directly, so there is no second image or moving overlay.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function Root() {
  const { palette, mode, reducedMotion } = useTheme();
  const [loaded, error] = useFonts(FONT_ASSETS);
  const released = useRef(false);
  const release = useCallback(() => {
    if (released.current) return;
    released.current = true;
    SplashScreen.setOptions({ fade: !reducedMotion, duration: reducedMotion ? 0 : motion.state });
    void SplashScreen.hideAsync().catch(() => undefined);
  }, [reducedMotion]);

  useEffect(() => { noteAppEvent('app_started'); }, []);
  useEffect(() => { if (error) noteAppEvent('fonts_failed'); }, [error]);
  useEffect(() => {
    // A stalled load or an unexpected initial route must not trap the user.
    const id = setTimeout(release, 4000);
    return () => clearTimeout(id);
  }, [release]);

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      <LaunchContext.Provider value={release}>
        {loaded || error ? <AppShell backend={deviceBackend} /> : null}
      </LaunchContext.Provider>
    </View>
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
