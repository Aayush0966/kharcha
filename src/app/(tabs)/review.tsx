import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { Id, ReviewKind } from '../../domain/models';
import { UnknownAccount } from '../../features/accounts/UnknownAccount';
import { loadReview, type ReviewEntry } from '../../features/loaders';
import { accountLabel, money } from '../../features/present';
import { closeReview, confirmTransfer, correctCategory, markAsTransfer, unlinkTransfer } from '../../services/ledger';
import { confirmTransaction, removeManualTwin, separateDuplicate } from '../../services/manage';
import { useLedgerAction, useLedgerQuery } from '../../state/useLedgerQuery';
import { useMotion } from '../../theme/motion';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { AccountPicker, CategoryPicker } from '../../ui/Pickers';
import { Rule, SectionHead } from '../../ui/Rule';
import { PageTitle, Screen } from '../../ui/Screen';
import { useSnack } from '../../ui/Snackbar';
import { EmptyState, ErrorState, LoadingRows } from '../../ui/States';
import { haptic } from '../../ui/Tap';
import { Txt } from '../../ui/Text';
import { TransactionRow } from '../../ui/TransactionRow';
import { TransferLink } from '../../ui/TransferLink';

type Group = 'transfers' | 'duplicates' | 'unknown' | 'checks';

const GROUP_OF: Record<ReviewKind, Group> = {
  inferred_transfer: 'transfers',
  possible_wallet_topup: 'transfers',
  unmatched_transfer: 'transfers',
  cash_withdrawal: 'transfers',
  possible_duplicate: 'duplicates',
  manual_sms_match: 'duplicates',
  unknown_account: 'unknown',
  unlinked_refund: 'checks',
  low_confidence: 'checks',
};

const GROUP_TITLE: Record<Group, string> = {
  transfers: 'Possible transfers',
  duplicates: 'Possible duplicates',
  unknown: 'Unknown accounts',
  checks: 'Worth a check',
};

function Card({ children, testID }: { children: ReactNode; testID?: string }) {
  const m = useMotion();
  return (
    <Animated.View layout={m.listLayout} entering={m.enter} exiting={m.fileAway} style={styles.card} testID={testID}>
      {children}
      <Rule />
    </Animated.View>
  );
}

