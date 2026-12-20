import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Switch, View } from 'react-native';

import type { PhoneRelation } from '../../domain/models';
import { formatMinor, parseAmountToMinor } from '../../domain/money';
import { formatLocalDate } from '../../domain/time';
import { AccountSummary } from '../../features/accounts/AccountSummary';
import { useMonth } from '../../state/useMonth';
import { loadAccount } from '../../features/loaders';
import { phoneLabel } from '../../features/phones/PhoneEditor';
import { linkPhone, setAccountArchived, updateAccount } from '../../services/manage';
import { useMoney } from '../../state/amountVisibility';
import { useLedgerAction, useLedgerQuery } from '../../state/useLedgerQuery';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Fact } from '../../ui/Facts';
import { Field } from '../../ui/Field';
import { Highlight } from '../../ui/Highlight';
import { Rule, SectionHead } from '../../ui/Rule';
import { Screen, TopBar } from '../../ui/Screen';
import { useSnack } from '../../ui/Snackbar';
import { EmptyState, LoadingRows } from '../../ui/States';
import { Txt } from '../../ui/Text';
import { TransactionRow } from '../../ui/TransactionRow';

const RELATIONS: { relation: PhoneRelation; label: string }[] = [
  { relation: 'receives_alerts', label: 'Gets this account’s messages' },
  { relation: 'wallet_login', label: 'Wallet login number' },
];

const KIND_NAME = { bank_account: 'Bank account', wallet: 'Wallet', card: 'Card', cash: 'Cash', other: 'Other' } as const;

export default function AccountScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { palette } = useTheme();
  const act = useLedgerAction();
  const snack = useSnack();
  const money = useMoney();
  const { now, period } = useMonth();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [hint, setHint] = useState('');
  const [opening, setOpening] = useState('');
  const [error, setError] = useState<string | null>(null);
  const q = useLedgerQuery((ctx) => loadAccount(ctx, id, period), [id, period.from], `account:${id}:${period.from}`);

  if (q.status !== 'ready') {
    return (
      <Screen header={<TopBar title="Account" />}>
        <LoadingRows />
      </Screen>
    );
  }
  if (!q.data) {
    return (
      <Screen header={<TopBar title="Account" />}>
        <EmptyState title="Not found" body="This account no longer exists." />
      </Screen>
    );
  }
  const d = q.data;
  const a = d.account;
  const inst = a.institutionId ? d.lookups.institutions.get(a.institutionId) : undefined;

  const startEdit = () => {
    setName(a.name);
    setHint(a.numberHint ?? '');
    setOpening(formatMinor(a.openingBalanceMinor, { currency: false }));
    setError(null);
    setEditing(true);
  };
  const save = async () => {
    const openingMinor = parseAmountToMinor(opening || '0');
    if (openingMinor === null) return setError('Opening balance is not a valid amount');
    const r = await act((ctx) => updateAccount(ctx, a.id, { name, numberHint: hint || null, openingBalanceMinor: openingMinor }));
    if (!r.ok) return setError(r.error);
    setEditing(false);
    snack('Account updated');
  };
  const archive = () => {
    if (a.archived) {
      void act((ctx) => setAccountArchived(ctx, a.id, false)).then(() => snack('Account restored'));
      return;
    }
    Alert.alert('Archive this account?', 'Its history stays in your totals. It stops appearing in pickers and in transfer matching.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Archive',
        style: 'destructive',
        onPress: () => void act((ctx) => setAccountArchived(ctx, a.id, true)).then(() => snack('Account archived')),
      },
    ]);
  };

  return (
    <Screen
      header={<TopBar title="Account" trailing={!editing ? <Button kind="quiet" icon="edit" label="Edit" onPress={startEdit} testID="edit-account" /> : null} />}
      testID="account-screen"
    >
      <Txt variant="headline">{a.name}</Txt>
      <Txt variant="caption" tone="inkMuted">
        {[inst?.name, a.numberHint ? `··${a.numberHint}` : null, a.archived ? 'Archived' : null].filter(Boolean).join(' · ') || 'Your account'}
      </Txt>
      <Highlight watch={d.balance} style={styles.balance}>
        <Txt variant="display" testID="account-balance">
          {money(d.balance)}
        </Txt>
        <Txt variant="caption" tone="inkMuted">
          Opening balance plus everything recorded here
        </Txt>
      </Highlight>

      {editing ? (
        <View>
          <Field label="Name" value={name} onChangeText={setName} testID="edit-name" />
          <Field label="Last digits" value={hint} onChangeText={(t) => setHint(t.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" mono />
          <Field label="Opening balance" value={opening} onChangeText={setOpening} keyboardType="decimal-pad" mono error={error} />
          <View style={styles.row}>
            <Button label="Save" onPress={save} testID="save-account" />
            <Button kind="quiet" label="Cancel" onPress={() => setEditing(false)} />
          </View>
        </View>
      ) : (
        <>
          <AccountSummary report={d.report} accountId={id} />
          <SectionHead title="Details" />
          <Fact term="Type" value={KIND_NAME[a.kind]} />
          <Fact term="Institution" value={inst?.name ?? 'Not set'} />
          <Fact term={a.openingBalanceAt === null ? "Opening" : `Opening · ${formatLocalDate(a.openingBalanceAt)}`} value={money(a.openingBalanceMinor)} mono />
        </>
      )}

      <SectionHead title="Phones" />
      {d.phones.length === 0 ? (
        <Button kind="secondary" icon="phone" label="Add your phones and SIMs" onPress={() => router.push('/phones')} />
      ) : (
        d.phones.map((p) => (
          <View key={p.id} style={styles.phoneBlock}>
            <Txt variant="bodyStrong">{phoneLabel(p)}</Txt>
            {RELATIONS.filter((r) => r.relation === 'receives_alerts' || a.kind === 'wallet').map((r) => {
              const on = d.links.some((l) => l.phoneId === p.id && l.relation === r.relation);
              return (
                <View key={r.relation} style={styles.switchRow}>
                  <Txt variant="body" style={styles.flex}>
                    {r.label}
                  </Txt>
                  <Switch
                    value={on}
                    accessibilityLabel={`${p.label}: ${r.label}`}
                    onValueChange={(v) => void act((ctx) => linkPhone(ctx, { accountId: a.id, phoneId: p.id, relation: r.relation }, v))}
                    trackColor={{ true: palette.accent, false: palette.ruleStrong }}
                    thumbColor={palette.raised}
                    testID={`link-${p.id}-${r.relation}`}
                  />
                </View>
              );
            })}
            <Rule />
          </View>
        ))
      )}
      <Txt variant="caption" tone="inkMuted">
        Links help sort messages when you use two SIMs. They never decide whether an account is yours.
      </Txt>

      <SectionHead title="Recent" />
      {d.recent.length === 0 ? (
        <Txt variant="body" tone="inkSoft">
          Nothing recorded on this account yet.
        </Txt>
      ) : (
        d.recent.map((tx) => (
          <View key={tx.id}>
            <TransactionRow tx={tx} lookups={d.lookups} now={now} showAccount={false} />
            <Rule />
          </View>
        ))
      )}

      <View style={styles.danger}>
        <Button kind={a.archived ? 'secondary' : 'danger'} label={a.archived ? 'Restore account' : 'Archive account'} onPress={archive} testID="archive-account" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  balance: { marginTop: space.lg, alignSelf: 'flex-start' },
  row: { flexDirection: 'row', gap: space.sm },
  phoneBlock: { paddingTop: space.md },
  switchRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: space.md },
  danger: { marginTop: space.xxl },
});
