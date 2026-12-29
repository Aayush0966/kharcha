import { router } from 'expo-router';
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { Transaction } from '../domain/models';
import { clockTime, shortDate } from '../domain/time';
import type { Lookups } from '../features/loaders';
import { MASKED_AMOUNT, useAmountVisibility } from '../state/amountVisibility';
import { accountLabel, displayAmount, originLabel, rowAccessibilityLabel, statusLabel, titleFor } from '../features/present';
import { categoryColor } from '../theme/categoryColors';
import { useMotion } from '../theme/motion';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { CategoryMark, FlowMark } from './CategoryMark';
import { ProviderMark } from './ProviderMark';
import { Tap } from './Tap';
import { Txt } from './Text';

// Let the parent pan gesture handle a hold without also opening details.
function suppressTap() {}

/**
 * One ledger line. Memoized: with no `onPress` it opens the transaction, so
 * long lists can render it without new closures. It only animates in when
 * given `enterIndex` (small, first-screen lists), never while scrolling.
 * Activity marks spending in red with a minus. Money in carries a "+" in the
 * income colour, transfers between the user's own accounts are set in the
 * transfer colour with a "Transfer" note so they never read as spending.
 */
export const TransactionRow = memo(function TransactionRow({
  tx,
  lookups,
  onPress,
  now,
  showAccount = true,
  enterIndex,
  draggable,
  showReviewStatus = true,
  inActivity = false,
}: {
  tx: Transaction;
  lookups: Lookups;
  onPress?: () => void;
  now: number;
  showAccount?: boolean;
  enterIndex?: number;
  draggable?: boolean;
  showReviewStatus?: boolean;
  /** Activity groups rows by day and signs both sides of the cash flow. */
  inActivity?: boolean;
}) {
  const { palette, scheme } = useTheme();
  const m = useMotion();
  const { masked } = useAmountVisibility();
  const status = statusLabel(tx.confidence);
  const needsReview = showReviewStatus && status.needsReview;
  const date = shortDate(tx.occurredAt, now);
  const isTransfer = tx.flow === 'internal_transfer';
  const outgoing = inActivity && !isTransfer && tx.flow !== 'excluded' && tx.direction === 'debit';
  const amount = masked ? (tx.direction === 'credit' && !isTransfer ? `+${MASKED_AMOUNT}` : MASKED_AMOUNT) : displayAmount(tx);
  const amountColor = isTransfer
    ? palette.transfer
    : tx.flow === 'excluded'
      ? palette.inkMuted
      : tx.direction === 'credit'
        ? palette.income
        : outgoing ? palette.danger : palette.ink;
  const tile =
    tx.flow === 'expense'
      ? `${categoryColor(tx.categoryId, scheme)}26`
      : isTransfer
        ? palette.transferTint
        : tx.flow === 'excluded'
          ? palette.sunk
          : `${palette.income}26`;
  const title = titleFor(tx, lookups);
  const account = lookups.accounts.get(tx.accountId);
  const party = [tx.counterparty, tx.recipientHint ? '••' + tx.recipientHint : null].filter(Boolean).join(' ');
  const source = account?.name ?? 'Unknown account';
  const route = tx.direction === 'debit'
    ? (party ? `${source} → ${party}` : `From ${source}`)
    : (party ? `${party} → ${source}` : `To ${source}`);
  const secondary = inActivity ? [route, originLabel(tx)].filter(Boolean).join(' · ') : [
    tx.recipientHint ? '••' + tx.recipientHint : null,
    isTransfer ? title : tx.flow === 'expense' ? tx.counterparty : null,
    showAccount && !(isTransfer && tx.counterparty) ? accountLabel(lookups.accounts.get(tx.accountId), lookups.institutions) : null,
    originLabel(tx),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Animated.View entering={enterIndex === undefined ? undefined : m.rise(enterIndex)}>
      <Tap
        accessibilityRole="button"
        accessibilityLabel={rowAccessibilityLabel(tx, lookups, date, masked)}
        accessibilityHint={draggable ? 'Tap for details or hold and slide to categorize' : 'Opens details'}
        delayLongPress={draggable ? 160 : undefined}
        onLongPress={draggable ? suppressTap : undefined}
        onPress={onPress ?? (() => router.push(`/transaction/${tx.id}`))}
        pressTint
        pressScale={0.98}
        style={styles.row}
        testID={`tx-${tx.id}`}
      >
        {inActivity && account?.institutionId ? (
          <ProviderMark id={account.institutionId} size={40} />
        ) : <View style={[styles.mark, { backgroundColor: tile, borderRadius: 22 }]}>
          {tx.flow === 'expense' ? (
            <CategoryMark categoryId={tx.categoryId} size={20} />
          ) : (
            <FlowMark size={20} flow={tx.flow === 'reversal' ? 'refund' : (tx.flow as 'income' | 'internal_transfer' | 'refund' | 'excluded')} />
          )}
        </View>}
        <View style={styles.body}>
          <Txt variant="bodyStrong" numberOfLines={1} style={tx.flow === 'excluded' ? styles.struck : undefined}>
            {isTransfer ? 'Transfer' : inActivity && tx.flow === 'income' ? 'Income' : inActivity && tx.flow === 'refund' ? 'Refund' : title}
          </Txt>
          <Txt variant="caption" tone="inkMuted" numberOfLines={2}>
            {secondary}
          </Txt>
        </View>
        <View style={styles.right}>
          <Txt variant={inActivity ? 'amount' : 'bodyStrong'} numberOfLines={1} adjustsFontSizeToFit color={amountColor}>
            {outgoing ? `−${amount}` : amount}
          </Txt>
          <View style={styles.metaRow}>
            {needsReview ? <View style={[styles.dot, { backgroundColor: palette.review }]} /> : null}
            <Txt variant="meta" tone={needsReview ? 'review' : 'inkMuted'}>
              {needsReview ? status.label : inActivity ? clockTime(tx.occurredAt) : date}
            </Txt>
          </View>
        </View>
      </Tap>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, minHeight: 64 },
  mark: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 2 },
  right: { alignItems: 'flex-end', gap: 2, maxWidth: '46%' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  struck: { textDecorationLine: 'line-through' },
});
