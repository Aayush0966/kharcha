import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { formatMinor, parseAmountToMinor } from '../../domain/money';
import { statementWalletRecipient } from '../../engine/walletRecipient';
import { clockTime, shortDate } from '../../domain/time';
import { loadRefundCandidates, loadTransaction } from '../../features/loaders';
import {
  accountLabel,
  categoryName,
  FLOW_LABEL,
  KIND_LABEL,
  originDetail,
  statusLabel,
  titleFor,
} from '../../features/present';
import {
  confirmTransfer,
  correctCategory,
  correctDirection,
  createCategoryForTransaction,
  deleteTransaction,
  markAsTransfer,
  setExcluded,
  unlinkOffset,
  unlinkTransfer,
} from '../../services/ledger';
import { asksWhoseAccount } from '../../engine/links';
import { TransferAnswer } from '../../features/TransferAnswer';
import { confirmTransaction, correctAmount, linkRefund } from '../../services/manage';
import { useMoney, useSignedMoney } from '../../state/amountVisibility';
import { useLedgerAction, useLedgerQuery } from '../../state/useLedgerQuery';
import { useMotion } from '../../theme/motion';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Fact } from '../../ui/Facts';
import { Field } from '../../ui/Field';
import { Highlight } from '../../ui/Highlight';
import { Illustration } from '../../ui/Illustration';
import { TransactionCategories } from '../../ui/TransactionCategories';
import { AccountPicker } from '../../ui/Pickers';
import { Rule, SectionHead } from '../../ui/Rule';
import { Screen, TopBar } from '../../ui/Screen';
import { useSnack } from '../../ui/Snackbar';
import { EmptyState, ErrorState, LoadingRows } from '../../ui/States';
import { haptic } from '../../ui/Tap';
import { Txt } from '../../ui/Text';
import { TransactionRow } from '../../ui/TransactionRow';
import { TransferLink } from '../../ui/TransferLink';

const TRANSFER_SAVED = 'Recorded as a transfer between your accounts';

type Editing = null | 'category' | 'direction' | 'amount' | 'transfer' | 'refund';

