import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { formatMinor } from '../../domain/money';
import { monthLabel } from '../../domain/time';
import type { MonthReport } from '../../engine/analytics';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { Spot } from '../../ui/Postcard';
import { Txt } from '../../ui/Text';

export function AccountSummary({ report, accountId }: { report: MonthReport; accountId?: string }) {
  const { palette } = useTheme();
  const { period, spending, income, net } = report;
  const peak = Math.max(1, income, spending.totalMinor);
  return (
    <Card style={styles.card}>
      <View style={styles.row}>
        <View style={styles.column}>
          <Txt variant="title">{monthLabel(period)}</Txt>
          <Txt variant="caption" tone="inkSoft">{accountId ? 'This account' : 'All accounts'}</Txt>
        </View>
        <Spot subject="chart" size={58} />
      </View>
      <View style={styles.row}>
        {(['Income', 'Spending'] as const).map((label, i) => {
          const amount = i ? spending.totalMinor : income;
          return (
            <View key={label} style={styles.column}>
              <Txt variant="caption">{label}</Txt>
              <Txt variant="amountLarge" adjustsFontSizeToFit numberOfLines={1}>{formatMinor(amount)}</Txt>
              <View style={[styles.bar, { backgroundColor: palette.chartTrack }]}>
                <View style={[styles.bar, { backgroundColor: i ? palette.accent : palette.income, width: `${100 * amount / peak}%` }]} />
              </View>
            </View>
          );
        })}
      </View>
      <Txt variant="caption" tone="inkSoft">Net {formatMinor(net)} · Own transfers excluded</Txt>
      <Button kind="secondary" label="Six-month trends" forward stretch
        onPress={() => router.push({ pathname: '/analytics', params: { month: period.from, accountId } })} />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: space.md, gap: space.md },
  row: { flexDirection: 'row', gap: space.lg },
  column: { flex: 1, gap: space.sm },
  bar: { height: 5, borderRadius: 3 },
});
