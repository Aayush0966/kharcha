import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { formatMinor } from '../../domain/money';
import { monthLabel } from '../../domain/time';
import { loadCategoryPayments, loadOverview, type Lookups } from '../../features/loaders';
import { accountLabel, categoryName } from '../../features/present';
import { SmsStatusLine } from '../../features/sms/SmsStatusLine';
import { HomeStacks } from '../../features/stacks/HomeStacks';
import { useLedgerQuery } from '../../state/useLedgerQuery';
import { useMonth } from '../../state/useMonth';
import { categoryColor } from '../../theme/categoryColors';
import { useMotion } from '../../theme/motion';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { AnimatedAmount } from '../../ui/AnimatedAmount';
import { Button } from '../../ui/Button';
import { CategoryMark } from '../../ui/CategoryMark';
import { Icon } from '../../ui/Icon';
import { MonthSwitcher } from '../../ui/MonthSwitcher';
import { Rule, SectionHead } from '../../ui/Rule';
import { Screen } from '../../ui/Screen';
import { EmptyState, ErrorState, LoadingRows } from '../../ui/States';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';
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
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const q = useLedgerQuery((ctx) => loadOverview(ctx, month.period), [month.period.from]);
  const cats = useMemo(() => q.data?.spending.summary.byCategory.filter((c) => c.amountMinor > 0) ?? [], [q.data]);
  const lookups = q.data?.lookups;
  const nameOf = useCallback((id: string) => (lookups ? categoryName(id, lookups) : id), [lookups]);
  const monthName = MONTH_ONLY(monthLabel(month.period));

  const header = (
    <View style={styles.header}>
      <View style={styles.wordmark} accessible accessibilityRole="header" accessibilityLabel="Kharcha">
        <View style={[styles.markNote, { borderColor: palette.ink, borderRadius: look.radius.control / 2 }]}>
          <View style={[styles.markStrap, { backgroundColor: palette.accent }]} />
        </View>
        <Txt variant="title">kharcha</Txt>
      </View>
      <View style={styles.flex} />
      <Tap
        accessibilityRole="button"
        accessibilityLabel="Add a transaction"
        haptics="light"
        onPress={() => router.push('/add')}
        style={[styles.addBtn, { backgroundColor: palette.accent, borderRadius: look.radius.control + 4 }]}
        testID="add-button"
      >
        <Icon name="plus" color={palette.onAccent} strokeWidth={2} />
      </Tap>
    </View>
  );

  if (q.status === 'error') {
    return (
      <Screen header={header}>
        <ErrorState message={q.error} onRetry={q.reload} />
      </Screen>
    );
  }
  if (q.status === 'loading') {
    return (
      <Screen header={header}>
        <LoadingRows rows={5} />
      </Screen>
    );
  }

  const d = q.data;
  const { summary, confirmedMinor, unconfirmedMinor, unconfirmedCount } = d.spending;
  const hasAccounts = d.lookups.accounts.size > 0;
  const maxCat = cats.reduce((mx, c) => Math.max(mx, c.amountMinor), 0);
  const shownCats = showAll ? cats : cats.slice(0, 5);
  const activeAccounts = [...d.lookups.accounts.values()].filter((a) => !a.archived);

  return (
    <Screen header={header} testID="overview-screen">
      <MonthSwitcher period={month.period} onPrev={month.prev} onNext={month.next} canNext={month.canNext} />

      {!hasAccounts ? (
        <EmptyState
          testID="overview-empty"
          art="welcome"
          title="Start with one account"
          body="Add the bank account, wallet or cash you spend from. Everything stays on this phone."
          action={{ label: 'Add an account', onPress: () => router.push('/account/new') }}
        />
      ) : null}
      {!hasAccounts ? (
        <HomeStacks inputs={cats} names={nameOf} totalMinor={summary.totalMinor} monthFrom={month.period.from} />
      ) : (
        <>
          <View style={styles.lede} accessible accessibilityLabel={`In ${monthName} you spent ${formatMinor(summary.totalMinor)}`}>
            <Txt variant="lede" tone="inkSoft">
              In {monthName} you spent
            </Txt>
            <AnimatedAmount value={summary.totalMinor} testID="month-total" />
          </View>
          <Txt variant="body" tone="inkSoft" style={styles.sub} testID="certainty-line">
            {summary.expenseCount === 0
              ? 'No spending recorded yet this month. Transfers between your own accounts never count here.'
              : unconfirmedCount > 0
                ? `${formatMinor(confirmedMinor)} is confirmed. ${formatMinor(unconfirmedMinor)} across ${unconfirmedCount} payment${unconfirmedCount === 1 ? '' : 's'} still needs a look.`
                : `All ${summary.expenseCount} payment${summary.expenseCount === 1 ? '' : 's'} confirmed. Transfers between your own accounts are left out.`}
          </Txt>
          {cats.length > 0 ? (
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
          ) : null}
          <HomeStacks inputs={cats} names={nameOf} totalMinor={summary.totalMinor} monthFrom={month.period.from} />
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

          {d.openReviewCount > 0 ? (
            <Tap
              accessibilityRole="button"
              accessibilityLabel={`${d.openReviewCount} items to review`}
              onPress={() => router.push('/review')}
              pressTint
              pressScale={1}
              style={[styles.reviewBand, { borderColor: palette.review }]}
              testID="overview-review"
            >
              <View style={[styles.reviewDot, { backgroundColor: palette.review }]} />
              <Txt variant="label" tone="review" style={styles.flex}>
                {d.openReviewCount} {d.openReviewCount === 1 ? 'item needs' : 'items need'} your review
              </Txt>
              <Icon name="chevron" size={20} color={palette.review} />
            </Tap>
          ) : null}


          {cats.length > 0 ? (
            <>
              <SectionHead title="Where it went" />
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
            </>
          ) : null}

          <SectionHead title="Accounts" />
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
            d.recent.map((tx, i) => (
              <View key={tx.id}>
                <TransactionRow tx={tx} lookups={d.lookups} now={month.now} enterIndex={i} />
                <Rule />
              </View>
            ))
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.xl, paddingRight: space.lg, minHeight: 60 },
  wordmark: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  markNote: { width: 22, height: 14, borderWidth: 1.5, alignItems: 'center', overflow: 'hidden' },
  markStrap: { width: 5, height: '100%' },
  addBtn: { width: 44, height: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  strip: { flexDirection: 'row', height: 8, marginTop: space.lg, overflow: 'hidden', gap: 2 },
  lede: { marginTop: space.lg },
  sub: { marginTop: space.sm },
  reviewBand: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginTop: space.xl, borderTopWidth: 1, borderBottomWidth: 1, paddingHorizontal: space.xs },
  reviewDot: { width: 8, height: 8, borderRadius: 4 },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  catTop: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
  shareTrack: { height: 3, marginTop: 6 },
  shareFill: { height: 3 },
  expansion: { paddingLeft: space.xxl, paddingBottom: space.sm },
  coverRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
});
