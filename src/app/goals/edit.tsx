import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { formatMinor, normalizeDigits, parseAmountToMinor, ZERO } from '../../domain/money';
import { formatLocalDate, parseLocalDate } from '../../domain/time';
import { deleteGoal, goalPlan, loadGoal, saveGoal, type Goal } from '../../services/goals';
import { useLedgerAction, useLedgerQuery } from '../../state/useLedgerQuery';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { GoalLake } from '../../ui/GoalLake';
import { Screen, TopBar } from '../../ui/Screen';
import { useSnack } from '../../ui/Snackbar';
import { ErrorState, LoadingRows } from '../../ui/States';
import { Txt } from '../../ui/Text';

/** New goal, or changes to the one in `id`. */
export default function EditGoalScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const q = useLedgerQuery(async (ctx) => (id ? (await loadGoal(ctx, id)).goal : null), [id], `goal-form:${id ?? 'new'}`);
  if (q.status !== 'ready') {
    return (
      <Screen header={<TopBar title={id ? 'Edit goal' : 'New goal'} />}>
        {q.status === 'error' ? <ErrorState message={q.error} onRetry={q.reload} /> : <LoadingRows />}
      </Screen>
    );
  }
  return <GoalForm goal={q.data} />;
}

function GoalForm({ goal }: { goal: Goal | null }) {
  const { palette, look } = useTheme();
  const act = useLedgerAction();
  const snack = useSnack();
  const [name, setName] = useState(goal?.name ?? '');
  const [amount, setAmount] = useState(goal ? formatMinor(goal.targetMinor, { currency: false }) : '');
  const [due, setDue] = useState(goal?.dueAt ? formatLocalDate(goal.dueAt) : '');
  const [errors, setErrors] = useState<{ name?: string; amount?: string; due?: string }>({});
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());

  const targetMinor = parseAmountToMinor(normalizeDigits(amount).trim());
  const dueAt = due.trim() === '' ? null : parseLocalDate(normalizeDigits(due));
  const plan = targetMinor && dueAt ? goalPlan({ targetMinor, savedMinor: goal?.savedMinor ?? ZERO, dueAt }, now) : null;

  const save = async () => {
    const next = {
      ...(name.trim() ? {} : { name: 'Give it a name' }),
      ...(targetMinor && targetMinor > 0 ? {} : { amount: 'Enter an amount like 30,000' }),
      ...(due.trim() === '' || dueAt !== null ? {} : { due: 'Use the form 2027-06-30' }),
    };
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setBusy(true);
    const result = await act((ctx) => saveGoal(ctx, { name, targetMinor: targetMinor!, dueAt }, goal?.id));
    setBusy(false);
    if (!result.ok) return snack(result.error);
    if (goal) router.back();
    else router.replace(`/goals/${result.value}`);
  };
  const remove = () => Alert.alert(`Delete “${goal!.name}”?`, 'Its history goes too. Your money and payments are not touched.', [
    { text: 'Keep it', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: () => void act((ctx) => deleteGoal(ctx, goal!.id)).then((r) => {
      if (r.ok) router.dismissTo('/goals');
      else snack(r.error);
    }) },
  ]);

  return (
    <Screen header={<TopBar title={goal ? 'Edit goal' : 'New goal'} />} padded={false} testID="goal-form"
      footer={<View style={styles.pad}><Button label={goal ? 'Save' : 'Create goal'} stretch busy={busy} onPress={() => void save()} testID="goal-form-save" /></View>}>
      <View style={styles.lake}><GoalLake boats={[0.02]} height={128} shore={62} /></View>
      <View style={[styles.pad, styles.form]}>
        <Field label="What are you saving for?" value={name} onChangeText={setName} maxLength={40} error={errors.name} placeholder="e.g. New phone" testID="goal-name" />
        <Field label="How much do you need? (Rs)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" mono error={errors.amount} placeholder="e.g. 30,000" testID="goal-target" />
        <Field label="By when?" value={due} onChangeText={setDue} keyboardType="numbers-and-punctuation" mono error={errors.due} placeholder="2027-06-30"
          hint="Leave it empty if there is no rush." testID="goal-due" />
        {plan?.kind === 'monthly' || plan?.kind === 'this_month' ? (
          <View style={[styles.plan, { backgroundColor: palette.accentTint, borderRadius: look.radius.control }]}>
            <Txt testID="goal-plan">
              {'That is '}
              <Txt variant="bodyStrong">{plan.kind === 'monthly' ? `${formatMinor(plan.perMonth)} a month` : formatMinor(plan.remaining)}</Txt>
              {plan.kind === 'monthly' ? ` for ${plan.months} ${plan.months === 1 ? 'month' : 'months'}.` : ' this month.'}
            </Txt>
          </View>
        ) : null}
        {goal ? <Button kind="danger" icon="trash" label="Delete goal" onPress={remove} testID="goal-delete" /> : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: space.xl },
  lake: { height: 128, overflow: 'hidden' },
  form: { paddingTop: space.lg, gap: space.xs },
  plan: { padding: space.lg, marginVertical: space.sm },
});
