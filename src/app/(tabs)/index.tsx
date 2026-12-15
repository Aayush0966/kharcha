import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { formatMinor } from '../../domain/money';
import { monthLabel } from '../../domain/time';
import { loadCategoryPayments, loadOverview, type Lookups } from '../../features/loaders';
import { BudgetMeter } from '../../features/Budget';
import { accountLabel, categoryName } from '../../features/present';
import { SmsStatusLine } from '../../features/sms/SmsStatusLine';
import { HomeStacks } from '../../features/stacks/HomeStacks';
import { useLedgerQuery } from '../../state/useLedgerQuery';
import { useMonth } from '../../state/useMonth';
import { categoryColor } from '../../theme/categoryColors';
import { useMotion } from '../../theme/motion';
import { useTheme } from '../../theme/ThemeProvider';
import { scenic, space } from '../../theme/tokens';
import { AnimatedAmount } from '../../ui/AnimatedAmount';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { CategoryMark } from '../../ui/CategoryMark';
import { Spot } from '../../ui/Postcard';
import { Icon } from '../../ui/Icon';
import { MonthSwitcher } from '../../ui/MonthSwitcher';
import { Rule, SectionHead } from '../../ui/Rule';
import { SummaryPage } from '../../ui/SummaryPage';
import { ErrorState, LoadingRows } from '../../ui/States';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';
import { WalletPrint } from '../../ui/WalletPrint';
import { TransactionRow } from '../../ui/TransactionRow';

const MONTH_ONLY = (label: string) => label.split(' ')[0];

