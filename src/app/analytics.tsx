import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { formatMinor } from '../domain/money';
import { monthLabel } from '../domain/time';
import { monthlyReports, type MonthReport } from '../engine/analytics';
import { Budget } from '../features/Budget';
import { loadLookups } from '../features/loaders';
import { categoryName } from '../features/present';
import { useLedgerQuery } from '../state/useLedgerQuery';
import { useMonth } from '../state/useMonth';
import { categoryColor } from '../theme/categoryColors';
import { useTheme } from '../theme/ThemeProvider';
import { scenic, space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { CategoryMark } from '../ui/CategoryMark';
import { MonthSwitcher } from '../ui/MonthSwitcher';
import { SectionHead } from '../ui/Rule';
import { SummaryCard } from '../ui/SummaryCard';
import { Screen, TopBar } from '../ui/Screen';
import { ErrorState, LoadingRows } from '../ui/States';
import { Tap } from '../ui/Tap';
import { Txt } from '../ui/Text';

function Trend({ reports, index, select }: { reports: MonthReport[]; index: number; select: (i: number) => void }) {
  const { look } = useTheme();
  const peak = Math.max(1, ...reports.flatMap((r) => [r.income, r.spending.totalMinor]));
  const current = reports[index]!;
  return (
    <SummaryCard
      subject="chart"
      style={styles.trend}
      heading={
        <>
          <Txt variant="label" color={scenic.text}>{monthLabel(current.period)}</Txt>
          <Txt variant="headline" color={current.net < 0 ? scenic.negative : scenic.text} numberOfLines={1} adjustsFontSizeToFit accessibilityLiveRegion="polite">
            {formatMinor(current.net)}
          </Txt>
          <Txt variant="caption" color={scenic.secondary}>Income minus spending</Txt>
        </>
      }
    >
      <View style={styles.row}>
        {reports.map(({ period, income, spending }, i) => (
          <Tap key={period.from} accessibilityRole="button" accessibilityState={{ selected: i === index }}
            accessibilityLabel={`${monthLabel(period)}, income ${formatMinor(income)}, spending ${formatMinor(spending.totalMinor)}`}
            hitSlop={0} haptics="selection" onPress={() => select(i)}
            style={[styles.column, { borderRadius: look.radius.control, backgroundColor: i === index ? scenic.glass : 'transparent' }]}>
            <View style={[styles.pair, { borderBottomColor: scenic.line }]}>
              {[income, spending.totalMinor].map((amount, k) => (
                <View key={k} style={[styles.bar, { height: amount ? Math.max(3, 96 * amount / peak) : 0, backgroundColor: k ? scenic.spending : scenic.income }]} />
              ))}
            </View>
            <Txt variant="meta" numberOfLines={1} adjustsFontSizeToFit color={scenic.text}>{monthLabel(period).slice(0, 3)}</Txt>
          </Tap>
        ))}
      </View>
      <View style={styles.row}>
        {(['Income', 'Spending'] as const).map((label, i) => (
          <View style={styles.flex} key={label}>
            <View style={styles.row}>
              <View style={[styles.dot, { backgroundColor: i ? scenic.spending : scenic.income }]} />
              <Txt variant="caption" color={scenic.secondary}>{label}</Txt>
            </View>
            <Txt variant="amountLarge" color={scenic.text} numberOfLines={1} adjustsFontSizeToFit>{formatMinor(i ? current.spending.totalMinor : current.income)}</Txt>
          </View>
        ))}
      </View>
    </SummaryCard>
  );
}

export default function AnalyticsScreen() {
  const { scheme, palette } = useTheme();
  const { month: param, accountId } = useLocalSearchParams<{ month?: string; accountId?: string }>();
  const start = Number(param);
  const month = useMonth(Number.isSafeInteger(start) && start > 0 && start < 4_200_000_000_000 ? start : undefined);
  const [index, select] = useState(5);
  const q = useLedgerQuery(async (ctx) => {
    const [reports, lookups] = await Promise.all([monthlyReports(ctx, month.period, accountId), loadLookups(ctx)]);
    return { reports, lookups };
  }, [month.period.from, accountId], `analytics:${accountId ?? 'all'}:${month.period.from}`);
  const selected = q.data?.reports[index];
  return (
    <Screen header={<TopBar title={accountId ? q.data?.lookups.accounts.get(accountId)?.name ?? 'Account analytics' : 'Analytics'} />} testID="analytics-screen">
      <View style={styles.center}>
        <Txt variant="meta" tone="inkMuted">Six months ending</Txt>
        <MonthSwitcher period={month.period} canNext={month.canNext}
          onPrev={() => { select(5); month.prev(); }} onNext={() => { select(5); month.next(); }} />
      </View>
      {q.status === 'error' ? <ErrorState message={q.error} onRetry={q.reload} /> : !selected || !q.data ? <LoadingRows rows={6} /> : (
        <>
          <Trend reports={q.data.reports} index={index} select={select} />
          <Txt variant="caption" tone="inkMuted" style={styles.note}>
            Tap a month for details. Spending includes transfer fees and deducts refunds. Transfers between your accounts are excluded.
          </Txt>
          <SectionHead title={monthLabel(selected.period)} />
          {!accountId ? <Budget key={selected.period.from} period={selected.period} spent={selected.spending.totalMinor} budget={selected.budget} /> : null}
          <SectionHead title="Spending by category" trailing={<Txt variant="caption" tone="inkSoft">{selected.spending.expenseCount} payments</Txt>} />
          <Card style={styles.block}>
            {selected.spending.byCategory.length ? selected.spending.byCategory.map(({ categoryId, amountMinor }) => {
              const fraction = amountMinor / selected.spending.totalMinor;
              return (
                <View key={categoryId} style={styles.block}>
                  <View style={styles.row}>
                    <CategoryMark categoryId={categoryId} />
                    <Txt variant="label" style={styles.flex}>{categoryName(categoryId, q.data!.lookups)}</Txt>
                    <Txt variant="meta" tone="inkMuted">{Math.round(fraction * 100)}%</Txt>
                    <Txt variant="amount">{formatMinor(amountMinor)}</Txt>
                  </View>
                  <View style={[styles.track, { backgroundColor: palette.chartTrack }]}>
                    <View style={[styles.track, { width: `${fraction * 100}%`, backgroundColor: categoryColor(categoryId, scheme) }]} />
                  </View>
                </View>
              );
            }) : <Txt tone="inkMuted">No net spending recorded for this month.</Txt>}
            {!accountId && selected.spending.byCategory.length ? (
              <Button kind="quiet" icon="stack" label="Explore money stacks" onPress={() => router.push({ pathname: '/stacks', params: { month: selected.period.from } })} />
            ) : null}
          </Card>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  trend: { marginTop: space.md },
  note: { marginTop: space.sm },
  center: { alignItems: 'center', marginTop: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  block: { gap: space.md },
  column: { flex: 1, alignItems: 'center', paddingVertical: space.sm, gap: space.sm },
  pair: { flexDirection: 'row', height: 100, gap: 3, alignItems: 'flex-end', justifyContent: 'center', width: '100%', borderBottomWidth: StyleSheet.hairlineWidth },
  bar: { width: '30%', maxWidth: 16, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  dot: { width: 9, height: 9, borderRadius: 3 },
  track: { height: 6, borderRadius: 3 },
});
