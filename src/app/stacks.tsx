import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { formatMinor } from '../domain/money';
import { monthLabel } from '../domain/time';
import { loadCategoryPayments, loadStacks } from '../features/loaders';
import { categoryName } from '../features/present';
import { FlatStacks } from '../features/stacks/FlatStacks';
import { MoneyStacks, type StackCameraControls } from '../features/stacks/MoneyStacks';
import { SAMPLE_STACKS } from '../features/stacks/sample';
import { SpecimenNote } from '../features/stacks/SpecimenNote';
import { useLedgerQuery } from '../state/useLedgerQuery';
import { useMonth } from '../state/useMonth';
import { categoryColor } from '../theme/categoryColors';
import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';
import { Icon, type IconName } from '../ui/Icon';
import { MonthSwitcher } from '../ui/MonthSwitcher';
import { Rule, SectionHead } from '../ui/Rule';
import { Screen, TopBar } from '../ui/Screen';
import { ErrorState, LoadingRows, SampleTag } from '../ui/States';
import { Tap } from '../ui/Tap';
import { Txt } from '../ui/Text';
import { TransactionRow } from '../ui/TransactionRow';
import { buildStackScene, type StackInput } from '../visual/stackGeometry';

function useScreenReader(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled().then(setOn).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => sub.remove();
  }, []);
  return on;
}

function ControlButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { palette, look } = useTheme();
  return (
    <Tap accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.ctrl, { borderColor: palette.rule, backgroundColor: palette.raised, borderRadius: look.radius.control }]}>
      <Icon name={icon} size={20} color={palette.ink} />
    </Tap>
  );
}

function ViewToggle({ flat, onChange }: { flat: boolean; onChange: (flat: boolean) => void }) {
  const { palette } = useTheme();
  const option = (value: boolean, label: string) => (
    <Tap
      accessibilityRole="button"
      accessibilityState={{ selected: flat === value }}
      accessibilityLabel={label === '3D' ? '3D stacks' : 'Flat list'}
      haptics="selection"
      onPress={() => onChange(value)}
      style={[styles.toggleOpt, flat === value && { backgroundColor: palette.ink }]}
      testID={`view-${label}`}
    >
      <Txt variant="label" color={flat === value ? palette.paper : palette.inkSoft}>
        {label}
      </Txt>
    </Tap>
  );
  return (
    <View style={[styles.toggle, { borderColor: palette.ruleStrong }]}>
      {option(false, '3D')}
      {option(true, '2D')}
    </View>
  );
}

