import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import type { Id } from '../domain/models';
import { parseAmountToMinor } from '../domain/money';
import { formatLocalDate, parseLocalDate } from '../domain/time';
import { loadLookups } from '../features/loaders';
import { addExpense, addIncome, addTransfer, createCategory } from '../services/ledger';
import { useLedgerAction, useLedgerQuery } from '../state/useLedgerQuery';
import { useMotion } from '../theme/motion';
import { space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { Field } from '../ui/Field';
import { AccountPicker, CategoryPicker } from '../ui/Pickers';
import { SectionHead } from '../ui/Rule';
import { Screen, TopBar } from '../ui/Screen';
import { useSnack } from '../ui/Snackbar';
import { EmptyState, LoadingRows } from '../ui/States';
import { haptic } from '../ui/Tap';
import { Txt } from '../ui/Text';

const ENTRY_TYPES = ['expense', 'income', 'transfer'] as const;
type EntryType = (typeof ENTRY_TYPES)[number];

/** Manual entry (Phase 1 behaviour, Phase 2 design). All rules live in the ledger service. */
export default function AddScreen() {
  const m = useMotion();
  const snack = useSnack();
  const act = useLedgerAction();
  const q = useLedgerQuery(loadLookups, [], 'lookups');
  // The Quick add widget opens this screen on the right type.
  const params = useLocalSearchParams<{ type?: string }>();
  const [type, setType] = useState<EntryType>(() => ENTRY_TYPES.find((t) => t === params.type) ?? 'expense');
  const [amount, setAmount] = useState('');
  const [fee, setFee] = useState('');
  const [accountId, setAccountId] = useState<Id | null>(null);
  const [toAccountId, setToAccountId] = useState<Id | null>(null);
  const [categoryId, setCategoryId] = useState<Id | null>(null);
  const [counterparty, setCounterparty] = useState('');
  const [date, setDate] = useState(() => formatLocalDate(Date.now()));
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  if (q.status !== 'ready') {
    return (
      <Screen header={<TopBar title="Add" />}>
        <LoadingRows />
      </Screen>
    );
  }
  const accounts = [...q.data.accounts.values()].filter((a) => !a.archived);
  if (accounts.length === 0) {
    return (
      <Screen header={<TopBar title="Add" />}>
        <EmptyState
          title="Add an account first"
          art="connect"
          body="Every transaction belongs to a bank account, wallet or cash."
          action={{ label: 'Add an account', onPress: () => router.replace('/account/new') }}
        />
      </Screen>
    );
  }
  const account = accountId ?? accounts[0]!.id;
  const selectedCategory = categoryId && q.data.categories.get(categoryId)?.kind === type ? categoryId : null;

  const save = async () => {
    const next: Record<string, string> = {};
    const amountMinor = parseAmountToMinor(amount);
    if (amountMinor === null || amountMinor <= 0) next.amount = 'Enter an amount like 1,250 or 1250.50';
    const occurredAt = parseLocalDate(date);
    if (occurredAt === null) next.date = 'Use the form 2026-12-10';
    let feeMinor = 0;
    if (type === 'transfer') {
      if (!toAccountId) next.to = 'Choose the account that received it';
      if (fee.trim() !== '') {
        const f = parseAmountToMinor(fee);
        if (f === null) next.fee = 'Fee is not a valid amount';
        else feeMinor = f;
      }
    }
    setErrors(next);
    if (Object.keys(next).length > 0 || amountMinor === null || occurredAt === null) return;
    setBusy(true);
    const r = await act(async (ctx) => {
      if (type === 'transfer') {
        await addTransfer(ctx, { fromAccountId: account, toAccountId: toAccountId!, amountMinor, feeMinor, occurredAt, note });
        return;
      }
      await (type === 'expense' ? addExpense : addIncome)(ctx, {
        accountId: account,
        amountMinor,
        occurredAt,
        categoryId: selectedCategory,
        counterparty,
        note,
      });
    });
    setBusy(false);
    if (!r.ok) {
      setErrors({ form: r.error });
      return;
    }
    haptic('confirm');
    snack(type === 'transfer' ? 'Transfer recorded. It does not count as spending.' : 'Saved');
    router.back();
  };

  return (
    <Screen
      header={<TopBar title="Add a transaction" />}
      footer={
        <View style={styles.footer}>
          <Button label="Save" onPress={save} busy={busy} stretch testID="save" />
        </View>
      }
      testID="add-screen"
    >
      <View style={styles.types} accessibilityRole="radiogroup">
        <Chip label="Spending" selected={type === 'expense'} onPress={() => setType('expense')} testID="type-expense" />
        <Chip label="Income" selected={type === 'income'} onPress={() => setType('income')} testID="type-income" />
        <Chip label="Transfer" selected={type === 'transfer'} onPress={() => setType('transfer')} testID="type-transfer" />
      </View>

      <Animated.View entering={m.rise()} style={{ marginTop: space.md }}>
        <Card>
      <Field
        label="Amount (NPR)"
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="0"
        large
        mono
        error={errors.amount}
        testID="amount"
      />
        </Card>
      </Animated.View>

      {type === 'transfer' ? (
        <Animated.View entering={m.rise(1)} key="transfer">
          <Txt variant="caption" tone="inkSoft">
            Transfers between your accounts don’t count as spending.
          </Txt>
          <SectionHead title="From" />
          <AccountPicker label="From account" accounts={accounts} institutions={q.data.institutions} value={account} onChange={setAccountId} />
          <SectionHead title="To" />
          <AccountPicker
            label="To account"
            accounts={accounts}
            institutions={q.data.institutions}
            exclude={account}
            value={toAccountId}
            onChange={setToAccountId}
          />
          {errors.to ? (
            <Txt variant="caption" tone="danger">
              {errors.to}
            </Txt>
          ) : null}
          <Field label="Fee charged (optional)" value={fee} onChangeText={setFee} keyboardType="decimal-pad" mono error={errors.fee} hint="A fee counts as spending." />
        </Animated.View>
      ) : (
        <Animated.View entering={m.rise(1)} key="single">
          <Field
            label={type === 'expense' ? 'Paid to' : 'Received from'}
            value={counterparty}
            onChangeText={setCounterparty}
            placeholder={type === 'expense' ? 'e.g. Bhatbhateni' : 'e.g. Employer'}
            testID="counterparty"
          />
          <SectionHead title="Account" />
          <AccountPicker label="Account" accounts={accounts} institutions={q.data.institutions} value={account} onChange={setAccountId} />
          <SectionHead title="Category" />
          <Txt variant="caption" tone="inkMuted">
            Optional · Suggest from payee
          </Txt>
          <CategoryPicker
            categories={[...q.data.categories.values()]}
            kind={type === 'income' ? 'income' : 'expense'}
            value={selectedCategory}
            onChange={(c) => setCategoryId(c === selectedCategory ? null : c)}
            onCreate={async (name) => {
              const result = await act((ctx) => createCategory(ctx, name, type));
              if (result.ok) setCategoryId(result.value.id);
              return result;
            }}
          />
        </Animated.View>
      )}

      <Field label="Date" value={date} onChangeText={setDate} mono error={errors.date} hint="Nepal time, YYYY-MM-DD" testID="date" />
      <Field label="Note (optional)" value={note} onChangeText={setNote} multiline maxLength={500} />
      {errors.form ? (
        <Txt variant="body" tone="danger" accessibilityRole="alert">
          {errors.form}
        </Txt>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  types: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', marginTop: space.sm },
  footer: { paddingHorizontal: space.xl, paddingTop: space.sm },
});
