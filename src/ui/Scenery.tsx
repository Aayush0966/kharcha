import { memo, type ReactNode } from 'react';
import { Image, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { ArtworkTheme, useTheme } from '../theme/ThemeProvider';
import { scenic, space } from '../theme/tokens';

export const scenes = {
  summit: require('../../assets/landscapes/summit.webp'),
  city: require('../../assets/landscapes/city.webp'),
  pokhara: require('../../assets/landscapes/pokhara.webp'),
  dawn: require('../../assets/landscapes/dawn.webp'),
  evening: require('../../assets/landscapes/evening.webp'),
  terraces: require('../../assets/landscapes/terraces.webp'),
};

export type Scene = keyof typeof scenes;

/** Frame the sun or moon in the right third of the wider paintings. */
export const Scenery = memo(function Scenery({ scene }: { scene: Scene }) {
  const wide = scene === 'dawn' || scene === 'evening' || scene === 'terraces';
  const { width, height } = useWindowDimensions();
  const offset = Math.max(0, (height * 16 / 9 - width) * 0.16);
  return (
    <View style={styles.art} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <Image source={scenes[scene]} accessible={false} resizeMode="cover" fadeDuration={0}
        style={wide && offset > 0 ? [styles.wide, { right: -offset }] : styles.portrait} />
    </View>
  );
});

const Fade = memo(function Fade({ down = false }: { down?: boolean }) {
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={down ? styles.down : styles.up}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="veil" x1="0%" y1={down ? '0%' : '100%'} x2="0%" y2={down ? '100%' : '0%'}>
            <Stop offset="0%" stopColor={scenic.shade} stopOpacity={0.74} />
            <Stop offset="100%" stopColor={scenic.shade} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#veil)" />
      </Svg>
    </View>
  );
});

export function SceneHeader({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.shade, { paddingTop: insets.top }]}>
      <Fade down />
      {children}
    </View>
  );
}

/** This gradient travels with the text so contrast holds while scrolling. */
export function SceneDetails({ children }: { children: ReactNode }) {
  return (
    <View style={styles.shade}>
      <Fade />
      {children}
    </View>
  );
}

/** Shared by the two summary tabs. Only the material below the painting
 * follows the user's light/dark preference. */
export function ScenicPage({ scene, header, summary, children, testID }: {
  scene: 'city' | 'pokhara';
  header: ReactNode;
  summary: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const { palette } = useTheme();
  const { height } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const extent = Math.max(320, Math.round(height * (scene === 'pokhara' ? 0.65 : 0.56)));
  return (
    <View style={[styles.page, { backgroundColor: palette.paper }]} testID={testID}>
      <View pointerEvents="none" style={[styles.backdrop, { height: extent + space.xl }]}>
        <Scenery scene={scene} />
      </View>
      <ArtworkTheme>
        <SceneHeader><View style={styles.bar}>{header}</View></SceneHeader>
      </ArtworkTheme>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ArtworkTheme>
          <View style={[styles.summary, { minHeight: extent + space.xl - top - 64 }]}>
            <SceneDetails>
              <View style={styles.figures}>{summary}</View>
            </SceneDetails>
          </View>
        </ArtworkTheme>
        <View style={[styles.sheet, { backgroundColor: palette.paper }]}>{children}</View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0 },
  art: { ...StyleSheet.absoluteFill, backgroundColor: scenic.shade, overflow: 'hidden', alignItems: 'flex-end' },
  portrait: { width: '100%', height: '100%' },
  wide: { width: 'auto', height: '100%', aspectRatio: 16 / 9 },
  shade: { backgroundColor: `${scenic.shade}BD` },
  down: { position: 'absolute', top: '100%', left: 0, right: 0, height: 68 },
  up: { position: 'absolute', bottom: '100%', left: 0, right: 0, height: 104 },
  content: { flexGrow: 1 },
  bar: { minHeight: 64, justifyContent: 'center' },
  summary: { justifyContent: 'flex-end' },
  figures: { paddingHorizontal: space.xl, paddingBottom: space.xxxl },
  sheet: { flexGrow: 1, marginTop: -space.xl, paddingHorizontal: space.xl, paddingBottom: space.xxxl, borderTopLeftRadius: space.xl, borderTopRightRadius: space.xl },
});