function EntryCard({ e, d, now }: { e: ReviewEntry; d: NonNullable<ReturnType<typeof useReviewData>['data']>; now: number }) {
  const act = useLedgerAction();
  const snack = useSnack();
  const [picking, setPicking] = useState(false);
  const [other, setOther] = useState<Id | null>(null);
  const l = d.lookups;
  const run = async (fn: Parameters<typeof act>[0], message: string, kind: 'light' | 'confirm' = 'light') => {
    const r = await act(fn);
    if (r.ok) {
      haptic(kind);
      snack(message);
    } else snack(r.error);
  };
  const dismiss = () => run((ctx) => closeReview(ctx, e.item.id, 'dismissed'), 'Dismissed');
  const { item, tx } = e;

  if (item.kind === 'unknown_account' && e.observation) {
    return (
      <Card testID={`review-${item.id}`}>
        <UnknownAccount obs={e.observation} lookups={l} now={now} />
        <Button kind="quiet" label="Not mine, ignore it" onPress={dismiss} />
      </Card>
    );
  }

  return (
    <Card testID={`review-${item.id}`}>
      <Txt variant="body" tone="inkSoft">
        {item.message}
      </Txt>
      {item.kind === 'inferred_transfer' && e.transfer && tx ? (
        <TransferLink
          fromLabel={accountLabel(l.accounts.get(e.transfer.fromAccountId), l.institutions)}
          toLabel={accountLabel(l.accounts.get(e.transfer.toAccountId), l.institutions)}
          amount={money(e.transfer.amountMinor)}
          fee={e.transfer.feeMinor > 0 ? money(e.transfer.feeMinor) : null}
          confirmed={false}
        />
      ) : tx ? (
        <TransactionRow tx={tx} lookups={l} now={now} />
      ) : null}
      {e.related ? (
        <>
          <Txt variant="caption" tone="inkMuted">
            Matches
          </Txt>
          <TransactionRow tx={e.related} lookups={l} now={now} />
        </>
      ) : null}

      <View style={styles.actions}>
        {item.kind === 'inferred_transfer' && e.transfer ? (
          <>
            <Button label="Confirm" icon="check" haptics="none" onPress={() => run((ctx) => confirmTransfer(ctx, e.transfer!.id), 'Transfer confirmed', 'confirm')} testID={`confirm-${item.id}`} />
            <Button kind="secondary" icon="unlink" label="Not a transfer" onPress={() => run((ctx) => unlinkTransfer(ctx, e.transfer!.id), 'Unlinked; counted as spending or income again')} />
          </>
        ) : null}
        {item.kind === 'cash_withdrawal' && tx ? (
          <>
            <Button label="Spent it as cash" onPress={() => run((ctx) => confirmTransaction(ctx, tx.id), 'Kept as spending')} />
            <Button kind="secondary" icon="plus" label="Track cash instead" onPress={() => router.push('/account/new')} />
          </>
        ) : null}
        {item.kind === 'possible_duplicate' && item.observationId && tx && !e.related ? (
          <>
            <Button label="Same payment" onPress={() => run((ctx) => closeReview(ctx, item.id, 'resolved'), 'Kept as one payment', 'confirm')} />
            <Button kind="secondary" label="Two payments" onPress={() => run((ctx) => separateDuplicate(ctx, item.id), 'Recorded as a separate payment')} testID={`separate-${item.id}`} />
          </>
        ) : null}
        {item.kind === 'possible_duplicate' && e.related ? (
          <>
            <Button label="Remove my entry" onPress={() => run((ctx) => removeManualTwin(ctx, item.id), 'Merged: your typed entry was removed')} />
            <Button kind="secondary" label="Keep both" onPress={dismiss} />
          </>
        ) : null}
        {item.kind === 'possible_duplicate' && !item.observationId && !e.related && tx ? (
          <Button kind="secondary" icon="link" label="Link to an account" onPress={() => setPicking((p) => !p)} />
        ) : null}
        {(item.kind === 'possible_wallet_topup' || item.kind === 'unmatched_transfer') && tx ? (
          <>
            <Button label="Someone else" onPress={() => run((ctx) => confirmTransaction(ctx, tx.id), 'Counted as spending', 'confirm')} testID={`others-${item.id}`} />
            <Button kind="secondary" icon="link" label="My own account" onPress={() => setPicking((p) => !p)} testID={`mine-${item.id}`} />
          </>
        ) : null}
        {item.kind === 'low_confidence' && tx ? (
          <Button label="It’s right" icon="check" onPress={() => run((ctx) => confirmTransaction(ctx, tx.id), 'Marked as checked', 'confirm')} />
        ) : null}
        {item.kind === 'unlinked_refund' && tx ? (
          <Button kind="secondary" icon="link" label="Link to purchase" onPress={() => router.push(`/transaction/${tx.id}`)} />
        ) : null}
        {/* Transfer questions need an answer: dismissing would leave the payment unconfirmed for good. */}
        {item.kind !== 'inferred_transfer' && item.kind !== 'possible_wallet_topup' && item.kind !== 'unmatched_transfer' ? (
          <Button kind="quiet" label="Dismiss" onPress={dismiss} />
        ) : null}
      </View>

      {picking && tx ? (
        <Animated.View>
          <AccountPicker label="Other account" accounts={[...l.accounts.values()]} institutions={l.institutions} exclude={tx.accountId} value={other} onChange={setOther} />
          <Button
            label="Link as transfer"
            disabled={!other}
            onPress={() => run((ctx) => markAsTransfer(ctx, tx.id, other!), 'Linked as a transfer', 'confirm')}
          />
        </Animated.View>
      ) : null}
    </Card>
  );
}

