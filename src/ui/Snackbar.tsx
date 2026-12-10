import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../theme/ThemeProvider';
import { elevation, space } from '../theme/tokens';
import { Tap } from './Tap';
import { Txt } from './Text';

interface Snack {
  id: number;
  message: string;
  action?: { label: string; onPress: () => void };
}

const SnackContext = createContext<(message: string, action?: Snack['action']) => void>(() => undefined);

export function useSnack() {
  return useContext(SnackContext);
}

/** Transient feedback (Material snackbar): one at a time, 4s, optional undo-style action. */
export function SnackbarProvider({ children }: { children: ReactNode }) {
  const { palette, reducedMotion, look } = useTheme();
  const insets = useSafeAreaInsets();
  const [snack, setSnack] = useState<Snack | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  const show = useCallback((message: string, action?: Snack['action']) => {
    seq.current += 1;
    setSnack({ id: seq.current, message, action });
    AccessibilityInfo.announceForAccessibility(message);
  }, []);

  useEffect(() => {
    if (!snack) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSnack(null), snack.action ? 6000 : 4000);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [snack]);

  return (
    <SnackContext.Provider value={show}>
      {children}
      {snack ? (
        <Animated.View
          key={snack.id}
          entering={reducedMotion ? FadeIn.duration(120) : SlideInDown.duration(260)}
          exiting={reducedMotion ? FadeOut.duration(80) : SlideOutDown.duration(160)}
          style={[styles.wrap, { bottom: insets.bottom + 88 }]}
          pointerEvents="box-none"
        >
          <View style={[styles.snack, elevation.sheet, { backgroundColor: palette.ink, shadowColor: '#000', borderRadius: look.radius.card }]} accessibilityLiveRegion="polite">
            <Txt variant="body" color={palette.paper} style={styles.flex}>
              {snack.message}
            </Txt>
            {snack.action ? (
              <Tap
                accessibilityRole="button"
                onPress={() => {
                  snack.action?.onPress();
                  setSnack(null);
                }}
                style={styles.action}
              >
                <Txt variant="label" color={palette.paper} style={styles.underline}>
                  {snack.action.label}
                </Txt>
              </Tap>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </SnackContext.Provider>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: space.lg, right: space.lg },
  snack: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.lg, paddingRight: space.xs, minHeight: 52, gap: space.sm },
  flex: { flex: 1, paddingVertical: space.md },
  action: { justifyContent: 'center', paddingHorizontal: space.md },
  underline: { textDecorationLine: 'underline' },
});
