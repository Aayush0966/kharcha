import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatMinor, minor, normalizeDigits, parseAmountToMinor, type Minor } from '../domain/money';
import { monthLabel, type Period } from '../domain/time';
import { budgetKey } from '../engine/analytics';
import { setSetting } from '../services/manage';
import { useMoney } from '../state/amountVisibility';
import { useLedgerAction } from '../state/useLedgerQuery';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Field } from '../ui/Field';
import { useSnack } from '../ui/Snackbar';
import { Txt } from '../ui/Text';

export function BudgetMeter({ spent, budget }: { spent: Minor; budget: Minor }) {
  const { palette } = useTheme();
  const money = useMoney();
  const over = spent > budget;
  return (
    <View style={styles.block}>
      <View style={[styles.track, { backgroundColor: palette.chartTrack }]}>
        <View style={[styles.fill, { backgroundColor: over ? palette.danger : palette.accent, width: `${Math.min(100, spent / budget * 100)}%` }]} />
      </View>
      <Txt variant="caption" tone={over ? 'danger' : 'inkSoft'}>
        {money(minor(Math.abs(budget - spent)))} {over ? 'over' : 'left of'} {money(budget)}
      </Txt>
    </View>
  );
}

export function Budget({ period, spent, budget }: { period: Period; spent: Minor; budget: Minor | null }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const act = useLedgerAction();
  const snack = useSnack();
  const amountText = normalizeDigits(draft ?? '').trim();
  const value = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(amountText)
    ? parseAmountToMinor(amountText) : null;
  const save = async (amount: Minor | null) => {
    setSaving(true);
    const result = await act((ctx) => setSetting(ctx, budgetKey(period), String(amount ?? 0)));
    setSaving(false);
    if (!result.ok) return snack(result.error);
    setDraft(null);
    snack(amount ? 'Budget saved' : 'Budget removed');
  };
  return (
    <Card>
      <View style={styles.row}>
        <Txt variant="bodyStrong" style={styles.flex}>Monthly budget</Txt>
        {draft === null ? (
          <Button kind="quiet" label={budget ? 'Edit' : 'Set budget'} onPress={() => setDraft(budget ? formatMinor(budget, { currency: false }) : '')} />
        ) : null}
      </View>
      {budget ? <BudgetMeter spent={spent} budget={budget} /> : null}
      {draft !== null ? (
        <>
          <Field label={`Limit for ${monthLabel(period)} (Rs)`} keyboardType="decimal-pad" value={draft} onChangeText={setDraft}
            error={draft && !value ? 'Enter a positive amount with up to two decimal places.' : null} placeholder="e.g. 25,000" />
          <Button label="Save budget" disabled={!value} busy={saving} onPress={() => value && void save(value)} />
          <View style={styles.row}>
            <Button kind="quiet" label="Cancel" disabled={saving} onPress={() => setDraft(null)} />
            {budget ? <Button kind="quiet" label="Remove budget" disabled={saving} onPress={() => void save(null)} /> : null}
          </View>
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  block: { gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap' },
  track: { height: 7, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 7, borderRadius: 4 },
});
