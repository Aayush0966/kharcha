import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { monthLabel } from '../../domain/time';
import type { MonthReport } from '../../engine/analytics';
import { useMoney } from '../../state/amountVisibility';
import { useTheme } from '../../theme/ThemeProvider';
import { scenic, space } from '../../theme/tokens';
import { Icon } from '../../ui/Icon';
import { SummaryCard } from '../../ui/SummaryCard';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';

export function AccountSummary({ report, accountId }: { report: MonthReport; accountId?: string }) {
  const { look } = useTheme();
  const money = useMoney();
  const { period, spending, income, net } = report;
  const peak = Math.max(1, income, spending.totalMinor);
  const heading = (
    <>
      <Txt variant="label" color={scenic.text}>Net in {monthLabel(period)}</Txt>
      <Txt variant={accountId ? 'headline' : 'display'} color={net < 0 ? scenic.negative : scenic.text} numberOfLines={1} adjustsFontSizeToFit>
        {money(net)}
      </Txt>
      <Txt variant="caption" color={scenic.secondary}>{accountId ? 'This account' : 'All accounts'}</Txt>
    </>
  );
  const details = (
    <>
      <View style={styles.row}>
        {(['Income', 'Spending'] as const).map((label, i) => {
          const amount = i ? spending.totalMinor : income;
          return (
            <View key={label} style={styles.column}>
              <Txt variant="caption" color={scenic.secondary}>{label}</Txt>
              <Txt variant="amountLarge" color={scenic.text} adjustsFontSizeToFit numberOfLines={1}>{money(amount)}</Txt>
              <View style={styles.bar}>
                <View style={[styles.bar, { backgroundColor: i ? scenic.spending : scenic.income, width: `${100 * amount / peak}%` }]} />
              </View>
            </View>
          );
        })}
      </View>
      <Txt variant="meta" color={scenic.secondary}>Transfers between your accounts are excluded.</Txt>
      <Tap style={[styles.trends, { borderRadius: look.radius.control }]} accessibilityRole="button" haptics="light"
        onPress={() => router.push({ pathname: '/analytics', params: { month: period.from, accountId } })}>
        <Icon name="bars" color={scenic.text} size={19} />
        <Txt variant="label" color={scenic.text} style={styles.link}>Six-month trends</Txt>
        <Icon name="chevron" color={scenic.text} size={18} />
      </Tap>
    </>
  );
  return (
    <SummaryCard subject="bank" style={accountId ? styles.card : undefined} heading={heading}>{details}</SummaryCard>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: space.md },
  row: { flexDirection: 'row', gap: space.lg },
  column: { flex: 1, gap: space.xs },
  bar: { height: 5, borderRadius: 3, backgroundColor: scenic.glass },
  trends: { flexDirection: 'row', alignItems: 'center', padding: space.md, gap: space.sm, backgroundColor: scenic.glass, borderWidth: StyleSheet.hairlineWidth, borderColor: scenic.line },
  link: { flex: 1 },
});
