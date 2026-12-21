import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { sumMinor } from '../../domain/money';
import { goalDue } from '../../features/goals/plan';
import { goalPercent, goalProgress, listGoals } from '../../services/goals';
import { useAmountVisibility, useMoney } from '../../state/amountVisibility';
import { useLedgerQuery } from '../../state/useLedgerQuery';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { AmountsToggle } from '../../ui/AmountsToggle';
import { Button } from '../../ui/Button';
import { GoalLake } from '../../ui/GoalLake';
import { Rule } from '../../ui/Rule';
import { Screen, TopBar } from '../../ui/Screen';
import { ErrorState, LoadingRows } from '../../ui/States';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';

const LAKE = 250;

export default function GoalsScreen() {
  const { palette } = useTheme();
  const money = useMoney();
  const { masked } = useAmountVisibility();
  const [now] = useState(() => Date.now());
  const q = useLedgerQuery(listGoals, [], 'goals');
  const add = <Button label="New goal" icon="plus" stretch onPress={() => router.push('/goals/edit')} testID="goal-new" />;
  if (q.status !== 'ready') {
    return (
      <Screen header={<TopBar title="Savings goals" />}>
        {q.status === 'error' ? <ErrorState message={q.error} onRetry={q.reload} /> : <LoadingRows />}
      </Screen>
    );
  }
  const goals = q.data;
  return (
    <Screen header={<TopBar title="Savings goals" />} padded={false} testID="goals-screen"
      footer={<View style={styles.pad}>{add}</View>}>
      <View style={styles.lake}>
        <GoalLake boats={goals.length ? goals.slice(0, 5).map(goalProgress) : [0]} height={LAKE} shore={112} />
        <View style={[styles.pad, styles.total]}>
          {goals.length ? (
            <>
              <AmountsToggle label="Put aside so far" />
              <Txt variant="headline" adjustsFontSizeToFit numberOfLines={1}>{money(sumMinor(goals.map((g) => g.savedMinor)))}</Txt>
            </>
          ) : <Txt variant="headline">What are you saving for?</Txt>}
        </View>
      </View>
      <View style={[styles.pad, styles.list]}>
        {goals.length === 0 ? (
          <Txt tone="inkSoft" style={styles.empty}>
            Set an amount and, if you like, a date. Each goal gets a boat that crosses the lake as you put money aside.
          </Txt>
        ) : goals.map((g, i) => (
          <View key={g.id}>
            {i > 0 ? <Rule /> : null}
            <Tap accessibilityRole="button" onPress={() => router.push(`/goals/${g.id}`)} pressTint pressScale={1} style={styles.goal} testID={`goal-${g.id}`}>
              <View style={styles.row}>
                <Txt variant="bodyStrong" numberOfLines={1} style={styles.flex}>{g.name}</Txt>
                <Txt variant="bodyStrong">{masked ? '••%' : `${goalPercent(g)}%`}</Txt>
              </View>
              {masked ? null : (
                <View style={[styles.track, { backgroundColor: palette.chartTrack }]}>
                  <View style={[styles.fill, { backgroundColor: palette.accent, width: `${goalProgress(g) * 100}%` }]} />
                </View>
              )}
              <View style={styles.row}>
                <Txt variant="caption" tone="inkSoft" style={styles.flex}>{`${money(g.savedMinor)} of ${money(g.targetMinor, { currency: false })}`}</Txt>
                <Txt variant="caption" tone="inkMuted">{goalDue(g, now)}</Txt>
              </View>
            </Tap>
          </View>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { paddingHorizontal: space.xl },
  lake: { height: LAKE, overflow: 'hidden' },
  total: { paddingTop: space.sm },
  list: { paddingTop: space.sm },
  empty: { paddingTop: space.md },
  goal: { gap: space.sm, paddingVertical: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
});
