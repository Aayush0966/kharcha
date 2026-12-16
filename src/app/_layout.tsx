import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { noteAppEvent } from '../diagnostics/appLog';
import { AppShell } from '../state/AppShell';
import { deviceBackend } from '../state/deviceBackend';
import { FONT_ASSETS } from '../theme/fonts';
import { ThemeProvider, useTheme } from '../theme/ThemeProvider';

const SPLASH_PAPER = '#FCF6E9';
const MARK = require('../../assets/kharcha-launch-mark.png');

// The native splash gives way to the same mark once React has drawn it.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function Routes() {
  return <AppShell backend={deviceBackend} />;
}

function RouteStatusBar() {
  const { mode } = useTheme();
  return <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />;
}

function Root() {
  const { palette } = useTheme();
  const [loaded, error] = useFonts(FONT_ASSETS);
  const reduceMotion = useReducedMotion();
  const [overlay, setOverlay] = useState(true);
  const [laidOut, setLaidOut] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));
  const ready = loaded || !!error;

  useEffect(() => { noteAppEvent('app_started'); }, []);
  useEffect(() => { if (error) noteAppEvent('fonts_failed'); }, [error]);

  useEffect(() => {
    if (laidOut && imageReady) void SplashScreen.hideAsync().catch(() => undefined);
  }, [laidOut, imageReady]);

  useEffect(() => {
    if (!ready || !laidOut || !imageReady) return;
    const exit = Animated.timing(progress, {
      toValue: 1,
      duration: reduceMotion ? 0 : 230,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    exit.start(({ finished }) => { if (finished) setOverlay(false); });
    return () => exit.stop();
  }, [ready, laidOut, imageReady, reduceMotion, progress]);

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      {overlay ? <StatusBar style="dark" /> : <RouteStatusBar />}
      {/* A font failure must not block opening the app. */}
      {ready ? <Routes /> : null}
      {overlay ? (
        <Animated.View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          onLayout={() => setLaidOut(true)}
          style={[styles.launch, { opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}
        >
          <Animated.View style={{ transform: [
            { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, -8] }) },
            { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.10] }) },
          ] }}>
            <Image source={MARK} style={styles.mark} resizeMode="contain" onLoadEnd={() => setImageReady(true)} />
          </Animated.View>
        </Animated.View>
      ) : null}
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

const styles = StyleSheet.create({
  launch: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: SPLASH_PAPER },
  mark: { width: 164, height: 164 },
});
