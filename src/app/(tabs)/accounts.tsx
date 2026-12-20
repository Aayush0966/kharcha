import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { sumMinor, ZERO } from '../../domain/money';
import { useMotion } from '../../theme/motion';
import { AmountsToggle } from '../../ui/AmountsToggle';
import { AnimatedAmount } from '../../ui/AnimatedAmount';
import { loadAccounts } from '../../features/loaders';
import { phoneLabel } from '../../features/phones/PhoneEditor';
import { useMoney } from '../../state/amountVisibility';
import { useLedgerQuery } from '../../state/useLedgerQuery';
import { useMonth } from '../../state/useMonth';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { SectionHead } from '../../ui/Rule';
import { ProviderMark } from '../../ui/ProviderMark';
import { SummaryPage } from '../../ui/SummaryPage';
import { ErrorState, LoadingRows } from '../../ui/States';
import { Tap } from '../../ui/Tap';
import { Txt } from '../../ui/Text';

const KIND_NAME = { bank_account: 'Bank', wallet: 'Wallet', card: 'Card', cash: 'Cash', other: 'Other' } as const;

export default function AccountsScreen() {
  const { palette } = useTheme();
  const month = useMonth();
  const m = useMotion();
  const money = useMoney();
  const [showArchived, setShowArchived] = useState(false);
  const q = useLedgerQuery((ctx) => loadAccounts(ctx, month.period), [month.period.from], `accounts:${month.period.from}`);
  const add = <Button kind="quiet" icon="plus" label="Add" onPress={() => router.push('/account/new')} testID="accounts-add" />;

  const header = (
    <View style={styles.header}>
      <Txt variant="title" accessibilityRole="header" style={styles.title}>Accounts</Txt>
      {add}
    </View>
  );

  if (q.status !== 'ready') {
    return (
      <SummaryPage header={header} summary={null}>
        {q.status === 'error' ? <ErrorState message={q.error} onRetry={q.reload} /> : <LoadingRows />}
      </SummaryPage>
    );
  }
  const d = q.data;
  const active = d.accounts.filter((a) => !a.archived);
  const archived = d.accounts.filter((a) => a.archived);

  return (
    <SummaryPage header={header} testID="accounts-screen"
      summary={active.length ? (
        <View style={{ gap: space.xs }}>
          <AmountsToggle label="Combined balance" />
          <AnimatedAmount value={sumMinor(active.map(a => d.balances.get(a.id) ?? ZERO))} />
        </View>
      ) : null}>

      {active.length === 0 ? (
        <View style={styles.start}>
          <Txt variant="headline">No accounts yet</Txt>
          <Txt tone="inkSoft">Add the bank accounts, wallets and cash you use. Only you can confirm which accounts are yours.</Txt>
          <Button label="Add an account" icon="plus" onPress={() => router.push('/account/new')} stretch />
        </View>
      ) : (
        <>
          <SectionHead title="Balances" trailing={<Button kind="quiet" label="Insights" icon="bars" onPress={() => router.push('/analytics')} />} />
          {active.map((a, index) => {
            const act = d.activity.get(a.id);
            const inst = a.institutionId ? d.lookups.institutions.get(a.institutionId) : undefined;
            const phones = d.links.filter((l) => l.accountId === a.id).length;
            return (
              <Animated.View key={a.id} entering={m.rise(index)} style={[styles.surface, { backgroundColor: palette.raised, borderColor: palette.rule }]}>
                <Tap
                  accessibilityRole="button"
                  accessibilityHint="Opens account"
                  onPress={() => router.push(`/account/${a.id}`)}
                  pressTint
                  pressScale={1}
                  style={styles.row}
                  testID={`account-row-${a.id}`}
                >
                  <ProviderMark id={a.institutionId} size={40} />
                  <View style={styles.flex}>
                    <Txt variant="bodyStrong" numberOfLines={1}>
                      {a.name}
                      {a.numberHint ? <Txt variant="meta" tone="inkMuted">{`  ··${a.numberHint}`}</Txt> : null}
                    </Txt>
                    <Txt variant="caption" tone="inkMuted" numberOfLines={2}>
                      {[KIND_NAME[a.kind], inst?.name, act?.transactionCount ? `${act.transactionCount} this month` : 'quiet this month', phones ? `${phones} phone link${phones > 1 ? 's' : ''}` : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </Txt>
                    {act && act.needsReviewCount > 0 ? (
                      <Txt variant="meta" tone="review">
                        {act.needsReviewCount} to check
                      </Txt>
                    ) : null}
                  </View>
                  <View style={styles.right}>
                    <Txt variant="amount" numberOfLines={1} adjustsFontSizeToFit>{money(d.balances.get(a.id) ?? ZERO)}</Txt>

                  </View>
                </Tap>
              </Animated.View>
            );
          })}
          <Txt variant="caption" tone="inkMuted" style={styles.note}>
            Based on recorded transactions and opening balances.
          </Txt>
        </>
      )}

      <SectionHead title="Phones & SIMs" trailing={<Button kind="quiet" label="Manage" onPress={() => router.push('/phones')} haptics="none" />} />
      {d.phones.length === 0 ? (
        <Txt variant="body" tone="inkSoft">
          Add the SIMs that receive bank alerts. With two SIMs, each bank may text a different number.
        </Txt>
      ) : (
        d.phones.map((p) => (
          <View key={p.id} style={styles.phone}>
            <Icon name="phone" size={20} color={palette.inkSoft} />
            <Txt variant="body">{phoneLabel(p)}</Txt>
          </View>
        ))
      )}


      {archived.length > 0 ? (
        <>
          <Button kind="quiet" label={showArchived ? 'Hide archived' : `Archived (${archived.length})`} onPress={() => setShowArchived((v) => !v)} />
          {showArchived
            ? archived.map((a) => (
                <Tap key={a.id} accessibilityRole="button" onPress={() => router.push(`/account/${a.id}`)} style={styles.row}>
                  <Txt variant="body" tone="inkMuted">
                    {a.name}
                  </Txt>
                </Tap>
              ))
            : null}
        </>
      ) : null}
    </SummaryPage>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: space.xl, paddingRight: space.lg },
  title: { fontSize: 30, lineHeight: 38, flexShrink: 1 },
  start: { paddingTop: space.xl, gap: space.md },
  flex: { flex: 1, gap: 2 },
  surface: { paddingHorizontal: space.md, marginBottom: space.sm, borderRadius: 20, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md },
  right: { maxWidth: '47%', alignItems: 'flex-end' },
  phone: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 40 },
  note: { marginTop: space.sm },
});
