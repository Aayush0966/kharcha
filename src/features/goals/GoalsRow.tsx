import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { goalPercent, goalProgress, widgetGoal } from '../../services/goals';
import { useAmountVisibility, useMoney } from '../../state/amountVisibility';
import { useLedgerQuery } from '../../state/useLedgerQuery';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { SectionHead } from '../../ui/Rule';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';

/** Home's way into savings goals: the goal the widget shows, or an invitation to set one. */
export function GoalsRow() {
  const { palette } = useTheme();
  const money = useMoney();
  const { masked } = useAmountVisibility();
  const q = useLedgerQuery(widgetGoal, [], 'home-goal');
  if (q.status !== 'ready') return null;
  const goal = q.data;
  return (
    <>
      <SectionHead title="Savings goals" trailing={<Button kind="quiet" label={goal ? 'View all' : 'Set a goal'} onPress={() => router.push(goal ? '/goals' : '/goals/edit')} testID="open-goals" />} />
      {goal ? (
        <Tap accessibilityRole="button" onPress={() => router.push(`/goals/${goal.id}`)} style={[styles.card, { backgroundColor: palette.raised, borderColor: palette.rule }]} testID="home-goal">
          <View style={styles.row}>
            <Txt variant="bodyStrong" numberOfLines={1} style={styles.flex}>{goal.name}</Txt>
            <Txt variant="bodyStrong">{masked ? '••%' : `${goalPercent(goal)}%`}</Txt>
          </View>
          {masked ? null : (
            <View style={[styles.track, { backgroundColor: palette.chartTrack }]}>
              <View style={[styles.fill, { backgroundColor: palette.accent, width: `${goalProgress(goal) * 100}%` }]} />
            </View>
          )}
          <Txt variant="caption" tone="inkSoft">{`${money(goal.savedMinor)} of ${money(goal.targetMinor, { currency: false })}`}</Txt>
        </Tap>
      ) : <Txt tone="inkMuted">Put money aside for something you want.</Txt>}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { padding: 13, gap: space.sm, borderRadius: 18, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
});