export default function TransactionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { palette } = useTheme();
  const m = useMotion();
  const money = useMoney();
  const signed = useSignedMoney();
  const snack = useSnack();
  const act = useLedgerAction();
  const [now] = useState(() => Date.now());
  const [editing, setEditing] = useState<Editing>(null);
  const [amountText, setAmountText] = useState('');
  const [amountError, setAmountError] = useState<string | null>(null);
  const [transferTo, setTransferTo] = useState<string | null>(null);
  /** The account list is open under the question, not under "Correct". */
  const [pickingHere, setPickingHere] = useState(false);
  const q = useLedgerQuery((ctx) => loadTransaction(ctx, id), [id], `transaction:${id}`);
  const candidates = useLedgerQuery(
    async (ctx) => (editing === 'refund' && q.data ? loadRefundCandidates(ctx, q.data.tx) : []),
    [editing, q.data?.tx.id],
  );

  if (q.status === 'error') {
    return (
      <Screen header={<TopBar title="Transaction" />}>
        <ErrorState message={q.error} onRetry={q.reload} />
      </Screen>
    );
  }
  if (q.status === 'loading') {
    return (
      <Screen header={<TopBar title="Transaction" />}>
        <LoadingRows />
      </Screen>
    );
  }
  if (q.data === null) {
    return (
      <Screen header={<TopBar title="Transaction" />}>
        <EmptyState art="noResults" title="Not found" body="This transaction no longer exists." />
      </Screen>
    );
  }

  const d = q.data;
  const { tx, lookups: l } = d;
  const status = statusLabel(tx.confidence);
  const account = l.accounts.get(tx.accountId);
  const isTransfer = tx.flow === 'internal_transfer' && d.transfer;
  const toIncome = tx.flow === 'expense';
  const canSwitch = (toIncome || tx.flow === 'income') && !tx.deleted && !tx.transferId && !tx.linkedTransactionId && !d.refunds.length;
  const isOffset = tx.flow === 'refund' || tx.flow === 'reversal';
  const amountColor =
    tx.flow === 'internal_transfer' ? palette.transfer : tx.direction === 'credit' ? palette.income : tx.flow === 'excluded' ? palette.inkMuted : palette.ink;

  const run = async (fn: Parameters<typeof act>[0], done: string, hapticKind: 'light' | 'confirm' = 'light') => {
    const r = await act(fn);
    if (r.ok) {
      haptic(hapticKind);
      snack(done);
      setEditing(null);
    } else {
      snack(r.error);
    }
    return r.ok;
  };

  const saveAmount = async () => {
    const minorValue = parseAmountToMinor(amountText);
    if (minorValue === null || minorValue <= 0) {
      setAmountError('Enter an amount like 1,250 or 1250.50');
      return;
    }
    setAmountError(null);
    await run((ctx) => correctAmount(ctx, tx.id, minorValue), 'Amount corrected');
  };

  const confirmDelete = () =>
    Alert.alert('Delete this transaction?', tx.transferId ? 'Both sides of the transfer are removed.' : 'It is removed from every total.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (await run((ctx) => deleteTransaction(ctx, tx.id), 'Transaction deleted')) router.back();
        },
      },
    ]);

  const reference = d.observations.find(o => o.reference)?.reference;
  const tail = d.observations.find(o => o.referenceTail)?.referenceTail;
  const phone = d.observations.find(o => o.recipientPhone)?.recipientPhone;
  const hint = d.observations.find(o => o.counterpartyHint)?.counterpartyHint;
  // Older statement imports store the bank's wallet remark as the counterparty.
  const walletRemark = statementWalletRecipient(tx.counterparty);
  const recipient = phone ?? walletRemark?.phone ?? (hint ? `•••• ${hint}` : null);
  const otherAccount = d.otherLeg ? l.accounts.get(d.otherLeg.accountId) : undefined;
  const fromAccount = tx.direction === 'debit' ? account : otherAccount;
  const toAccount = tx.direction === 'debit' ? otherAccount : account;
  const sentTo = [toAccount?.name ?? (walletRemark ? null : tx.counterparty), recipient].filter(Boolean).join(' · ');

  /** The question above has its own answers, so "Correct" does not repeat them. */
  const asked = d.reviews.some((r) => asksWhoseAccount(r.kind));
  const accountPicker = (
    <Animated.View entering={m.enter} style={styles.inline}>
      <Txt variant="body" tone="inkSoft">
        {tx.direction === 'debit' ? 'Which account received it?' : 'Which account sent it?'}
      </Txt>
      <AccountPicker
        label="Other account"
        accounts={[...l.accounts.values()]}
        institutions={l.institutions}
        exclude={tx.accountId}
        value={transferTo}
        onChange={setTransferTo}
      />
      <Button
        label="Make it a transfer"
        disabled={!transferTo}
        onPress={() => run((ctx) => markAsTransfer(ctx, tx.id, transferTo!), TRANSFER_SAVED, 'confirm')}
      />
    </Animated.View>
  );

  return (
    <Screen header={<TopBar title="Transaction" />} testID="transaction-screen">
      <View style={styles.head}>
        <Txt variant="caption" tone="inkMuted">
          {FLOW_LABEL[tx.flow]}
        </Txt>
        <Txt variant="headline" numberOfLines={2}>
          {titleFor(tx, l)}
        </Txt>
        <Highlight watch={`${tx.direction}:${tx.amountMinor}`} style={styles.amountRow}>
          <Txt variant="display" color={amountColor} testID="tx-amount" style={tx.flow === 'excluded' ? styles.struck : undefined}>
            {signed(tx)}
          </Txt>
        </Highlight>
      </View>

      {tx.flow === 'expense' || tx.flow === 'income' ? (
        <>
          {canSwitch ? (
            <>
              <Button
                kind="quiet"
                icon="edit"
                label={editing === 'direction' ? 'Cancel change' : toIncome ? 'Change to income' : 'Change to expense'}
                onPress={() => setEditing(editing === 'direction' ? null : 'direction')}
                testID="edit-direction"
              />
              {editing === 'direction' ? (
                <Animated.View entering={m.enter} style={styles.inline}>
                  <Txt variant="body" tone="inkSoft">
                    {toIncome
                      ? `Count ${money(tx.amountMinor)} as money received instead of spent? It will move to Other income.`
                      : `Count ${money(tx.amountMinor)} as money spent instead of received? The income category will be cleared.`}
                  </Txt>
                  <Button
                    label={toIncome ? 'Save as income' : 'Save as expense'}
                    onPress={() => run(
                      (ctx) => correctDirection(ctx, tx.id, toIncome ? 'credit' : 'debit'),
                      toIncome ? 'Saved as income' : 'Saved as expense',
                      'confirm',
                    )}
                    testID="save-direction"
                  />
                </Animated.View>
              ) : null}
            </>
          ) : null}
          <Button
            kind="quiet"
            icon="edit"
            label={editing === 'category' ? 'Close categories' : 'Change category'}
            onPress={() => setEditing(editing === 'category' ? null : 'category')}
            testID="edit-category"
          />
          {editing === 'category' ? (
            <TransactionCategories
              amount={signed(tx)}
              categories={[...l.categories.values()]}
              kind={tx.flow === 'income' ? 'income' : 'expense'}
              value={tx.categoryId}
              onCreate={async (name) => {
                const result = await act((ctx) => createCategoryForTransaction(ctx, tx.id, name));
                if (result.ok) {
                  snack(`Saved under ${result.value.name}`);
                  setEditing(null);
                }
                return result;
              }}
              onChange={(cid) =>
                run(
                  (ctx) => correctCategory(ctx, tx.id, cid),
                  d.merchant ? `Category changed. Future ${d.merchant.name} payments will use it` : 'Category changed',
                )
              }
            />
          ) : null}
        </>
      ) : null}

      {d.reviews.map((r) => (
        <View key={r.id} style={[styles.notice, { borderColor: palette.review }]}>
          <Txt variant="body" tone="inkSoft">
            {r.message}
          </Txt>
          {asksWhoseAccount(r.kind) ? (
            <TransferAnswer
              named={d.namedAccount}
              onAccount={(own) => run((ctx) => markAsTransfer(ctx, tx.id, own.id), TRANSFER_SAVED, 'confirm')}
              onPick={() => setPickingHere((p) => !p)}
              onSomeoneElse={() => run((ctx) => confirmTransaction(ctx, tx.id), tx.direction === 'debit' ? 'Counted as spending' : 'Counted as income', 'confirm')}
              testID="question"
            />
          ) : null}
          {asksWhoseAccount(r.kind) && pickingHere ? accountPicker : null}
        </View>
      ))}

      {isTransfer && d.transfer ? (
        <>
          <SectionHead title="Transfer" />
          <TransferLink
            fromLabel={accountLabel(fromAccount, l.institutions)}
            toLabel={accountLabel(toAccount, l.institutions)}
            amount={money(d.transfer.amountMinor)}
            fee={d.transfer.feeMinor > 0 ? money(d.transfer.feeMinor) : null}
            confirmed={d.transfer.status === 'user_confirmed'}
          />
          {d.transfer.status === 'user_confirmed' ? (
            <View style={styles.reconciled}>
              <Illustration name="reconciled" width={180} testID="transfer-reconciled" />
              <Txt variant="caption" tone="inkSoft" align="center">
                Both sides matched and confirmed.
              </Txt>
            </View>
          ) : null}
          <Txt variant="caption" tone="inkMuted">
            Money moved between your own accounts is not spending. {d.transfer.status === 'inferred_counterpart' ? 'Kharcha inferred the other side; confirm it if it is right.' : ''}
          </Txt>
          <View style={styles.actions}>
            {d.transfer.status !== 'user_confirmed' ? (
              <Button
                label="Confirm transfer"
                icon="check"
                haptics="none"
                onPress={() => run((ctx) => confirmTransfer(ctx, d.transfer!.id), 'Transfer confirmed', 'confirm')}
                testID="confirm-transfer"
              />
            ) : null}
            <Button
              kind="secondary"
              icon="unlink"
              label="Not a transfer"
              onPress={() => run((ctx) => unlinkTransfer(ctx, d.transfer!.id), 'Transfer unlinked; both sides count normally again')}
              testID="unlink-transfer"
            />
          </View>
        </>
      ) : null}

      <SectionHead title="Details" />
      <Fact term="Date" value={`${shortDate(tx.occurredAt, now)}, ${clockTime(tx.occurredAt)}`} mono />
      <Fact term={tx.direction === 'debit' ? 'Paid from' : 'Account'} value={accountLabel(account, l.institutions)} />
      {tx.direction === 'debit' && sentTo ? <Fact term="To" value={sentTo} selectable /> : null}
      {tx.flow === 'expense' || tx.flow === 'income' || isOffset ? (
        <Highlight watch={tx.categoryId}>
          <Fact term="Category" value={categoryName(tx.categoryId, l)} />
        </Highlight>
      ) : null}
      <Fact term="Type" value={KIND_LABEL[tx.kind]} />
      {tx.statementAt != null ? <Fact term="Statement date" value={shortDate(tx.statementAt, now)} mono /> : null}
      <Fact term="Recorded" value={originDetail(tx)} />
      {reference || tail ? <Fact term="Reference" value={reference ?? `••••${tail}`} mono selectable /> : null}
      {tx.note ? <Fact term="Note" value={tx.note} /> : null}
      {d.corrections > 0 ? <Fact term="Corrections" value={`${d.corrections} by you`} mono /> : null}
      {d.merchant && !(walletRemark && d.merchant.name === tx.counterparty) ? (
        <Button kind="quiet" icon="chevron" label={`About ${d.merchant.name}`} onPress={() => router.push(`/merchant/${d.merchant!.id}`)} />
      ) : null}

      {isOffset ? (
        <>
          <SectionHead title="Refund of" />
          {d.linkedExpense ? (
            <>
              <TransactionRow tx={d.linkedExpense} lookups={l} now={now} />
              <Button kind="secondary" icon="unlink" label="Unlink from this purchase" onPress={() => run((ctx) => unlinkOffset(ctx, tx.id), 'Refund unlinked')} />
            </>
          ) : (
            <>
              <Txt variant="body" tone="inkSoft">
                Not linked to a purchase. It reduces this month’s spending in its category.
              </Txt>
              <Button kind="secondary" icon="link" label="Link to a purchase" onPress={() => setEditing(editing === 'refund' ? null : 'refund')} testID="link-refund" />
              {editing === 'refund' ? (
                <Animated.View entering={m.enter}>
                  {candidates.status === 'ready' ? (
                    candidates.data.length ? (
                      candidates.data.map((c) => (
                        <TransactionRow key={c.id} tx={c} lookups={l} now={now} onPress={() => run((ctx) => linkRefund(ctx, tx.id, c.id), 'Refund linked to the purchase')} />
                      ))
                    ) : (
                      <Txt variant="body" tone="inkSoft">
                        No earlier purchases on this account.
                      </Txt>
                    )
                  ) : (
                    <LoadingRows rows={2} />
                  )}
                </Animated.View>
              ) : null}
            </>
          )}
        </>
      ) : null}

      {d.refunds.length > 0 ? (
        <>
          <SectionHead title="Refunds" />
          {d.refunds.map((r) => (
            <TransactionRow key={r.id} tx={r} lookups={l} now={now} />
          ))}
        </>
      ) : null}

      <SectionHead title="Correct" />
      {status.needsReview && !asked ? (
        <Button kind="secondary" icon="check" label="It’s right as recorded" onPress={() => run((ctx) => confirmTransaction(ctx, tx.id), 'Marked as checked', 'confirm')} testID="confirm-tx" />
      ) : null}

      <Button
        kind="quiet"
        icon="edit"
        label={editing === 'amount' ? 'Cancel amount change' : 'Correct the amount'}
        onPress={() => {
          setAmountText(formatMinor(tx.amountMinor, { currency: false }));
          setAmountError(null);
          setEditing(editing === 'amount' ? null : 'amount');
        }}
        testID="edit-amount"
      />
      {editing === 'amount' ? (
        <Animated.View entering={m.enter} style={styles.inline}>
          <Field
            label="Amount (NPR)"
            value={amountText}
            onChangeText={setAmountText}
            keyboardType="decimal-pad"
            mono
            error={amountError}
            hint={tx.transferId ? 'Both sides of the transfer are updated; any fee stays the same.' : undefined}
            testID="amount-input"
            autoFocus
          />
          <Button label="Save amount" onPress={saveAmount} testID="save-amount" />
        </Animated.View>
      ) : null}

      {(tx.flow === 'expense' || tx.flow === 'income') && !tx.transferId && !asked ? (
        <>
          <Button
            kind="quiet"
            icon="transfer"
            label={d.suggestedWallet ? 'Move to ' + d.suggestedWallet.name + ' as a transfer' : 'This moved money between my accounts'}
            onPress={() => {
              if (editing !== 'transfer' && d.suggestedWallet) setTransferTo(d.suggestedWallet.id);
              setEditing(editing === 'transfer' ? null : 'transfer');
            }}
            testID="mark-transfer"
          />
          {editing === 'transfer' ? (
            accountPicker
          ) : null}
        </>
      ) : null}

      {!tx.transferId && tx.flow !== 'refund' && tx.flow !== 'reversal' ? (
        <Button
          kind="quiet"
          icon={tx.flow === 'excluded' ? 'check' : 'minus'}
          label={tx.flow === 'excluded' ? 'Count it again' : 'Leave out of totals'}
          onPress={() =>
            run((ctx) => setExcluded(ctx, tx.id, tx.flow !== 'excluded'), tx.flow === 'excluded' ? 'Counted again' : 'Left out of totals')
          }
        />
      ) : null}

      <Rule style={styles.gap} />
      <Button kind="danger" icon="trash" label="Delete" onPress={confirmDelete} testID="delete-tx" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { gap: space.xs, paddingTop: space.sm },
  amountRow: { alignSelf: 'flex-start', marginHorizontal: -space.xs, paddingHorizontal: space.xs },
  struck: { textDecorationLine: 'line-through' },
  notice: { borderTopWidth: 1, borderBottomWidth: 1, paddingVertical: space.md, marginTop: space.lg, gap: space.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.md },
  inline: { gap: space.sm, paddingBottom: space.md },
  gap: { marginVertical: space.lg },
  reconciled: { alignItems: 'center', gap: space.xs, marginVertical: space.sm },
});
