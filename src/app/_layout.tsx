import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Animated, Easing, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { noteAppEvent } from '../diagnostics/appLog';
import { AppShell } from '../state/AppShell';
import { deviceBackend } from '../state/deviceBackend';
import { LaunchContext, type LaunchHandoff, type LaunchRect } from '../state/launch';
import { FONT_ASSETS } from '../theme/fonts';
import { ThemeProvider, useTheme } from '../theme/ThemeProvider';
import { motion } from '../theme/tokens';

const MARK = require('../../assets/kharcha-launch-mark.png');
const LOGO = require('../../assets/kharcha-launcher.png');
/** Same size as the native launch screen's icon (app.config.ts, expo-splash-screen imageWidth). */
const LAUNCH_MARK_SIZE = 164;
/** Home's header logo corner radius at its own size. */
const LOGO_RADIUS = 11;
const MORPH_MS = 460;
/** Only if the hand-off never completes (it always should): never trap the user behind the mark. */
const FALLBACK_MS = 4000;

// The native launch screen stays until the overlay below, drawn identically, is on screen.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function Routes() {
  return <AppShell backend={deviceBackend} />;
}

function RouteStatusBar() {
  const { mode } = useTheme();
  return <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />;
}

type Phase =
  | { kind: 'holding' }
  | { kind: 'landing'; to: LaunchRect }
  | { kind: 'fading' }
  | { kind: 'done' };

/**
 * One launch: the native launch screen (themed light or dark, see
 * app.config.ts) hands over to this overlay, which looks the same, holds
 * while the first screen loads, then moves the mark into Home's header logo
 * while the background fades to reveal Home. Any other first screen gets a
 * short fade. With reduced motion nothing moves: the overlay crossfades.
 */
function Root() {
  const { palette, reducedMotion } = useTheme();
  const [loaded, error] = useFonts(FONT_ASSETS);
  const [phase, setPhase] = useState<Phase>({ kind: 'holding' });
  const [frame, setFrame] = useState<{ width: number; height: number } | null>(null);
  const [imageReady, setImageReady] = useState(false);
  const [progress] = useState(() => new Animated.Value(0));
  const overlay = useRef<ComponentRef<typeof View>>(null);
  // Read by the handoff callbacks, which must stay stable for the screens that hold them.
  const phaseRef = useRef<Phase['kind']>('holding');
  const go = useCallback((next: Phase) => {
    phaseRef.current = next.kind;
    setPhase(next);
  }, []);
  const ready = loaded || !!error;

  useEffect(() => { noteAppEvent('app_started'); }, []);
  useEffect(() => { if (error) noteAppEvent('fonts_failed'); }, [error]);

  // The overlay is on screen and looks exactly like the native launch screen.
  const shown = !!frame && imageReady;
  useEffect(() => {
    if (shown) void SplashScreen.hideAsync().catch(() => undefined);
  }, [shown]);

  const land = useCallback<LaunchHandoff['land']>((rect) => {
    if (phaseRef.current !== 'holding') return;
    // Both are measured in the window; keep the target in the overlay's own coordinates.
    const node = overlay.current;
    if (!node) return go({ kind: 'fading' });
    node.measureInWindow((ox, oy) => {
      if (phaseRef.current === 'holding') go({ kind: 'landing', to: { ...rect, x: rect.x - ox, y: rect.y - oy } });
    });
  }, [go]);
  const release = useCallback(() => {
    if (phaseRef.current === 'holding') go({ kind: 'fading' });
  }, [go]);
  const settled = phase.kind === 'done';
  const handoff = useMemo<LaunchHandoff>(() => ({ land, release, settled }), [land, release, settled]);

  useEffect(() => {
    if (phase.kind === 'done') return;
    // Never leave the user behind the mark, even if something above never reported in.
    const id = setTimeout(() => {
      void SplashScreen.hideAsync().catch(() => undefined);
      go({ kind: 'done' });
    }, FALLBACK_MS);
    return () => clearTimeout(id);
  }, [phase.kind, go]);

  useEffect(() => {
    // The hand-off starts only once the native launch screen has given way to the overlay.
    if (!shown || (phase.kind !== 'landing' && phase.kind !== 'fading')) return;
    const run = Animated.timing(progress, {
      toValue: 1,
      duration: reducedMotion ? 120 : phase.kind === 'landing' ? MORPH_MS : motion.state,
      easing: Easing.bezier(...motion.easeOut),
      useNativeDriver: true,
    });
    run.start(({ finished }) => { if (finished) go({ kind: 'done' }); });
    return () => run.stop();
  }, [shown, phase.kind, progress, reducedMotion, go]);

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setFrame({ width, height });
  }, []);

  const to = phase.kind === 'landing' && !reducedMotion ? phase.to : null;
  const cx = (frame?.width ?? 0) / 2;
  const cy = (frame?.height ?? 0) / 2;
  const scale = to ? to.width / LAUNCH_MARK_SIZE : 1;

  return (
    <View style={{ flex: 1, backgroundColor: palette.paper }}>
      <RouteStatusBar />
      <LaunchContext.Provider value={handoff}>
        {/* A font failure must not block opening the app. */}
        {ready ? <Routes /> : null}
      </LaunchContext.Provider>
      {phase.kind !== 'done' ? (
        <View
          ref={overlay}
          pointerEvents={phase.kind === 'holding' ? 'auto' : 'none'}
          importantForAccessibility="no-hide-descendants"
          onLayout={onLayout}
          style={StyleSheet.absoluteFill}
          testID="launch-overlay"
        >
          <Animated.View
            style={[StyleSheet.absoluteFill, { backgroundColor: palette.paper, opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}
          />
          {frame ? (
          <Animated.View
            style={[
              styles.mark,
              { left: cx - LAUNCH_MARK_SIZE / 2, top: cy - LAUNCH_MARK_SIZE / 2 },
              to
                ? {
                    transform: [
                      { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, to.x + to.width / 2 - cx] }) },
                      { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, to.y + to.height / 2 - cy] }) },
                      { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, scale] }) },
                    ],
                  }
                : { opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) },
            ]}
          >
            {to ? (
              // Home's logo is the mark on its tile; the tile comes up as the mark arrives.
              <Animated.Image
                source={LOGO}
                style={[StyleSheet.absoluteFill, { borderRadius: LOGO_RADIUS / scale, opacity: progress.interpolate({ inputRange: [0, 0.45, 1], outputRange: [0, 0, 1] }) }]}
              />
            ) : null}
            <Animated.Image
              source={MARK}
              style={[styles.markImage, to ? { opacity: progress.interpolate({ inputRange: [0, 0.45, 1], outputRange: [1, 1, 0] }) } : null]}
              resizeMode="contain"
              onLoadEnd={() => setImageReady(true)}
              testID="launch-mark"
            />
          </Animated.View>
          ) : null}
        </View>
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
  mark: { position: 'absolute', width: LAUNCH_MARK_SIZE, height: LAUNCH_MARK_SIZE },
  markImage: { width: LAUNCH_MARK_SIZE, height: LAUNCH_MARK_SIZE },
});
