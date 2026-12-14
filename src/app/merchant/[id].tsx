import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { shortDate } from '../../domain/time';
import { loadMerchant } from '../../features/loaders';
import { categoryName } from '../../features/present';
import { setMerchantCategory } from '../../services/manage';
import { useLedgerAction, useLedgerQuery } from '../../state/useLedgerQuery';
import { Button } from '../../ui/Button';
import { Fact } from '../../ui/Facts';
import { Highlight } from '../../ui/Highlight';
import { CategoryPicker } from '../../ui/Pickers';
import { Rule, SectionHead } from '../../ui/Rule';
import { Screen, TopBar } from '../../ui/Screen';
import { useSnack } from '../../ui/Snackbar';
import { EmptyState, LoadingRows } from '../../ui/States';
import { Txt } from '../../ui/Text';
import { TransactionRow } from '../../ui/TransactionRow';

export default function MerchantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const act = useLedgerAction();
  const snack = useSnack();
  const [now] = useState(() => Date.now());
  const [picking, setPicking] = useState(false);
  const q = useLedgerQuery((ctx) => loadMerchant(ctx, id), [id], `merchant:${id}`);

  if (q.status !== 'ready') {
    return (
      <Screen header={<TopBar title="Merchant" />}>
        <LoadingRows />
      </Screen>
    );
  }
  if (!q.data) {
    return (
      <Screen header={<TopBar title="Merchant" />}>
        <EmptyState title="Not found" body="This merchant no longer exists." />
      </Screen>
    );
  }
  const { merchant, aliases, stats, recent, lookups } = q.data;
  return (
    <Screen header={<TopBar title="Merchant" />} testID="merchant-screen">
      <Txt variant="headline">{merchant.name}</Txt>
      <SectionHead title="What Kharcha knows" />
      <Highlight watch={merchant.defaultCategoryId}>
        <Fact term="Usual category" value={categoryName(merchant.defaultCategoryId, lookups)} />
      </Highlight>
      <Fact term="Payments" value={String(stats.count)} mono />
      {stats.firstAt ? <Fact term="First seen" value={shortDate(stats.firstAt, now)} mono /> : null}
      {stats.lastAt ? <Fact term="Last seen" value={shortDate(stats.lastAt, now)} mono /> : null}
      <Fact term="Also written as" value={aliases.map((a) => a.alias).join(', ') || '—'} />
      <Button kind="quiet" icon="edit" label={picking ? 'Close' : 'Change usual category'} onPress={() => setPicking((p) => !p)} testID="merchant-category" />
      {picking ? (
        <CategoryPicker
          categories={[...lookups.categories.values()]}
          kind="expense"
          value={merchant.defaultCategoryId}
          onChange={async (c) => {
            const r = await act((ctx) => setMerchantCategory(ctx, merchant.id, c));
            snack(r.ok ? 'Future payments here use this category' : r.error);
            if (r.ok) setPicking(false);
          }}
        />
      ) : null}
      <Txt variant="caption" tone="inkMuted">
        Changing the usual category affects future payments. Correct past ones individually.
      </Txt>
      <SectionHead title="Payments" />
      {recent.map((tx) => (
        <View key={tx.id}>
          <TransactionRow tx={tx} lookups={lookups} now={now} />
          <Rule />
        </View>
      ))}
    </Screen>
  );
}