export default function StacksScreen() {
  const params = useLocalSearchParams<{ month?: string }>();
  const { palette, scheme } = useTheme();
  const m = useMotion();
  const { width, height } = useWindowDimensions();
  const month = useMonth(params.month ? Number(params.month) : undefined);
  const screenReader = useScreenReader();
  const [flatChoice, setFlatChoice] = useState<boolean | null>(null);
  const flat = flatChoice ?? screenReader;
  const [selected, setSelected] = useState<string | null>(null);
  const controls = useRef<StackCameraControls | null>(null);
  const setControls = useCallback((c: StackCameraControls) => {
    controls.current = c;
  }, []);

  const q = useLedgerQuery((ctx) => loadStacks(ctx, month.period), [month.period.from]);
  const sample = q.status === 'ready' && q.data.summary.byCategory.every((c) => c.amountMinor <= 0);
  const inputs: StackInput[] = useMemo(() => {
    if (q.data === null) return [];
    return sample ? [...SAMPLE_STACKS] : q.data.summary.byCategory.filter((c) => c.amountMinor > 0);
  }, [q.data, sample]);
  const scene = useMemo(() => buildStackScene(inputs), [inputs]);
  const names = useMemo(() => {
    const out: Record<string, string> = {};
    for (const s of scene.stacks) out[s.categoryId] = q.data ? categoryName(s.categoryId, q.data.lookups) : s.categoryId;
    return out;
  }, [scene, q.data]);
  const colors = useMemo(() => {
    const out: Record<string, string> = {};
    for (const s of scene.stacks) out[s.categoryId] = categoryColor(s.categoryId, scheme);
    return out;
  }, [scene, scheme]);


  const drill = useLedgerQuery(
    (ctx) => (selected && !sample ? loadCategoryPayments(ctx, month.period, selected) : Promise.resolve([])),
    [selected, sample, month.period.from],
  );

  const canvasH = Math.min(Math.round(height * 0.44), 420);
  const denomRupees = scene.denominationMinor / 100;
  const largest = scene.stacks[0];
  const a11ySummary = scene.stacks.length
    ? `${sample ? 'Sample data. ' : ''}${scene.stacks.length} stacks of Rs ${denomRupees} notes. Largest: ${names[largest!.categoryId]}, ${formatMinor(largest!.amountMinor)}.`
    : 'No stacks';
  const selectedStack = scene.stacks.find((s) => s.categoryId === selected) ?? null;

  return (
    <Screen
      scroll={false}
      padded={false}
      testID="stacks-screen"
      header={<TopBar title="Money stacks" trailing={<ViewToggle flat={flat} onChange={setFlatChoice} />} />}
    >
      <View style={styles.monthRow}>
        <MonthSwitcher
          period={month.period}
          onPrev={() => {
            setSelected(null);
            month.prev();
          }}
          onNext={() => {
            setSelected(null);
            month.next();
          }}
          canNext={month.canNext}
        />
      </View>
      {q.status === 'error' ? (
        <View style={styles.pad}>
          <ErrorState message={q.error} onRetry={q.reload} />
        </View>
      ) : q.status === 'loading' ? (
        <View style={styles.pad}>
          <LoadingRows />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} scrollEnabled>
          {sample ? (
            <View style={[styles.pad, styles.sampleNote]}>
              <SampleTag />
              <Txt variant="caption" tone="inkSoft">
                No spending recorded for {monthLabel(month.period)}. This preview shows how Rs 5,000 stands beside Rs 800 at the same note scale.
              </Txt>
            </View>
          ) : null}
          {!flat ? (
            <View>
              <MoneyStacks
                scene={scene}
                colors={colors}
                width={width}
                height={canvasH}
                selectedId={selected}
                onSelect={sample ? () => undefined : setSelected}
                controlsRef={setControls}
                accessibilityLabel={a11ySummary}
              />
              <View style={styles.controls}>
                <ControlButton icon="prev" label="Rotate left" onPress={() => controls.current?.rotateBy(-Math.PI / 4)} />
                <ControlButton icon="rotate" label="Reset view" onPress={() => controls.current?.reset()} />
                <ControlButton icon="next" label="Rotate right" onPress={() => controls.current?.rotateBy(Math.PI / 4)} />
                <View style={styles.flex} />
                <ControlButton icon="minus" label="Zoom out" onPress={() => controls.current?.zoomBy(1 / 1.25)} />
                <ControlButton icon="plus" label="Zoom in" onPress={() => controls.current?.zoomBy(1.25)} />
              </View>
            </View>
          ) : null}

          <View style={styles.pad}>
            <View style={styles.legend}>
              <SpecimenNote rupees={denomRupees} color={palette.inkSoft} width={104} />
              <View style={styles.flex}>
                <Txt variant="caption" tone="inkSoft">
                  Every stack is built from the same Rs {denomRupees.toLocaleString('en-IN')} specimen note
                  {scene.notesPerBand > 1 ? '; each line marks ten notes' : '; each line marks one note'}. Height is exactly
                  proportional to the amount.
                </Txt>
              </View>
            </View>
            <SectionHead title={flat ? 'Categories' : 'Tap a stack or a row'} />
            <FlatStacks
              scene={scene}
              names={names}
              colors={colors}
              selectedId={selected}
              onSelect={setSelected}
              interactive={!sample}
            />
            {selectedStack && !sample ? (
              <Animated.View entering={m.enter} layout={m.listLayout}>
                <SectionHead
                  title={names[selectedStack.categoryId] ?? ''}
                  trailing={<Txt variant="amount">{formatMinor(selectedStack.amountMinor)}</Txt>}
                />
                {drill.status === 'ready' && q.data ? (
                  drill.data.length ? (
                    drill.data.map((tx) => (
                      <View key={tx.id}>
                        <TransactionRow tx={tx} lookups={q.data!.lookups} now={month.now} />
                        <Rule />
                      </View>
                    ))
                  ) : (
                    <Txt variant="body" tone="inkSoft">
                      {selectedStack.categoryId === 'fees_charges'
                        ? 'This stack is fees charged on transfers between your accounts.'
                        : 'No individual payments to show for this month.'}
                    </Txt>
                  )
                ) : (
                  <LoadingRows rows={2} />
                )}
                {selectedStack.categoryId === 'fees_charges' && q.data.summary.transferFeesMinor > 0 ? (
                  <Txt variant="caption" tone="inkMuted" style={styles.note}>
                    Includes {formatMinor(q.data.summary.transferFeesMinor)} in transfer fees between your own accounts.
                  </Txt>
                ) : null}
              </Animated.View>
            ) : null}
          </View>
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { paddingHorizontal: space.xl },
  scroll: { paddingBottom: space.xxxl },
  monthRow: { alignItems: 'center', paddingBottom: space.xs },
  sampleNote: { gap: space.sm, paddingBottom: space.sm },
  controls: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.xl, marginTop: -space.sm },
  ctrl: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  legend: { flexDirection: 'row', gap: space.lg, alignItems: 'center', marginTop: space.xl },
  toggle: { flexDirection: 'row', borderWidth: 1, borderRadius: radius.pill, overflow: 'hidden', marginRight: space.sm },
  toggleOpt: { minHeight: 36, paddingHorizontal: space.md, justifyContent: 'center' },
  note: { marginTop: space.sm },
});
