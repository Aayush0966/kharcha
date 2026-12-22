import { router } from 'expo-router';
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { monthLabel, startOfDayNpt } from '../../domain/time';
import type { Id } from '../../domain/models';
import { ZERO } from '../../domain/money';
import type { DayCashflow } from '../../engine/cashflow';
import { loadActivity, type ActivityItem, type ActivityKind } from '../../features/loaders';
import { AlertReview, useCaptureHealth } from '../../features/CaptureHealth';
import { accountLabel } from '../../features/present';
import { RevealAmounts } from '../../state/amountVisibility';
import { useLedgerQuery } from '../../state/useLedgerQuery';
import { useMonth } from '../../state/useMonth';
import { fontFor } from '../../theme/fonts';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { DayHeader, FeeRow, TransferRow } from '../../ui/ActivityRows';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Icon } from '../../ui/Icon';
import { MonthSwitcher } from '../../ui/MonthSwitcher';
import { Rule } from '../../ui/Rule';
import { PageTitle, Screen } from '../../ui/Screen';
import { EmptyState, ErrorState, LoadingRows } from '../../ui/States';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';
import { TransactionRow } from '../../ui/TransactionRow';

type Line =
  | { key: string; type: 'day'; day: number; totals: DayCashflow | null }
  | { key: string; type: 'item'; item: ActivityItem; first: boolean; index: number };

/** Rows grouped under day headings, newest first; each heading carries that day's totals when the view has them. */
function withDays(items: readonly ActivityItem[], days: ReadonlyMap<number, DayCashflow>, totals: boolean): Line[] {
  const out: Line[] = [];
  let current: number | null = null;
  items.forEach((item, index) => {
    const day = startOfDayNpt(item.tx.occurredAt);
    const first = day !== current;
    if (first) {
      current = day;
      out.push({
        key: `day-${day}`,
        type: 'day',
        day,
        totals: totals ? days.get(day) ?? { day, inMinor: ZERO, spentMinor: ZERO, netMinor: ZERO } : null,
      });
    }
    out.push({ key: `${item.kind}-${item.tx.id}`, type: 'item', item, first, index });
  });
  return out;
}

const KINDS: { kind: ActivityKind; label: string }[] = [
  { kind: 'all', label: 'All' },
  { kind: 'spending', label: 'Spending' },
  { kind: 'income', label: 'Income' },
  { kind: 'transfers', label: 'Transfers' },
  { kind: 'refunds', label: 'Refunds' },
  { kind: 'review', label: 'Needs review' },
];

