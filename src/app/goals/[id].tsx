import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';

import { formatMinor, minor, normalizeDigits, parseAmountToMinor } from '../../domain/money';
import { longDate } from '../../domain/time';
import { goalAdvice } from '../../features/goals/plan';
import { goalPercent, goalPlan, goalProgress, loadGoal, moveGoalMoney, showOnWidget } from '../../services/goals';
import { useAmountVisibility, useMoney } from '../../state/amountVisibility';
import { useLedgerAction, useLedgerQuery } from '../../state/useLedgerQuery';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { GoalLake } from '../../ui/GoalLake';
import { Rule, SectionHead } from '../../ui/Rule';
import { Screen, TopBar } from '../../ui/Screen';
import { useSnack } from '../../ui/Snackbar';
import { ErrorState, LoadingRows } from '../../ui/States';
import { Txt } from '../../ui/Text';

const LAKE = 236;

export default function GoalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { palette } = useTheme();
  const money = useMoney();
  const { masked } = useAmountVisibility();
  const act = useLedgerAction();
  const snack = useSnack();
  const q = useLedgerQuery((ctx) => loadGoal(ctx, id), [id], `goal:${id}`);
  const [now] = useState(() => Date.now());
  /** Which way money is moving while the amount is being typed. */
  const [moving, setMoving] = useState<'in' | 'out' | null>(null);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (q.status !== 'ready') {
    return (
      <Screen header={<TopBar title="Savings goal" />}>
        {q.status === 'error' ? <ErrorState message={q.error} onRetry={q.reload} /> : <LoadingRows />}
      </Screen>
    );
  }
  const { goal, entries, onWidget } = q.data;
  const plan = goalPlan(goal, now);
  const advice = goalAdvice(goal, now);

  const start = (way: 'in' | 'out') => {
    setMoving(way);
    setError(null);
    // Offer what the plan asks for; it can be changed.
    setAmount(way === 'in' && !masked && plan.kind === 'monthly' ? formatMinor(plan.perMonth, { currency: false }) : '');
  };
  const save = async () => {
    const value = parseAmountToMinor(normalizeDigits(amount).trim());
    if (value === null || value <= 0) return setError('Enter an amount like 1,250 or 1250.50');
    setBusy(true);
    const result = await act((ctx) => moveGoalMoney(ctx, id, moving === 'out' ? -value : value));
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setMoving(null);
    snack(moving === 'out' ? `Took out ${money(value)}` : `Put aside ${money(value)}`);
  };

  return (
    <Screen padded={false} testID="goal-screen"
      header={<TopBar title={goal.name} trailing={<Button kind="quiet" icon="edit" label="Edit" onPress={() => router.push({ pathname: '/goals/edit', params: { id } })} testID="goal-edit" />} />}>
      <View style={styles.lake}>
        <GoalLake boats={[masked ? 0 : goalProgress(goal)]} height={LAKE} shore={118} />
        <View style={[styles.pad, styles.row, styles.total]}>
          <View style={styles.flex}>
            <Txt variant="headline" adjustsFontSizeToFit numberOfLines={1} testID="goal-saved">{money(goal.savedMinor)}</Txt>
            <Txt variant="label" tone="inkSoft">of {money(goal.targetMinor)}</Txt>
          </View>
          <Txt variant="title">{masked ? '••%' : `${goalPercent(goal)}%`}</Txt>
        </View>
      </View>
      <View style={[styles.pad, styles.body]}>
        {masked ? null : (
          <Txt testID="goal-advice">
            {advice.before}<Txt variant="bodyStrong">{advice.bold}</Txt>{advice.after}
          </Txt>
        )}
        {moving ? (
          <View>
            <Field label={moving === 'in' ? 'How much to put aside? (Rs)' : 'How much to take out? (Rs)'} value={amount} onChangeText={setAmount}
              keyboardType="decimal-pad" autoFocus selectTextOnFocus mono error={error} placeholder="e.g. 5,000" testID="goal-amount" />
            <View style={styles.row}>
              <View style={styles.flex}><Button label={moving === 'in' ? 'Put aside' : 'Take out'} onPress={() => void save()} busy={busy} testID="goal-save" /></View>
              <Button kind="quiet" label="Cancel" onPress={() => setMoving(null)} disabled={busy} />
            </View>
          </View>
        ) : (
          <View style={styles.row}>
            <View style={styles.flex}><Button label="Put money aside" onPress={() => start('in')} testID="goal-in" /></View>
            <Button kind="secondary" label="Take out" onPress={() => start('out')} disabled={goal.savedMinor <= 0} testID="goal-out" />
          </View>
        )}
        <Txt variant="caption" tone="inkMuted">The money stays in your account. Kharcha only keeps count, so this is never spending.</Txt>
        <View style={styles.row}>
          <Txt style={styles.flex}>Show on the home screen widget</Txt>
          <Switch value={onWidget} disabled={onWidget} accessibilityLabel="Show this goal on the home screen widget"
            onValueChange={() => void act((ctx) => showOnWidget(ctx, id)).then((r) => { if (!r.ok) snack(r.error); })}
            trackColor={{ true: palette.accent, false: palette.ruleStrong }} thumbColor={palette.raised} testID="goal-on-widget" />
        </View>
        {entries.length > 0 ? (
          <View>
            <SectionHead title="History" />
            {entries.map((e, i) => (
              <View key={e.id}>
                {i > 0 ? <Rule /> : null}
                <View style={[styles.row, styles.entry]}>
                  <Txt style={styles.flex}>{longDate(e.at, now)}</Txt>
                  <Txt variant="amount">{e.amountMinor < 0 ? `Took out ${money(minor(-e.amountMinor))}` : money(e.amountMinor)}</Txt>
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { paddingHorizontal: space.xl },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  lake: { height: LAKE, overflow: 'hidden' },
  total: { paddingTop: space.sm, alignItems: 'flex-start' },
  body: { paddingTop: space.xl, gap: space.lg },
  entry: { paddingVertical: space.md },
});
