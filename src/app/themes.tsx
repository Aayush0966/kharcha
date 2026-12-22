import { StyleSheet, View } from 'react-native';

import Animated from 'react-native-reanimated';

import { surfaceTransition } from '../theme/transition';
import { useMotion } from '../theme/motion';
import type { Appearance } from '../services/manage';
import { useAppState } from '../state/AppState';
import { ACCENTS, withAccent, type AccentTheme } from '../theme/themes';
import { useTheme } from '../theme/ThemeProvider';
import { palettes, space } from '../theme/tokens';
import { Chip } from '../ui/Chip';
import { Icon } from '../ui/Icon';
import { SectionHead } from '../ui/Rule';
import { Screen, TopBar } from '../ui/Screen';
import { useSnack } from '../ui/Snackbar';
import { Tap } from '../ui/Tap';
import { Txt } from '../ui/Text';

const APPEARANCE: { value: Appearance; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** A small preview of the theme in the current mode: a hero card, a pill and a tab dot. */
function ThemeCard({ theme, selected, onPress }: { theme: AccentTheme; selected: boolean; onPress: () => void }) {
  const { mode, look, palette, reducedMotion } = useTheme();
  const blend = !reducedMotion && surfaceTransition;
  const p = withAccent(palettes[mode === 'light' ? 'day' : 'night'], theme.id, mode);
  return (
    <Tap
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${theme.name} theme`}
      haptics="selection"
      onPress={onPress}
      style={[
        styles.card,
        { backgroundColor: p.raised, borderColor: selected ? p.accent : p.rule, borderRadius: look.radius.card, borderWidth: 2 },
      ]}
      testID={`theme-${theme.id}`}
    >
      <Animated.View style={[blend, styles.hero, { backgroundColor: p.accent, borderRadius: look.radius.control }]}>
        <Animated.View style={[blend, styles.heroLine, { backgroundColor: p.onAccent, opacity: 0.7, width: '45%' }]} />
        <Animated.View style={[blend, styles.heroLine, { backgroundColor: p.onAccent, width: '70%', height: 8 }]} />
      </Animated.View>
      <View style={styles.row}>
        <Animated.View style={[blend, styles.pill, { backgroundColor: p.accent }]} />
        <Animated.View style={[blend, styles.pill, { backgroundColor: p.sunk }]} />
        <Animated.View style={[blend, styles.dot, { backgroundColor: p.navActive }]} />
      </View>
      <View style={styles.row}>
        <Txt variant="label" style={styles.flex}>
          {theme.name}
        </Txt>
        {selected ? <Icon name="check" size={18} color={palette.accent} /> : null}
      </View>
    </Tap>
  );
}

export default function ThemesScreen() {
  const motion = useMotion();
  const snack = useSnack();
  const { preference, accent } = useTheme();
  const { setAppearance, setThemeAccent } = useAppState();
  return (
    <Screen header={<TopBar title="Theme" />} testID="themes-screen">
      <SectionHead title="Mode" />
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Appearance">
        {APPEARANCE.map((a) => (
          <Chip key={a.value} label={a.label} selected={preference === a.value} onPress={() => void setAppearance(a.value).catch(() => snack('Theme could not be saved'))} testID={`appearance-${a.value}`} />
        ))}
      </View>
      <SectionHead title="Colour" />
      <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel="Colour theme">
        {ACCENTS.map((t, i) => (
          <Animated.View key={t.id} entering={motion.rise(i)} style={styles.cell}>
            <ThemeCard theme={t} selected={accent === t.id} onPress={() => void setThemeAccent(t.id).catch(() => snack('Colour could not be saved'))} />
          </Animated.View>
        ))}
      </View>
      <Txt variant="caption" tone="inkMuted" style={styles.note}>
        Colours of money stay the same in every theme: green for money in, the transfer colour for moves between your own accounts.
      </Txt>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  chips: { flexDirection: 'row', gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.md },
  cell: { width: '47%', flexGrow: 1 },
  card: { padding: space.md, gap: space.sm },
  hero: { height: 56, padding: space.sm, justifyContent: 'flex-end', gap: 5 },
  heroLine: { height: 5, borderRadius: 3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  pill: { width: 28, height: 12, borderRadius: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, marginLeft: 'auto' },
  note: { marginTop: space.lg },
});
