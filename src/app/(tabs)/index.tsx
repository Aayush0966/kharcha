import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { formatMinor, ZERO } from '../../domain/money';
import { monthLabel } from '../../domain/time';
import { loadCategoryPayments, loadOverview, type Lookups } from '../../features/loaders';
import { BudgetMeter } from '../../features/Budget';
import { categoryName } from '../../features/present';
import { SmsStatusLine } from '../../features/sms/SmsStatusLine';
import { HomeStacks } from '../../features/stacks/HomeStacks';
import { useLedgerQuery } from '../../state/useLedgerQuery';
import { useMonth } from '../../state/useMonth';
import { categoryColor } from '../../theme/categoryColors';
import { surfaceTransition, THEME_MS } from '../../theme/transition';
import { useMotion } from '../../theme/motion';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { AnimatedAmount } from '../../ui/AnimatedAmount';
import { Button } from '../../ui/Button';
import { Card } from '../../ui/Card';
import { CategoryMark } from '../../ui/CategoryMark';
import { Icon } from '../../ui/Icon';
import { MonthSwitcher } from '../../ui/MonthSwitcher';
import { Rule, SectionHead } from '../../ui/Rule';
import { ErrorState, LoadingRows } from '../../ui/States';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';
import { Screen } from '../../ui/Screen';
import { ProviderMark } from '../../ui/ProviderMark';
import { Lakeside, skyColor } from '../../ui/Lakeside';
import { useAppState } from '../../state/AppState';
import { useSnack } from '../../ui/Snackbar';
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
              <TransactionRow key={tx.id} tx={tx} lookups={lookups} now={now} showReviewStatus={false} />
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
  const { palette, look, scheme, mode } = useTheme();
  const month = useMonth();
  const { width, fontScale } = useWindowDimensions();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const q = useLedgerQuery((ctx) => loadOverview(ctx, month.period), [month.period.from], `overview:${month.period.from}`);
  const cats = useMemo(() => q.data?.spending.byCategory.filter((c) => c.amountMinor > 0) ?? [], [q.data]);
  const lookups = q.data?.lookups;
  const nameOf = useCallback((id: string) => (lookups ? categoryName(id, lookups) : id), [lookups]);
  const monthName = MONTH_ONLY(monthLabel(month.period));

  const { setAppearance } = useAppState();
  const snack = useSnack();
  const motion = useMotion();
  const turn = useSharedValue(mode === 'dark' ? 1 : 0);
  useEffect(() => {
    const value = mode === 'dark' ? 1 : 0;
    turn.set(motion.reduced ? value : withTiming(value, { duration: THEME_MS }));
  }, [mode, motion.reduced, turn]);
  const still = motion.reduced;
  const orbit = useAnimatedStyle(() => still ? { transform: [] } : ({
    transform: [{ rotate: `${(turn.get() - (mode === 'dark' ? 1 : 0)) * 110}deg` },
      { scale: 1 - Math.sin(Math.PI * turn.get()) * 0.25 }],
  }));
  const blend = !motion.reduced && surfaceTransition;
  const [hidden, setHidden] = useState(false);
  const [breakdown, setBreakdown] = useState(false);
  if (q.status !== 'ready') return (
    <Screen>{q.status === 'error' ? <ErrorState message={q.error} onRetry={q.reload} /> : <LoadingRows rows={5} />}</Screen>
  );

  const d = q.data;
  const summary = d.spending;
  const maxCat = cats.reduce((mx, c) => Math.max(mx, c.amountMinor), 0);
  const shownCats = showAll ? cats : cats.slice(0, 5);
  const accounts = [...d.lookups.accounts.values()].filter(a => !a.archived);
  const compact = width / fontScale < 315;
  return (
    <Screen padded={false} testID="overview-screen">
      <Animated.View style={[blend, { backgroundColor: skyColor(mode === 'dark') }]}>
        <View style={styles.hero}>
          <View style={styles.row}>
            <Image source={require('../../../assets/kharcha-launcher.png')} style={styles.logo} accessible={false} />
            <Txt variant="headline" accessibilityRole="header" style={[styles.flex, styles.brand]}>Kharcha</Txt>
            <Tap accessibilityRole="button" accessibilityLabel="Switch theme" style={[styles.icon, { backgroundColor: palette.raised }]}
              onPress={() => void setAppearance(mode === 'dark' ? 'light' : 'dark').catch(() => snack('Theme could not be saved'))}>
              <Animated.View style={orbit}><Icon name={mode === 'dark' ? 'sun' : 'moon'} color={palette.ink} size={20} /></Animated.View>
            </Tap>
            <Tap accessibilityRole="button" accessibilityLabel="Event log" style={[styles.icon, { backgroundColor: palette.raised }]} onPress={() => router.push('/events')}>
              <Icon name="bell" color={palette.ink} size={20} />
            </Tap>
          </View>
          <Animated.View entering={motion.rise()}>
            <Tap accessibilityRole="button" accessibilityLabel={hidden ? 'Show amounts' : 'Hide amounts'} onPress={() => setHidden(!hidden)} style={styles.eye}>
              <Txt variant="label">Total balance</Txt>
              <Icon name={hidden ? 'lock' : 'eye'} size={17} color={palette.inkSoft} />
            </Tap>
            {hidden ? <Txt variant="display">••••••</Txt> : <AnimatedAmount value={d.balance} />}
          </Animated.View>
          <Animated.View entering={motion.rise(1)} style={[styles.row, compact && styles.vertical]}>
            {(['down','up'] as const).map(direction => {
              const income = direction === 'down';
              return (
                <View key={direction} style={[styles.row, !compact && styles.flex]}>
                  <Animated.View style={[blend, styles.flow, { backgroundColor: income ? palette.accentTint : palette.reviewTint }]}>
                    <Icon name={direction} color={income ? palette.accent : palette.review} size={17} />
                  </Animated.View>
                  <View style={styles.flex}>
                    <Txt variant="caption" tone="inkSoft">{income ? 'In' : 'Spent'} · {monthName}</Txt>
                    <Txt variant="bodyStrong" numberOfLines={1} adjustsFontSizeToFit testID={income ? 'month-income' : 'month-total'}>
                      {hidden ? '••••' : formatMinor(income ? d.income : summary.totalMinor)}
                    </Txt>
                  </View>
                </View>
              );
            })}
          </Animated.View>
        </View>
        <Lakeside />
      </Animated.View>
      <Animated.View entering={motion.rise(2)} style={[blend, styles.sheet, { backgroundColor: palette.paper }]}>
        <View style={[styles.row, compact && styles.vertical]}>
          <View style={!compact && styles.flex}><SmsStatusLine smsCount={d.coverage.reduce((n,c) => n+c.smsCount,0)} manualOnly={!accounts.length} /></View>
          <Tap accessibilityRole="button" onPress={() => router.push('/review')} style={[styles.review, { backgroundColor: d.pending ? palette.reviewTint : palette.accentTint }]}>
            <Icon name="review" size={17} color={d.pending ? palette.review : palette.accent} />
            <Txt variant="label" tone={d.pending ? 'review' : 'accent'}>{d.pending ? d.pending + ' to review' : 'Review'}</Txt>
          </Tap>
        </View>
        {!accounts.length ? (
          <View style={styles.start} testID="overview-empty">
            <Txt variant="headline">Start with one account</Txt>
            <Button label="Add an account" icon="plus" onPress={() => router.push('/account/new')} stretch />
          </View>
        ) : (
          <>
            <SectionHead title="Accounts" trailing={<Button kind="quiet" label="View all" onPress={() => router.push('/accounts')} />} />
            <View style={[styles.row, compact && styles.vertical]}>
              {accounts.slice(0,2).map((a,i) => (
                <Animated.View key={a.id} entering={motion.rise(i+3)} style={!compact && styles.flex}>
                  <Tap accessibilityRole="button" onPress={() => router.push(`/account/${a.id}`)}
                    style={[styles.account, { backgroundColor: palette.raised, borderColor: palette.rule }]}>
                    <View style={styles.row}>
                      <ProviderMark id={a.institutionId} />
                      <Txt variant="label" style={styles.flex} numberOfLines={1}>{a.name}</Txt>
                    </View>
                    <Txt variant="bodyStrong" style={styles.value} adjustsFontSizeToFit numberOfLines={1}>
                      {hidden ? '••••' : formatMinor(d.balances.get(a.id) ?? ZERO)}
                    </Txt>
                  </Tap>
                </Animated.View>
              ))}
            </View>
            <SectionHead title="Recent activity" trailing={<Button kind="quiet" label="See all" onPress={() => router.push('/activity')} />} />
            {!hidden && d.recent.map((tx,i) => (
              <View key={tx.id}>
                {i > 0 && <Rule />}
                <TransactionRow tx={tx} lookups={d.lookups} now={month.now} enterIndex={i} showReviewStatus={false} />
              </View>
            ))}
            {!hidden && !d.recent.length && <Txt tone="inkMuted">Nothing recorded in {monthName}.</Txt>}
            <MonthSwitcher period={month.period} onPrev={month.prev} onNext={month.next} canNext={month.canNext} />
            {!hidden && <Button kind="secondary" label={breakdown ? 'Hide breakdown' : 'Monthly breakdown'} onPress={() => setBreakdown(!breakdown)} />}
            {!hidden && breakdown && (
              <Animated.View entering={motion.rise()}>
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

              </Animated.View>
            )}
          </>
        )}
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  vertical: { flexDirection: 'column', alignItems: 'stretch' },
  hero: { paddingHorizontal: space.xl, paddingTop: space.md, gap: space.md },
  logo: { width: 34, height: 34, borderRadius: 11 },
  brand: { fontSize: 23, lineHeight: 32, letterSpacing: -0.9 },
  icon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  eye: { flexDirection: 'row', gap: 8, minHeight: 38, alignItems: 'center', alignSelf: 'flex-start' },
  flow: { width: 29, height: 29, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  sheet: { marginTop: -26, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: space.xl, paddingTop: space.md },
  review: { flexDirection: 'row', gap: 5, borderRadius: 24, alignItems: 'center', paddingHorizontal: 11, minHeight: 40 },
  account: { padding: 13, gap: 12, borderRadius: 18, borderWidth: 1 },
  value: { fontSize: 18, lineHeight: 25, letterSpacing: -0.5 },
  start: { paddingTop: space.xl, gap: space.md },
  strip: { flexDirection: 'row', height: 8, marginBottom: space.md, overflow: 'hidden', gap: 2 },
  section: { marginTop: space.lg },
  sub: { marginTop: space.sm },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  catTop: { flexDirection: 'row', alignItems: 'baseline', gap: space.md },
  shareTrack: { height: 3, marginTop: 6 },
  shareFill: { height: 3 },
  expansion: { paddingLeft: space.xxl, paddingBottom: space.sm },
});
