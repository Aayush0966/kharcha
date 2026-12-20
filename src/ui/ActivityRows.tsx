import { router } from 'expo-router';
import { memo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { CATEGORY } from '../domain/categories';
import type { Transaction, Transfer } from '../domain/models';
import { clockTime, dayLabel } from '../domain/time';
import type { DayCashflow } from '../engine/cashflow';
import type { Lookups } from '../features/loaders';
import { accountLabel, originLabel, statusLabel, titleFor } from '../features/present';
import { useMoney } from '../state/amountVisibility';
import { categoryColor } from '../theme/categoryColors';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { CategoryMark, FlowMark } from './CategoryMark';
import { Icon } from './Icon';
import { Tap } from './Tap';
import { Txt } from './Text';

/** "Global IME → eSewa" from the transfer's two accounts, or the leg's own wording when unpaired. */
export function transferRoute(tx: Transaction, transfer: Transfer | null, l: Lookups): string {
  if (!transfer) return titleFor(tx, l);
  const name = (id: string) => l.accounts.get(id)?.name ?? 'Unknown account';
  return `${name(transfer.fromAccountId)} → ${name(transfer.toAccountId)}`;
}

function Meta({ tx }: { tx: Transaction }) {
  const { palette } = useTheme();
  const status = statusLabel(tx.confidence);
  return (
    <View style={styles.metaRow}>
      {status.needsReview ? <View style={[styles.dot, { backgroundColor: palette.review }]} /> : null}
      <Txt variant="meta" tone={status.needsReview ? 'review' : 'inkMuted'}>
        {status.needsReview ? status.label : clockTime(tx.occurredAt)}
      </Txt>
    </View>
  );
}

/**
 * A transfer between the user's own accounts, shown once: the route, the
 * amount that moved, no plus or minus, in neutral ink. It is not money in or
 * out, so it never colours like income or spending.
 */
export const TransferRow = memo(function TransferRow({ tx, transfer, lookups }: { tx: Transaction; transfer: Transfer | null; lookups: Lookups }) {
  const { palette } = useTheme();
  const money = useMoney();
  const route = transferRoute(tx, transfer, lookups);
  const amount = money(transfer ? transfer.amountMinor : tx.amountMinor);
  const fee = transfer && transfer.feeMinor > 0 ? money(transfer.feeMinor) : null;
  const secondary = ['Transfer', fee ? `fee ${fee}` : null, originLabel(tx)].filter(Boolean).join(' · ');
  const status = statusLabel(tx.confidence);
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={[`Transfer, ${route.replace(' → ', ' to ')}`, amount, fee ? `fee ${fee}` : null, clockTime(tx.occurredAt), status.needsReview ? status.label : null]
        .filter(Boolean)
        .join(', ')}
      accessibilityHint="Opens details"
      onPress={() => router.push(`/transaction/${tx.id}`)}
      pressTint
      pressScale={0.98}
      style={styles.row}
      testID={`transfer-${tx.id}`}
    >
      <View style={[styles.mark, { backgroundColor: palette.transferTint }]}>
        <FlowMark size={20} flow="internal_transfer" />
      </View>
      <View style={styles.body}>
        <Txt variant="bodyStrong" numberOfLines={1}>{route}</Txt>
        <Txt variant="caption" tone="inkMuted" numberOfLines={1}>{secondary}</Txt>
      </View>
      <View style={styles.right}>
        <Txt variant="bodyStrong" numberOfLines={1} adjustsFontSizeToFit tone="inkSoft" testID={`transfer-amount-${tx.id}`}>
          {amount}
        </Txt>
        <Meta tx={tx} />
      </View>
    </Tap>
  );
});

/** The fee taken on a transfer between own accounts: real money out, so it reads as spending. */
export const FeeRow = memo(function FeeRow({ tx, transfer, lookups }: { tx: Transaction; transfer: Transfer | null; lookups: Lookups }) {
  const { scheme } = useTheme();
  const money = useMoney();
  const route = transferRoute(tx, transfer, lookups);
  const fee = money(transfer?.feeMinor ?? tx.amountMinor);
  const account = accountLabel(lookups.accounts.get(tx.accountId), lookups.institutions);
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={`Transfer fee, paid ${fee}, on ${route.replace(' → ', ' to ')}, ${clockTime(tx.occurredAt)}`}
      accessibilityHint="Opens the transfer"
      onPress={() => router.push(`/transaction/${tx.id}`)}
      pressTint
      pressScale={0.98}
      style={styles.row}
      testID={`fee-${tx.id}`}
    >
      <View style={[styles.mark, { backgroundColor: `${categoryColor(CATEGORY.otherExpense, scheme)}26` }]}>
        <CategoryMark categoryId={CATEGORY.otherExpense} size={20} />
      </View>
      <View style={styles.body}>
        <Txt variant="bodyStrong" numberOfLines={1}>Transfer fee</Txt>
        <Txt variant="caption" tone="inkMuted" numberOfLines={2}>{[route, transfer ? null : account, originLabel(tx)].filter(Boolean).join(' · ')}</Txt>
      </View>
      <View style={styles.right}>
        <Txt variant="amount" tone="danger" numberOfLines={1} adjustsFontSizeToFit testID={`fee-amount-${tx.id}`}>{`−${fee}`}</Txt>
        <Meta tx={tx} />
      </View>
    </Tap>
  );
});

function DayTotal({ incoming, amount }: { incoming: boolean; amount: string }) {
  const { palette, look } = useTheme();
  const { fontScale } = useWindowDimensions();
  const tone = incoming ? 'income' : 'danger';
  return (
    <View style={[styles.total, { flexBasis: Math.max(128, 112 * fontScale), backgroundColor: `${palette[tone]}10`, borderRadius: look.radius.control }]}>
      <View style={styles.metaRow}>
        <Icon name={incoming ? 'down' : 'up'} color={palette[tone]} size={15} strokeWidth={2} />
        <Txt variant="caption" tone={tone}>{incoming ? 'Money in' : 'Spent'}</Txt>
      </View>
      <Txt variant="amount" tone={tone} numberOfLines={1} adjustsFontSizeToFit>{amount}</Txt>
    </View>
  );
}

export function DayHeader({ day, now, totals }: { day: number; now: number; totals: DayCashflow | null }) {
  const money = useMoney();
  const label = dayLabel(day, now);
  const net = totals ? `${totals.netMinor > 0 ? '+' : ''}${money(totals.netMinor)}` : null;
  return (
    <View
      style={styles.day}
      accessible
      accessibilityRole="header"
      accessibilityLabel={totals ? `${label}. Spent ${money(totals.spentMinor)}. In ${money(totals.inMinor)}. Net ${net}.` : label}
      testID={`day-${day}`}
    >
      <View style={styles.dayTitle}>
        <Txt variant="label">{label}</Txt>
        {net ? <Txt variant="caption" tone="inkSoft">{`Net ${net}`}</Txt> : null}
      </View>
      {totals ? (
        <View style={styles.totals} testID={`day-totals-${day}`}>
          <DayTotal incoming amount={money(totals.inMinor)} />
          <DayTotal incoming={false} amount={money(totals.spentMinor)} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, minHeight: 64 },
  mark: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 2 },
  right: { alignItems: 'flex-end', gap: 2, maxWidth: '46%' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  day: { paddingTop: space.lg, paddingBottom: space.xs, gap: space.sm },
  dayTitle: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: space.xs },
  totals: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  total: { flexGrow: 1, maxWidth: '100%', gap: 2, paddingHorizontal: space.md, paddingVertical: space.sm },
});