function CategoryLine({
  categoryId,
  name,
  amount,
  share,
  expanded,
  onToggle,
  period,
  now,
  lookups,
}: {
  lookups: Lookups;
  categoryId: string;
  name: string;
  amount: string;
  share: number;
  expanded: boolean;
  onToggle: () => void;
  period: { from: number; to: number };
  now: number;
}) {
  const { palette, scheme } = useTheme();
  const m = useMotion();
  const turn = useSharedValue(expanded ? 1 : 0);
  useEffect(() => {
    turn.set(withTiming(expanded ? 1 : 0, m.state));
  }, [expanded, turn, m.state]);
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.get() * 90}deg` }] }));
  const payments = useLedgerQuery(
    async (ctx) => (expanded ? (await loadCategoryPayments(ctx, period, categoryId)).slice(0, 4) : []),
    [expanded, categoryId, period.from],
    expanded ? `category-payments:${categoryId}:${period.from}` : undefined,
  );
  return (
    <Animated.View layout={m.listLayout}>
      <Tap
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${name}, ${amount}`}
        accessibilityHint={expanded ? 'Hides payments' : 'Shows recent payments'}
        onPress={onToggle}
        pressTint
        pressScale={1}
        style={styles.catRow}
        testID={`cat-${categoryId}`}
      >
        <CategoryMark categoryId={categoryId} />
        <View style={styles.flex}>
          <View style={styles.catTop}>
            <Txt variant="body" numberOfLines={1} style={styles.flex}>
              {name}
            </Txt>
            <Txt variant="amount">{amount}</Txt>
            <Animated.View style={chevron}>
              <Icon name="chevron" size={16} color={palette.inkMuted} />
            </Animated.View>
          </View>
          <View style={[styles.shareTrack, { backgroundColor: palette.chartTrack }]}>
            <View style={[styles.shareFill, { width: `${Math.max(share * 100, 1)}%`, backgroundColor: categoryColor(categoryId, scheme) }]} />
          </View>
        </View>
      </Tap>
      {expanded ? (
        <Animated.View entering={m.enter} exiting={m.exit} style={styles.expansion}>
          {payments.status === 'ready' ? (
            payments.data.map((tx) => (
              <TransactionRow key={tx.id} tx={tx} lookups={lookups} now={now} />
            ))
          ) : (
            <LoadingRows rows={2} />
          )}
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

export default function OverviewScreen() {
  const { palette, look, scheme } = useTheme();
  const month = useMonth();
  const { width, fontScale } = useWindowDimensions();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const q = useLedgerQuery((ctx) => loadOverview(ctx, month.period), [month.period.from], `overview:${month.period.from}`);
  const cats = useMemo(() => q.data?.spending.summary.byCategory.filter((c) => c.amountMinor > 0) ?? [], [q.data]);
  const lookups = q.data?.lookups;
  const nameOf = useCallback((id: string) => (lookups ? categoryName(id, lookups) : id), [lookups]);
  const monthName = MONTH_ONLY(monthLabel(month.period));

  const header = (
    <View style={styles.header}>
      <View style={styles.flex} accessible accessibilityRole="header" accessibilityLabel={`Overview, ${monthLabel(month.period)}`}>
        <Txt variant="title" style={styles.heading}>
          Overview
        </Txt>
      </View>
      <Tap
        accessibilityRole="button"
        accessibilityLabel="Add a transaction"
        haptics="light"
        onPress={() => router.push('/add')}
        style={[styles.addBtn, { backgroundColor: palette.accent }]}
        testID="add-button"
      >
        <Icon name="plus" color={palette.onAccent} strokeWidth={2} />
      </Tap>
    </View>
  );

  if (q.status === 'error') {
    return (
      <SummaryPage header={header} summary={null}>
        <ErrorState message={q.error} onRetry={q.reload} />
      </SummaryPage>
    );
  }
  if (q.status === 'loading') {
    return (
      <SummaryPage header={header} summary={null}>
        <LoadingRows rows={5} />
      </SummaryPage>
    );
  }

  const d = q.data;
  const { summary, confirmedMinor, unconfirmedMinor, unconfirmedCount } = d.spending;
  const hasAccounts = d.lookups.accounts.size > 0;
  const maxCat = cats.reduce((mx, c) => Math.max(mx, c.amountMinor), 0);
  const shownCats = showAll ? cats : cats.slice(0, 5);
  const activeAccounts = [...d.lookups.accounts.values()].filter((a) => !a.archived);

  return (
    <SummaryPage header={header} testID="overview-screen"
      summary={
        <>
          <View style={styles.month}>
            <MonthSwitcher period={month.period} onPrev={month.prev} onNext={month.next} canNext={month.canNext} />
          </View>
          {hasAccounts && (
            <View accessible style={styles.hero}
              accessibilityLabel={`In ${monthName} you spent ${formatMinor(summary.totalMinor)}. Confirmed ${formatMinor(confirmedMinor)}, to check ${formatMinor(unconfirmedMinor)}.`}>
              <View style={styles.totalRow}>
                <View style={styles.flex}>
                  <Txt variant="label" color={scenic.secondary}>Total spent</Txt>
                  <AnimatedAmount value={summary.totalMinor} color={scenic.text} testID="month-total" />
                </View>
                {width / fontScale >= 370 && formatMinor(summary.totalMinor).length <= 10 && <WalletPrint small />}
              </View>
              {summary.totalMinor > 0 && (
                <View style={styles.progress}>
                  <View style={{ flex: Math.max(0, confirmedMinor), backgroundColor: scenic.income }} />
                  <View style={{ flex: Math.max(0, unconfirmedMinor), backgroundColor: scenic.spending }} />
                </View>
              )}
              <View style={styles.heroSplit}>
                <View style={styles.flex}>
                  <Txt variant="caption" color={scenic.income}>Confirmed</Txt>
                  <Txt variant="amountLarge" color={scenic.text} numberOfLines={1} adjustsFontSizeToFit>
                    {formatMinor(confirmedMinor)}
                  </Txt>
                </View>
                <View style={styles.heroDivider} />
                <View style={styles.flex}>
                  <Txt variant="caption" color={scenic.secondary}>To check</Txt>
                  <Txt variant="amountLarge" color={unconfirmedCount ? scenic.spending : scenic.text} numberOfLines={1} adjustsFontSizeToFit>
                    {formatMinor(unconfirmedMinor)}
                  </Txt>
                </View>
              </View>
            </View>
          )}
        </>
      }
    >
      {!hasAccounts ? (
        <View style={styles.start} testID="overview-empty">
          <Txt variant="headline">Start with one account</Txt>
          <Txt tone="inkSoft">Add the bank account, wallet or cash you spend from. Everything stays on this phone.</Txt>
          <Button label="Add an account" icon="plus" onPress={() => router.push('/account/new')} stretch />
        </View>
      ) : (
        <>
          {d.openReviewCount > 0 ? (
            <Tap
              accessibilityRole="button"
              accessibilityLabel={`${d.openReviewCount} items to review`}
              onPress={() => router.push('/review')}
              pressTint
              pressScale={1}
              style={[styles.reviewBand, { backgroundColor: palette.reviewTint, borderRadius: look.radius.control }]}
              testID="overview-review"
            >
              <Spot subject="files" size={44} />
              <Txt variant="label" tone="review" style={styles.flex}>
                {d.openReviewCount} {d.openReviewCount === 1 ? 'item needs' : 'items need'} your review
              </Txt>
              <Icon name="chevron" size={20} color={palette.review} />
            </Tap>
          ) : null}

          <Txt variant="caption" tone="inkSoft" style={styles.certainty} testID="certainty-line">
            {summary.expenseCount === 0
              ? 'No spending recorded yet this month. Transfers between your own accounts never count here.'
              : `${summary.expenseCount} payment${summary.expenseCount === 1 ? '' : 's'} in ${monthName} · Own transfers excluded`}
          </Txt>
          {d.budget ? (
            <Card style={styles.section}>
              <BudgetMeter spent={summary.totalMinor} budget={d.budget} />
            </Card>
          ) : null}
          {cats.length > 0 ? (
            <>
              <SectionHead title="Where it went" />
              <View
                style={[styles.strip, { backgroundColor: palette.chartTrack, borderRadius: look.radius.control / 2 }]}
                accessible
                accessibilityLabel={`Share of spending: ${cats
                  .slice(0, 4)
                  .map((c) => `${categoryName(c.categoryId, d.lookups)} ${Math.round((c.amountMinor / Math.max(summary.totalMinor, 1)) * 100)}%`)
                  .join(', ')}`}
                testID="composition-strip"
              >
                {cats.map((c) => (
                  <View key={c.categoryId} style={{ flex: c.amountMinor, backgroundColor: categoryColor(c.categoryId, scheme) }} />
                ))}
              </View>
            </>
          ) : null}
          {summary.offsetsMinor > 0 || summary.transferFeesMinor > 0 ? (
            <Txt variant="meta" tone="inkMuted" style={styles.sub}>
              {[
                summary.offsetsMinor > 0 ? `refunds −${formatMinor(summary.offsetsMinor)}` : null,
                summary.transferFeesMinor > 0 ? `transfer fees ${formatMinor(summary.transferFeesMinor)}` : null,
              ]
                .filter(Boolean)
                .join('  ·  ')}
            </Txt>
          ) : null}

          {cats.length > 0 ? (
            <Card>
              {shownCats.map((c) => (
                <CategoryLine
                  key={c.categoryId}
                  categoryId={c.categoryId}
                  name={categoryName(c.categoryId, d.lookups)}
                  amount={formatMinor(c.amountMinor)}
                  share={maxCat > 0 ? c.amountMinor / maxCat : 0}
                  expanded={expanded === c.categoryId}
                  onToggle={() => setExpanded((e) => (e === c.categoryId ? null : c.categoryId))}
                  period={month.period}
                  now={month.now}
                  lookups={d.lookups}
                />
              ))}
              {cats.length > 5 ? (
                <Button kind="quiet" label={showAll ? 'Show fewer' : `Show all ${cats.length}`} onPress={() => setShowAll((s) => !s)} />
              ) : null}
            </Card>
          ) : null}

          <Card style={styles.section}>
            <HomeStacks inputs={cats} names={nameOf} totalMinor={summary.totalMinor} monthFrom={month.period.from} />
          </Card>
          <SectionHead title="Accounts" />
          <Card padded={false}>
          {d.coverage.map((c) => {
            const a = d.lookups.accounts.get(c.accountId);
            return (
              <Tap
                key={c.accountId}
                accessibilityRole="button"
                onPress={() => router.push(`/account/${c.accountId}`)}
                pressTint
                pressScale={1}
                style={styles.coverRow}
              >
                <View style={styles.flex}>
                  <Txt variant="body" numberOfLines={1}>
                    {accountLabel(a, d.lookups.institutions)}
                  </Txt>
                  <Txt variant="meta" tone="inkMuted">
                    {c.transactionCount === 0
                      ? 'Nothing recorded this month'
                      : `${c.transactionCount} recorded${c.smsCount ? ` · ${c.smsCount} from messages` : ''}`}
                  </Txt>
                </View>
                {c.needsReviewCount > 0 ? (
                  <Txt variant="meta" tone="review">
                    {c.needsReviewCount} to check
                  </Txt>
                ) : null}
              </Tap>
            );
          })}
          </Card>
          {activeAccounts.length > 0 ? (
            <SmsStatusLine
              smsCount={d.coverage.reduce((n, c) => n + c.smsCount, 0)}
              manualOnly={d.coverage.every((c) => c.smsCount === 0)}
            />
          ) : null}

          <SectionHead
            title="Recent"
            trailing={<Button kind="quiet" label="All activity" onPress={() => router.push('/activity')} haptics="none" />}
          />
          {d.recent.length === 0 ? (
            <Txt variant="body" tone="inkSoft">
              Nothing recorded in {monthName}.
            </Txt>
          ) : (
            <Card padded={false} style={styles.listCard}>
              {d.recent.map((tx, i) => (
                <View key={tx.id}>
                  {i > 0 ? <Rule /> : null}
                  <TransactionRow tx={tx} lookups={d.lookups} now={month.now} enterIndex={i} />
                </View>
              ))}
            </Card>
          )}
        </>
      )}
    </SummaryPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  start: { paddingTop: space.xl, gap: space.md },
  month: { alignItems: 'center', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.xl, paddingRight: space.lg, minHeight: 64 },
  heading: { fontSize: 30, lineHeight: 38 },
  addBtn: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  hero: { marginTop: space.md, gap: space.sm, backgroundColor: scenic.shade, padding: space.lg, borderRadius: 22 },
  totalRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  progress: { flexDirection: 'row', height: 7, borderRadius: 4, overflow: 'hidden', gap: 2 },
  heroSplit: { marginTop: space.sm, flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingTop: 0 },
  heroDivider: { backgroundColor: scenic.line, width: StyleSheet.hairlineWidth, alignSelf: 'stretch' },
  strip: { flexDirection: 'row', height: 8, marginBottom: space.md, overflow: 'hidden', gap: 2 },
  section: { marginTop: space.lg },
  listCard: { paddingHorizontal: space.lg },
  certainty: { marginTop: space.md },
  sub: { marginTop: space.sm },
  reviewBand: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.xl, paddingHorizontal: space.lg },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  catTop: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
  shareTrack: { height: 3, marginTop: 6 },
  shareFill: { height: 3 },
  expansion: { paddingLeft: space.xxl, paddingBottom: space.sm },
  coverRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm, paddingHorizontal: space.lg },
});