function UncategorizedCard({ txId, d, now }: { txId: Id; d: NonNullable<ReturnType<typeof useReviewData>['data']>; now: number }) {
  const act = useLedgerAction();
  const snack = useSnack();
  const tx = d.uncategorized.find((t) => t.id === txId)!;
  return (
    <Card testID={`uncat-${tx.id}`}>
      <TransactionRow tx={tx} lookups={d.lookups} now={now} />
      <Txt variant="caption" tone="inkMuted">
        {tx.counterparty ? `What was the payment to ${tx.counterparty} for?` : 'What was this payment for?'}
      </Txt>
      <CategoryPicker
        categories={[...d.lookups.categories.values()]}
        kind="expense"
        value={null}
        onChange={async (c) => {
          const r = await act((ctx) => correctCategory(ctx, tx.id, c));
          if (r.ok) {
            haptic('light');
            snack(tx.merchantId ? 'Saved; Kharcha will remember this payee' : 'Saved');
          } else snack(r.error);
        }}
      />
    </Card>
  );
}

function useReviewData() {
  return useLedgerQuery(loadReview, []);
}

export default function ReviewScreen() {
  const q = useReviewData();
  const { palette } = useTheme();
  const [now] = useState(() => Date.now());
  const [filter, setFilter] = useState<Group | 'purposes' | 'all'>('all');

  const header = (
    <View style={styles.pad}>
      <PageTitle title="Review" />
    </View>
  );
  if (q.status !== 'ready') {
    return <Screen header={header}>{q.status === 'error' ? <ErrorState message={q.error} onRetry={q.reload} /> : <LoadingRows />}</Screen>;
  }
  const d = q.data;
  const groups = (Object.keys(GROUP_TITLE) as Group[]).map((g) => ({ g, entries: d.entries.filter((e) => GROUP_OF[e.item.kind] === g) }));
  const total = d.entries.length + d.uncategorized.length;

  return (
    <Screen header={header} testID="review-screen">
      {total === 0 ? (
        <EmptyState testID="review-empty" art="reviewClear" title="All clear" body="Nothing needs your judgement. Kharcha asks here when it is unsure, instead of guessing." />
      ) : (
        <>
          <Txt variant="body" tone="inkSoft">
            {total} {total === 1 ? 'thing' : 'things'} Kharcha was not sure about. Until you decide, unconfirmed items are shown separately from confirmed spending.
          </Txt>
          <View style={styles.chips}>
            <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} count={total} />
            {groups.filter((x) => x.entries.length).map((x) => (
              <Chip key={x.g} label={GROUP_TITLE[x.g]} selected={filter === x.g} onPress={() => setFilter(x.g)} count={x.entries.length} />
            ))}
            {d.uncategorized.length ? (
              <Chip label="Unknown purposes" selected={filter === 'purposes'} onPress={() => setFilter('purposes')} count={d.uncategorized.length} />
            ) : null}
          </View>
          {groups
            .filter((x) => x.entries.length && (filter === 'all' || filter === x.g))
            .map((x) => (
              <View key={x.g}>
                <SectionHead title={GROUP_TITLE[x.g]} trailing={<Txt variant="meta" tone="review">{x.entries.length}</Txt>} />
                {x.entries.map((e) => (
                  <EntryCard key={e.item.id} e={e} d={d} now={now} />
                ))}
              </View>
            ))}
          {d.uncategorized.length && (filter === 'all' || filter === 'purposes') ? (
            <View>
              <SectionHead title="Unknown merchants & purposes" trailing={<Txt variant="meta" tone="review">{d.uncategorized.length}</Txt>} />
              {d.uncategorized.map((t) => (
                <UncategorizedCard key={t.id} txId={t.id} d={d} now={now} />
              ))}
            </View>
          ) : null}
          <View style={[styles.legendRule, { backgroundColor: palette.rule }]} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  pad: { paddingHorizontal: space.xl },
  card: { paddingTop: space.md, gap: space.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingVertical: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  legendRule: { height: StyleSheet.hairlineWidth, marginTop: space.xl },
});
