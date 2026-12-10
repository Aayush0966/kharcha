import { memo, useCallback, useEffect, useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { CATEGORY } from '../domain/categories';
import type { Appearance } from '../services/manage';
import { useAppState } from '../state/AppState';
import { categoryColor } from '../theme/categoryColors';
import { fontFor } from '../theme/fonts';
import { useMotion } from '../theme/motion';
import { FAMILIES, VARIANT_NAME, type FamilyId, type Mode, type ThemeFamily } from '../theme/themes';
import { ThemeScope, useTheme } from '../theme/ThemeProvider';
import { palettes, space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { Icon } from '../ui/Icon';
import { SectionHead } from '../ui/Rule';
import { Screen, TopBar } from '../ui/Screen';
import { Tap } from '../ui/Tap';
import { Txt } from '../ui/Text';

const MODES: { value: Appearance; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

/** Three-way switch with a thumb that slides on a spring. */
function ModeControl({ value, onChange }: { value: Appearance; onChange: (v: Appearance) => void }) {
  const { palette, look } = useTheme();
  const m = useMotion();
  const [segW, setSegW] = useState(0);
  const index = MODES.findIndex((x) => x.value === value);
  const x = useSharedValue(0);
  useEffect(() => {
    x.set(withSpring(index * segW, m.snappy));
  }, [index, segW, x, m.snappy]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Light or dark"
      onLayout={(e: LayoutChangeEvent) => setSegW((e.nativeEvent.layout.width - 4) / MODES.length)}
      style={[styles.segment, { borderColor: palette.ruleStrong, borderRadius: look.radius.control + 2, backgroundColor: palette.raised }]}
    >
      {segW > 0 ? (
        <Animated.View style={[styles.thumb, { width: segW, backgroundColor: palette.ink, borderRadius: look.radius.control }, thumb]} />
      ) : null}
      {MODES.map((o) => {
        const selected = o.value === value;
        return (
          <Tap
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            haptics="selection"
            onPress={() => onChange(o.value)}
            pressScale={0.96}
            style={styles.segOption}
            testID={`mode-${o.value}`}
          >
            <Txt variant="label" color={selected ? palette.paper : palette.inkSoft}>
              {o.label}
            </Txt>
          </Tap>
        );
      })}
    </View>
  );
}

const TABS = ['overview', 'activity', 'accounts', 'review', 'settings'] as const;
const SAMPLE_CATS: [string, string, number][] = [
  [CATEGORY.groceries, 'Groceries', 1],
  [CATEGORY.food, 'Food & dining', 0.62],
  [CATEGORY.transport, 'Transport', 0.34],
];

/** A strapped bundle and coins built from plain views: the illustration's look without SVG mount cost. */
function MiniBundle() {
  const { palette } = useTheme();
  const note = { backgroundColor: palette.artFill, borderColor: palette.artLine };
  return (
    <View style={styles.bundle} accessible={false}>
      <View style={[styles.shadow, { backgroundColor: palette.artShadow }]} />
      <View style={[styles.bill, note, styles.noteBack]} />
      <View style={[styles.bill, note]}>
        <View style={[styles.strap, { backgroundColor: palette.artAccent }]} />
        <View style={[styles.medal, { backgroundColor: palette.artPaper, borderColor: palette.artLine }]} />
      </View>
      <View style={styles.coins}>
        {[0, 1, 2].map((i) => (
          <View key={i} style={[styles.coin, { backgroundColor: palette.artMetal, borderColor: palette.artLine }]} />
        ))}
      </View>
    </View>
  );
}

/**
 * A miniature screen drawn by the real text components inside the previewed
 * theme. Plain views only (no SVG), and it updates in place when the family
 * changes instead of remounting.
 */
const MiniScreen = memo(function MiniScreen({ width }: { width: number }) {
  const { palette, look, scheme } = useTheme();
  return (
    <View style={[styles.mini, { width, backgroundColor: palette.paper, borderColor: palette.rule, borderRadius: look.radius.card }]}>
      <View style={styles.miniBody}>
        <Txt variant="meta" tone="inkMuted" numberOfLines={1}>
          {VARIANT_NAME[scheme].toUpperCase()}
        </Txt>
        <Txt variant="caption" tone="inkSoft">
          This month you spent
        </Txt>
        <Txt variant="title" numberOfLines={1}>
          Rs 18,240
        </Txt>
        <View style={styles.miniCats}>
          {SAMPLE_CATS.map(([id, name, share]) => (
            <View key={id} style={styles.miniCat}>
              <View style={[styles.miniMark, { backgroundColor: categoryColor(id, scheme), borderRadius: look.radius.control / 4 }]} />
              <View style={styles.flex}>
                <Txt variant="meta" numberOfLines={1}>
                  {name}
                </Txt>
                <View style={[styles.miniTrack, { backgroundColor: palette.chartTrack }]}>
                  <View style={[styles.miniTrack, { width: `${share * 100}%`, backgroundColor: categoryColor(id, scheme) }]} />
                </View>
              </View>
            </View>
          ))}
        </View>
        <MiniBundle />
        <View style={[styles.miniButton, { backgroundColor: palette.accent, borderRadius: look.radius.control }]}>
          <Txt variant="meta" color={palette.onAccent}>
            Add a payment
          </Txt>
        </View>
      </View>
      <View style={[styles.miniTabs, { backgroundColor: palette.navBar, borderTopColor: palette.rule }]}>
        {TABS.map((t, i) => (
          <View key={t} style={styles.miniTab}>
            {i === 0 ? <View style={[styles.miniIndicator, { backgroundColor: palette.navIndicator }]} /> : null}
            <View style={[styles.miniGlyph, { backgroundColor: i === 0 ? palette.navActive : palette.navInactive }]} />
          </View>
        ))}
      </View>
    </View>
  );
});

const Swatches = memo(function Swatches({ f }: { f: ThemeFamily }) {
  const { palette } = useTheme();
  const roles = ['paper', 'ink', 'accent', 'artFill'] as const;
  return (
    <View style={styles.swatches} accessible={false}>
      {[f.light, f.dark].map((v) => (
        <View key={v} style={[styles.swatchGroup, { borderColor: palette.rule }]}>
          {roles.map((r) => (
            <View key={r} style={[styles.swatch, { backgroundColor: palettes[v][r] }]} />
          ))}
        </View>
      ))}
    </View>
  );
});

const FamilyRow = memo(function FamilyRow({
  f,
  previewing,
  applied,
  onPreview,
}: {
  f: ThemeFamily;
  previewing: boolean;
  applied: boolean;
  onPreview: (id: FamilyId) => void;
}) {
  const { palette, look } = useTheme();
  return (
    <Tap
      accessibilityRole="radio"
      accessibilityState={{ checked: previewing }}
      accessibilityLabel={`${f.name}${applied ? ', in use' : ''}. ${f.blurb}`}
      accessibilityHint="Shows a preview above"
      haptics="selection"
      onPress={() => onPreview(f.id)}
      pressScale={0.98}
      style={[
        styles.family,
        {
          borderColor: previewing ? palette.ink : palette.rule,
          backgroundColor: previewing ? palette.selected : palette.raised,
          borderRadius: look.radius.card,
        },
      ]}
      testID={`theme-${f.id}`}
    >
      <View style={styles.familyHead}>
        <Txt variant="title" style={{ fontFamily: fontFor(f.look.face === 'sans' ? 'ui' : 'display', f.look.face === 'sans' ? 'bold' : 'semibold') }}>
          {f.name}
        </Txt>
        <View style={styles.flex} />
        {applied ? (
          <View style={styles.inUse}>
            <Icon name="check" size={18} color={palette.accent} />
            <Txt variant="meta" tone="accent">
              In use
            </Txt>
          </View>
        ) : null}
      </View>
      <Txt variant="caption" tone="inkSoft">
        {f.blurb}
      </Txt>
      <Swatches f={f} />
      <Txt variant="meta" tone="inkMuted">
        {`${VARIANT_NAME[f.light]} · ${VARIANT_NAME[f.dark]}`}
      </Txt>
    </Tap>
  );
});

/** Theme families and light/dark. Tapping a family previews it; applying is one more tap. */
export default function ThemesScreen() {
  const { family: applied, preference } = useTheme();
  const { setThemeFamily, setAppearance } = useAppState();
  const { width } = useWindowDimensions();
  const [preview, setPreview] = useState<FamilyId>(applied);
  const pending = FAMILIES.find((f) => f.id === preview)!;
  const miniW = Math.floor((width - space.xl * 2 - space.md) / 2);
  const modes: Mode[] = ['light', 'dark'];
  const onPreview = useCallback((id: FamilyId) => setPreview(id), []);

  return (
    <Screen
      header={<TopBar title="Themes" />}
      testID="themes-screen"
      footer={
        preview !== applied ? (
          <View style={styles.footer}>
            <Button label={`Use ${pending.name}`} icon="check" haptics="confirm" onPress={() => void setThemeFamily(preview)} stretch testID="apply-theme" />
          </View>
        ) : undefined
      }
    >
      <SectionHead title="Light or dark" />
      <ModeControl value={preference} onChange={(v) => void setAppearance(v)} />
      <Txt variant="caption" tone="inkMuted" style={styles.note}>
        System follows your phone: the light variant by day, the dark one at night.
      </Txt>

      <SectionHead title={`Preview: ${pending.name}`} />
      <View style={styles.previews} accessible accessibilityLabel={`Preview of ${VARIANT_NAME[pending.light]} and ${VARIANT_NAME[pending.dark]}, with sample figures.`}>
        {modes.map((mode) => (
          <ThemeScope key={mode} family={preview} mode={mode}>
            <MiniScreen width={miniW} />
          </ThemeScope>
        ))}
      </View>
      <Txt variant="caption" tone="inkMuted" style={styles.note}>
        Sample figures, for the preview only.
      </Txt>

      <SectionHead title="Families" />
      <View style={styles.list} accessibilityRole="radiogroup">
        {FAMILIES.map((f) => (
          <FamilyRow key={f.id} f={f} previewing={f.id === preview} applied={f.id === applied} onPreview={onPreview} />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  note: { marginTop: space.sm },
  segment: { flexDirection: 'row', borderWidth: 1, padding: 2 },
  thumb: { position: 'absolute', top: 2, bottom: 2, left: 2 },
  segOption: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44 },
  previews: { flexDirection: 'row', gap: space.md },
  mini: { borderWidth: 1, overflow: 'hidden' },
  miniBody: { padding: space.md, gap: 4 },
  miniCats: { gap: 6, marginTop: space.xs },
  miniCat: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  miniTrack: { height: 3, marginTop: 2 },
  miniMark: { width: 12, height: 9 },
  miniGlyph: { width: 14, height: 3, borderRadius: 1.5, marginTop: 4 },
  bundle: { height: 58, marginTop: space.sm, justifyContent: 'center' },
  shadow: { position: 'absolute', left: 8, right: 30, bottom: 2, height: 5, borderRadius: 3, opacity: 0.12 },
  bill: { position: 'absolute', left: 6, width: '64%', height: 32, top: 12, borderWidth: 1, borderRadius: 2, flexDirection: 'row', alignItems: 'center', overflow: 'hidden' },
  noteBack: { top: 7, left: 9 },
  strap: { width: 8, height: '100%', marginLeft: '30%' },
  medal: { width: 14, height: 14, borderRadius: 7, borderWidth: 1, marginLeft: 'auto', marginRight: 6 },
  coins: { position: 'absolute', right: 6, bottom: 6, gap: 1 },
  coin: { width: 22, height: 7, borderRadius: 3.5, borderWidth: 0.8 },
  miniButton: { alignItems: 'center', paddingVertical: 6, marginTop: space.xs },
  miniTabs: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 6 },
  miniTab: { flex: 1, alignItems: 'center', paddingTop: 3 },
  miniIndicator: { position: 'absolute', top: -6, width: 14, height: 2 },
  list: { gap: space.md },
  family: { borderWidth: 1, padding: space.lg, gap: space.sm },
  familyHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  inUse: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  swatches: { flexDirection: 'row', gap: space.sm },
  swatchGroup: { flexDirection: 'row', borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  swatch: { width: 22, height: 22 },
  footer: { paddingHorizontal: space.xl, paddingTop: space.sm },
});
