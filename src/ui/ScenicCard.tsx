import { memo, type ReactNode } from 'react';
import { Image, StyleSheet, View, type ViewProps } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '../theme/ThemeProvider';
import { scenic, space } from '../theme/tokens';

const scenes = {
  dawn: require('../../assets/landscapes/dawn.webp'),
  evening: require('../../assets/landscapes/evening.webp'),
  terraces: require('../../assets/landscapes/terraces.webp'),
};

type Scene = keyof typeof scenes;

// Keep the focal point clear on the right, even when a new month is selected.
const Landscape = memo(function Landscape({ scene }: { scene: Scene }) {
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      <Image source={scenes[scene]} fadeDuration={0} resizeMode="cover" style={styles.art} accessible={false} />
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="shade" x1="0%" y1="0%" x2="100%" y2="0%">
            <Stop offset="0%" stopColor={scenic.shade} stopOpacity={0.68} />
            <Stop offset="60%" stopColor={scenic.shade} stopOpacity={0.64} />
            <Stop offset="76%" stopColor={scenic.shade} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#shade)" />
      </Svg>
    </View>
  );
});

/** The lower shade follows the figures, independent of font scaling or chart height. */
export function ScenicCard({ scene, heading, children, style, ...props }: ViewProps & { scene: Scene; heading: ReactNode }) {
  const { look } = useTheme();
  return (
    <View {...props} style={[styles.card, { borderRadius: look.radius.card }, style]}>
      <Landscape scene={scene} />
      <View style={styles.heading}>{heading}</View>
      {children != null && (
        <View style={styles.details}>
          <View style={styles.fade} pointerEvents="none" importantForAccessibility="no-hide-descendants">
            <Svg width="100%" height="100%">
              <Defs>
                <LinearGradient id="fade" x1="0%" x2="0%" y1="0%" y2="100%">
                  <Stop offset="0%" stopColor={scenic.shade} stopOpacity={0} />
                  <Stop offset="100%" stopColor={scenic.shade} stopOpacity={0.8} />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#fade)" />
            </Svg>
          </View>
          {children}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: scenic.shade, overflow: 'hidden' },
  art: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  heading: { width: '60%', paddingLeft: space.lg, paddingVertical: space.xl, minHeight: 132, gap: space.xs },
  details: { backgroundColor: `${scenic.shade}CC`, paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md },
  fade: { position: 'absolute', left: 0, right: 0, top: -space.xxl, height: space.xxl },
});