export default function ActivityScreen() {
  const { palette, look } = useTheme();
  const month = useMonth();
  const [more, setMore] = useState(false);
  const [allTime, setAllTime] = useState(false);
  const [kind, setKind] = useState<ActivityKind>('all');
  const [search, setSearch] = useState('');
  const [accountId, setAccountId] = useState<Id | null>(null);
  const deferredSearch = useDeferredValue(search);
  const filter = useMemo(
    () => ({ kind, search: deferredSearch, accountId, categoryId: null, period: allTime ? null : month.period }),
    [kind, deferredSearch, accountId, allTime, month.period],
  );
  const [cursor, setCursor] = useState({ filter, page: 0 });
  const page = cursor.filter === filter ? cursor.page : 0;
  const q = useLedgerQuery(
    (ctx) => loadActivity(ctx, filter, page),
    [filter, page],
    // Searches are not cached: every keystroke would be a new entry.
    filter.search ? undefined : `activity:${kind}:${accountId}:${allTime ? 'all' : month.period.from}:${page}`,
  );
  const { health } = useCaptureHealth();
  const pendingAlerts = health?.review ?? 0;
  const pending = (q.data?.pending.total ?? 0) + pendingAlerts;
  const accounts = q.data ? [...q.data.lookups.accounts.values()].filter((a) => !a.archived) : [];
  const lookups = q.data?.lookups;
  // Transfers and Needs review are not money in or out, so their day headings carry no totals.
  const showTotals = kind !== 'transfers' && kind !== 'review';
  const lines = useMemo(() => (q.data ? withDays(q.data.items, q.data.days, showTotals) : []), [q.data, showTotals]);
  const renderItem = useCallback(
    ({ item: line }: { item: Line }) => {
      if (line.type === 'day') return <DayHeader day={line.day} now={month.now} totals={line.totals} />;
      if (!lookups) return null;
      const { item, first, index } = line;
      return (
        <View>
          {first ? null : <Rule />}
          {item.kind === 'transfer' ? (
            <TransferRow tx={item.tx} transfer={item.transfer} lookups={lookups} />
          ) : item.kind === 'fee' ? (
            <FeeRow tx={item.tx} transfer={item.transfer} lookups={lookups} />
          ) : (
            <TransactionRow enterIndex={index < 5 ? index : undefined} tx={item.tx} lookups={lookups} now={month.now} inActivity />
          )}
        </View>
      );
    },
    [lookups, month.now],
  );

  const header = (
    <View style={styles.headerWrap}>
      <PageTitle
        title="Activity"
        trailing={<Button kind="quiet" icon="review" label={pending > 0 ? `Review (${pending})` : 'Review'} onPress={() => router.push('/review')} />}
      />
      {pendingAlerts > 0 ? <AlertReview count={pendingAlerts} /> : null}
      {q.data && q.data.pending.total > 0 ? (
        <Button
          kind="secondary"
          icon="review"
          label={`${q.data.pending.total} ${q.data.pending.total === 1 ? 'payment needs' : 'payments need'} a category or check`}
          onPress={() => router.push('/review')}
          testID="activity-pending"
        />
      ) : null}
      <View style={styles.monthRow}>
      <View style={[styles.flex, styles.search, { borderColor: palette.rule, backgroundColor: palette.raised, borderRadius: look.radius.control }]}>
        <Icon name="search" size={20} color={palette.inkMuted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search payee or note"
          placeholderTextColor={palette.inkMuted}
          accessibilityLabel="Search payee or note"
          style={[styles.searchInput, { color: palette.ink, fontFamily: fontFor('ui', 'regular', search) }]}
          returnKeyType="search"
          testID="activity-search"
          maxFontSizeMultiplier={1.6}
        />
        {search ? (
          <Tap accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setSearch('')} style={styles.clear}>
            <Icon name="close" size={18} color={palette.inkMuted} />
          </Tap>
        ) : null}
      </View>
      <Tap accessibilityRole="button" accessibilityLabel="Filters" accessibilityState={{ expanded: more }}
        style={[styles.clear, { height: 46, borderRadius: 16, backgroundColor: more || accountId || allTime ? palette.accentTint : palette.raised }]}
        onPress={() => setMore(!more)}>
        <Icon name="settings" color={palette.accent} size={21} />
      </Tap>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {KINDS.map((k) => (
          <Chip key={k.kind} label={k.kind === 'review' && pending > 0 ? `${k.label} (${pending})` : k.label} selected={kind === k.kind} onPress={() => setKind(k.kind)} testID={`kind-${k.kind}`} />
        ))}
      </ScrollView>
      {more && <>
      {accounts.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label="Every account" selected={accountId === null} onPress={() => setAccountId(null)} />
          {accounts.map((a) => (
            <Chip key={a.id} label={accountLabel(a)} selected={accountId === a.id} onPress={() => setAccountId(accountId === a.id ? null : a.id)} />
          ))}
        </ScrollView>
      ) : null}
      <View style={styles.monthRow}>
        {allTime ? (
          <Txt variant="label" style={styles.flex}>
            All time
          </Txt>
        ) : (
          <View style={styles.flex}>
            <MonthSwitcher period={month.period} onPrev={month.prev} onNext={month.next} canNext={month.canNext} />
          </View>
        )}
        <Chip label="All time" selected={allTime} onPress={() => setAllTime((v) => !v)} testID="all-time" />
      </View>
      <Button kind="quiet" icon="bars" label="Analytics" testID="open-analytics"
        onPress={() => router.push({ pathname: '/analytics', params: { month: month.period.from } })} />
      </>}
      {!more && (
        <Tap accessibilityRole="button" onPress={() => setMore(true)} style={styles.monthRow}>
          <Txt variant="caption" tone="inkMuted" style={styles.flex}>
            {allTime ? 'All time' : monthLabel(month.period)}{accountId ? ' · ' + accountLabel(lookups?.accounts.get(accountId)) : ''}
          </Txt>
          <Icon name="chevron" size={15} color={palette.inkMuted} />
        </Tap>
      )}
      <Rule />
    </View>
  );

  // Activity is where amounts stay readable while they are hidden elsewhere.
  return (
    <RevealAmounts>
    <Screen scroll={false} padded={false} testID="activity-screen">
      <View style={styles.pad}>{header}</View>
      {q.status === 'error' ? (
        <View style={styles.pad}>
          <ErrorState message={q.error} onRetry={q.reload} />
        </View>
      ) : q.status === 'loading' ? (
        <View style={styles.pad}>
          <LoadingRows rows={6} />
        </View>
      ) : (
        <FlatList
          key={page}
          data={lines}
          ListFooterComponent={page || q.data.hasMore ? (
            <View style={styles.monthRow}>
              <Button label="Newer" kind="quiet" disabled={!page} onPress={() => setCursor({ filter, page: page - 1 })} />
              <Txt variant="caption" style={styles.flex} align="center">Page {page + 1}</Txt>
              <Button label="Older" kind="quiet" disabled={!q.data.hasMore} onPress={() => setCursor({ filter, page: page + 1 })} />
            </View>
          ) : undefined}
          keyExtractor={(line) => line.key}
          contentContainerStyle={styles.list}
          keyboardShouldPersistTaps="handled"
          renderItem={renderItem}
          initialNumToRender={12}
          maxToRenderPerBatch={12}
          windowSize={7}
          removeClippedSubviews
          ListEmptyComponent={page ? undefined : (
            <EmptyState
              testID="activity-empty"
              art={search ? 'noResults' : kind === 'review' ? 'reviewClear' : 'noTransactions'}
              title={search ? 'No matches' : 'Nothing here'}
              body={
                search
                  ? `Nothing matches “${search}” with these filters. Try a shorter word or another month.`
                  : kind === 'review'
                    ? 'Nothing is waiting for a check.'
                    : 'Transactions you add, and later ones read from bank messages, appear here.'
              }
              action={
                search
                  ? { label: 'Clear search', onPress: () => setSearch('') }
                  : kind !== 'all'
                    ? { label: 'Show everything', onPress: () => setKind('all') }
                    : { label: 'Add a transaction', onPress: () => router.push('/add') }
              }
            />
          )}
        />
      )}
    </Screen>
    </RevealAmounts>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { paddingHorizontal: space.xl },
  headerWrap: { gap: space.xs },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderWidth: 1, paddingLeft: space.md, minHeight: 48 },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: space.sm },
  clear: { width: 44, alignItems: 'center', justifyContent: 'center' },
  chips: { gap: space.sm, paddingVertical: 2 },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  list: { paddingHorizontal: space.xl, paddingBottom: space.xxxl },
});
