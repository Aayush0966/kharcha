import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated from 'react-native-reanimated';

import { formatMinor } from '../../domain/money';
import { categoryColor } from '../../theme/categoryColors';
import { useMotion } from '../../theme/motion';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { CategoryMark } from '../../ui/CategoryMark';
import { Icon } from '../../ui/Icon';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';
import { buildStackScene, type StackInput } from '../../visual/stackGeometry';
import { MoneyStacks } from './MoneyStacks';

const HEIGHT = 280;

/**
 * The Overview's money-stack scene: this month's real category totals as note
 * piles. With no spending yet it says so; it never shows made-up figures. The 3D canvas mounts a
 * frame after the page so the page's first paint never waits on it.
 */
export const HomeStacks = memo(function HomeStacks({
  inputs,
  names,
  totalMinor,
  monthFrom,
}: {
  /** Category totals above zero; empty means nothing spent yet. */
  inputs: readonly StackInput[];
  names: (categoryId: string) => string;
  totalMinor: number;
  monthFrom: number;
}) {
  const { palette, look, scheme } = useTheme();
  const m = useMotion();
  const empty = inputs.length === 0;
  const scene = useMemo(() => buildStackScene(inputs), [inputs]);
  const colors = useMemo(() => {
    const out: Record<string, string> = {};
    for (const s of scene.stacks) out[s.categoryId] = categoryColor(s.categoryId, scheme);
    return out;
  }, [scene, scheme]);
  const [width, setWidth] = useState(0);
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    // Two frames: the page commits and paints first, then the scene builds.
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => setReady(true));
    });
    return () => cancelAnimationFrame(id);
  }, []);
  // A different month or theme starts unselected.
  useEffect(() => setSelected(null), [scene]);

  const onLayout = useCallback((e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width)), []);
  const onSelect = useCallback(
    (id: string | null) => {
      if (id !== selected) Haptics.selectionAsync().catch(() => undefined);
      setSelected(id);
    },
    [selected],
  );
  const openStacks = useCallback(
    () => router.push({ pathname: '/stacks', params: { month: String(monthFrom) } }),
    [monthFrom],
  );

  const pick = scene.stacks.find((s) => s.categoryId === selected) ?? null;
  const total = totalMinor;
  const denom = (scene.denominationMinor / 100).toLocaleString('en-IN');
  const largest = scene.stacks[0];
  const a11y = largest
    ? `${scene.stacks.length} stacks of Rs ${denom} notes. Largest: ${names(largest.categoryId)}, ${formatMinor(largest.amountMinor)}.`
    : 'No stacks';

  return (
    <View style={styles.wrap} testID="home-stacks">
      <View style={styles.head}>
        <Txt variant="meta" tone="inkMuted">
          {empty ? 'YOUR SPENDING, AS NOTE STACKS' : `ONE STACK PER CATEGORY · RS ${denom} NOTES`}
        </Txt>
      </View>
      <View
        onLayout={onLayout}
        style={[styles.stage, { backgroundColor: palette.sunk, borderRadius: look.radius.card }]}
      >
        {empty ? (
          <View style={styles.emptyStage} testID="home-stacks-empty">
            <Txt variant="bodyStrong" align="center">
              Nothing spent this month yet
            </Txt>
            <Txt variant="caption" tone="inkMuted" align="center">
              Each payment you record stacks up here by category.
            </Txt>
          </View>
        ) : ready && width > 0 ? (
          <MoneyStacks
            embedded
            scene={scene}
            colors={colors}
            width={width}
            height={HEIGHT}
            selectedId={selected}
            onSelect={onSelect}
            accessibilityLabel={a11y}
          />
        ) : null}
      </View>

      {pick ? (
        <Animated.View key={pick.categoryId} entering={m.enter} style={[styles.card, { borderColor: palette.rule, backgroundColor: palette.raised, borderRadius: look.radius.card }]}>
          <CategoryMark categoryId={pick.categoryId} />
          <View style={styles.flex}>
            <Txt variant="body" numberOfLines={1}>
              {names(pick.categoryId)}
            </Txt>
            <Txt variant="meta" tone="inkMuted">
              {`${pick.noteCount.toLocaleString('en-IN')} × Rs ${denom} · ${Math.round((pick.amountMinor / Math.max(total, 1)) * 100)}%`}
            </Txt>
          </View>
          <Txt variant="amount">{formatMinor(pick.amountMinor)}</Txt>
        </Animated.View>
      ) : null}

      <Tap
        accessibilityRole="button"
        accessibilityLabel="Open money stacks"
        accessibilityHint="Full screen stacks with rotate, zoom and payments"
        onPress={openStacks}
        pressTint
        pressScale={1}
        style={styles.link}
        testID="open-stacks"
      >
        <Txt variant="label" tone="inkSoft" style={styles.flex}>
          {empty ? 'See other months' : pick ? 'Tap another stack, or open all stacks' : 'Tap a stack to inspect it'}
        </Txt>
        <Txt variant="label" color={palette.accent}>
          Open stacks
        </Txt>
        <Icon name="chevron" size={18} color={palette.accent} />
      </Tap>
    </View>
  );
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { marginTop: space.xl },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: space.sm },
  stage: { height: HEIGHT, overflow: 'hidden' },
  emptyStage: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.xs, padding: space.xl },
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.sm, padding: space.md, borderWidth: StyleSheet.hairlineWidth },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.xs, minHeight: 44, marginTop: space.xs },
});
