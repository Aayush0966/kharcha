import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { formatMinor } from '../../domain/money';
import { monthLabel } from '../../domain/time';
import type { MonthReport } from '../../engine/analytics';
import { useTheme } from '../../theme/ThemeProvider';
import { scenic, space } from '../../theme/tokens';
import { Icon } from '../../ui/Icon';
import { ScenicCard } from '../../ui/ScenicCard';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';

export function AccountSummary({ report, accountId }: { report: MonthReport; accountId?: string }) {
  const { look } = useTheme();
  const { period, spending, income, net } = report;
  const peak = Math.max(1, income, spending.totalMinor);
  const heading = (
    <>
      <Txt variant="label" color={scenic.text}>Net in {monthLabel(period)}</Txt>
      <Txt variant={accountId ? 'headline' : 'display'} color={net < 0 ? scenic.negative : scenic.text} numberOfLines={1} adjustsFontSizeToFit>
        {formatMinor(net)}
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
              <Txt variant="amountLarge" color={scenic.text} adjustsFontSizeToFit numberOfLines={1}>{formatMinor(amount)}</Txt>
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
  return accountId ? (
    <ScenicCard scene="evening" style={styles.card} heading={heading}>{details}</ScenicCard>
  ) : (
    <View style={styles.panel}>
      <View style={styles.heading}>{heading}</View>
      {details}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space.md },
  heading: { gap: space.xs },
  card: { marginTop: space.md },
  row: { flexDirection: 'row', gap: space.lg },
  column: { flex: 1, gap: space.xs },
  bar: { height: 5, borderRadius: 3, backgroundColor: scenic.glass },
  trends: { flexDirection: 'row', alignItems: 'center', padding: space.md, gap: space.sm, backgroundColor: scenic.glass, borderWidth: StyleSheet.hairlineWidth, borderColor: scenic.line },
  link: { flex: 1 },
});
