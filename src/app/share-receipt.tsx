import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import PdfText from '../../modules/kharcha-pdf-text';
import type { Id } from '../domain/models';
import { formatMinor } from '../domain/money';
import { clockTime, shortDate } from '../domain/time';
import { loadLookups } from '../features/loaders';
import { parseReceiptText, type SharedReceipt } from '../import/receipt';
import { takePendingSharedReceipt } from '../import/sharedReceiptStore';
import { addSharedReceipt, sharedReceiptExists } from '../services/ledger';
import { useLedger } from '../state/LedgerProvider';
import { useLedgerAction, useLedgerQuery } from '../state/useLedgerQuery';
import { space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Field } from '../ui/Field';
import { AccountPicker, CategoryPicker } from '../ui/Pickers';
import { SectionHead } from '../ui/Rule';
import { Screen, TopBar } from '../ui/Screen';
import { useSnack } from '../ui/Snackbar';
import { EmptyState, LoadingRows } from '../ui/States';
import { Txt } from '../ui/Text';

type ItemState = 'review' | 'saved' | 'duplicate';

interface Item {
  key: string;
  receipt: SharedReceipt | null;
  error: string | null;
  accountId: Id | null;
  categoryId: Id | null;
  title: string;
  state: ItemState;
}

const PROVIDER_NAME = { esewa: 'eSewa', khalti: 'Khalti' } as const;

/**
 * Review screen for receipts shared from eSewa/Khalti. Nothing is saved
 * until the user confirms each receipt; a reference code that is already
 * in the ledger is shown as already added instead of being saved again.
 */
export default function ShareReceiptScreen() {
  const snack = useSnack();
  const act = useLedgerAction();
  const { ctx } = useLedger();
  const q = useLedgerQuery(loadLookups, [], 'lookups');
  const [items, setItems] = useState<Item[] | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const started = useRef(false);

  const accounts = q.status === 'ready' ? [...q.data.accounts.values()].filter((a) => !a.archived) : [];

  useEffect(() => {
    if (started.current || q.status !== 'ready') return;
    started.current = true;
    void (async () => {
      const payload = takePendingSharedReceipt();
      if (!payload) {
        setItems([]);
        return;
      }
      const texts: string[] = [];
      const errors: string[] = [];
      for (const uri of payload.uris) {
        try {
          if (!PdfText) throw new Error('PDF reading is not available in this build.');
          texts.push((await PdfText.extractText(uri, null)).text);
        } catch (e) {
          errors.push(
            e instanceof Error && /password/i.test(e.message)
              ? 'This receipt PDF is password-protected, so Kharcha cannot read it.'
              : 'Kharcha could not read this receipt PDF.',
          );
        }
      }
      if (payload.text) texts.push(payload.text);

      const lookups = q.data;
      const active = [...lookups.accounts.values()].filter((a) => !a.archived);
      const next: Item[] = [];
      for (const [index, text] of texts.entries()) {
        const receipt = parseReceiptText(text);
        if (!receipt) {
          next.push({
            key: `text-${index}`, receipt: null, accountId: null, categoryId: null, title: '', state: 'review',
            error: 'Kharcha could not find an amount on this receipt. Add it manually instead.',
          });
          continue;
        }
        const wallet = receipt.provider
          ? active.find((a) => a.institutionId === receipt.provider) ??
            active.find((a) => a.kind === 'wallet')
          : active.find((a) => a.kind === 'wallet');
        const duplicate = await sharedReceiptExists(ctx, receipt.reference).catch(() => false);
        next.push({
          key: receipt.reference ?? `text-${index}`,
          receipt,
          error: null,
          accountId: wallet?.id ?? active[0]?.id ?? null,
          categoryId: receipt.categoryId,
          title: receipt.title ?? '',
          state: duplicate ? 'duplicate' : 'review',
        });
      }
      for (const [index, error] of errors.entries()) {
        next.push({ key: `error-${index}`, receipt: null, error, accountId: null, categoryId: null, title: '', state: 'review' });
      }
      setItems(next);
    })();
    // Runs once, when account lookups are ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.status]);

  if (q.status !== 'ready' || items === null) {
    return (
      <Screen header={<TopBar title="Shared receipt" />}>
        <LoadingRows />
      </Screen>
    );
  }

  if (items.length === 0) {
    return (
      <Screen header={<TopBar title="Shared receipt" />}>
        <EmptyState
          title="No receipt waiting"
          art="connect"
          body="In eSewa or Khalti, open a transaction, tap Share, and choose Kharcha. The receipt opens here for you to check before it is saved."
          action={{ label: 'Done', onPress: () => router.back() }}
        />
      </Screen>
    );
  }

  const patch = (key: string, change: Partial<Item>) =>
    setItems((current) => current?.map((item) => (item.key === key ? { ...item, ...change } : item)) ?? current);

  const save = async (item: Item) => {
    const receipt = item.receipt;
    if (!receipt || !item.accountId) return;
    setBusyKey(item.key);
    const providerName = receipt.provider ? PROVIDER_NAME[receipt.provider] : 'Wallet';
    const note = receipt.reference ? `${providerName} receipt · Ref ${receipt.reference}` : `${providerName} receipt`;
    const result = await act((ledgerCtx) =>
      addSharedReceipt(ledgerCtx, {
        accountId: item.accountId!,
        amountMinor: receipt.amountMinor,
        occurredAt: receipt.occurredAt ?? Date.now(),
        categoryId: item.categoryId,
        counterparty: item.title.trim() || receipt.title,
        note,
        reference: receipt.reference,
        provider: receipt.provider,
      }),
    );
    setBusyKey(null);
    if (!result.ok) {
      patch(item.key, { error: result.error });
      return;
    }
    if (result.value.status === 'duplicate') {
      patch(item.key, { state: 'duplicate', error: null });
      snack('Already added — this receipt is in Kharcha.');
    } else {
      patch(item.key, { state: 'saved', error: null });
      snack('Saved');
    }
  };

  return (
    <Screen header={<TopBar title="Shared receipt" />} testID="share-receipt-screen">
      <Txt variant="body" tone="inkSoft">
        Check each receipt, then save. Nothing is added until you confirm.
      </Txt>
      {items.map((item) => {
        const receipt = item.receipt;
        if (!receipt) {
          return (
            <Card key={item.key} style={styles.card}>
              <Txt variant="body" tone="danger" accessibilityRole="alert">{item.error}</Txt>
              <Button kind="quiet" label="Add manually" onPress={() => router.push('/add')} />
            </Card>
          );
        }
        const providerName = receipt.provider ? PROVIDER_NAME[receipt.provider] : 'Wallet';
        const blocked = receipt.status === 'failed' || receipt.status === 'pending';
        return (
          <Card key={item.key} style={styles.card}>
            <Txt variant="caption" tone="inkMuted">
              {providerName} receipt{receipt.reference ? ` · Ref ${receipt.reference}` : ''}
            </Txt>
            <Txt variant="headline">{formatMinor(receipt.amountMinor)}</Txt>
            <Txt variant="body" tone="inkSoft">
              {receipt.occurredAt
                ? `${shortDate(receipt.occurredAt)}${receipt.hasTime ? ` · ${clockTime(receipt.occurredAt)}` : ''} Nepal time`
                : 'No date on the receipt — saved with today’s date'}
              {receipt.status !== 'unknown' ? ` · ${receipt.status}` : ''}
            </Txt>

            {item.state === 'duplicate' ? (
              <Txt variant="bodyStrong" accessibilityRole="alert">
                Already added — this receipt is in Kharcha, so it was not saved again.
              </Txt>
            ) : item.state === 'saved' ? (
              <Txt variant="bodyStrong">Saved to your spending.</Txt>
            ) : blocked ? (
              <Txt variant="body" tone="danger" accessibilityRole="alert">
                This payment is {receipt.status}, so it is not saved as spending.
              </Txt>
            ) : accounts.length === 0 ? (
              <>
                <Txt variant="body">Add your {providerName} wallet account first, then share the receipt again.</Txt>
                <Button label="Add an account" onPress={() => router.push('/account/new')} />
              </>
            ) : (
              <>
                <Field
                  label="Paid to / for"
                  value={item.title}
                  onChangeText={(title) => patch(item.key, { title })}
                  placeholder={`e.g. ${providerName} payment`}
                  testID={`receipt-title-${item.key}`}
                />
                <SectionHead title="Account" />
                <AccountPicker
                  label="Account"
                  accounts={accounts}
                  institutions={q.data.institutions}
                  value={item.accountId}
                  onChange={(accountId) => patch(item.key, { accountId })}
                />
                <SectionHead title="Category" />
                <CategoryPicker
                  categories={[...q.data.categories.values()]}
                  kind="expense"
                  value={item.categoryId}
                  onChange={(categoryId) => patch(item.key, { categoryId: categoryId === item.categoryId ? null : categoryId })}
                />
                {item.error ? (
                  <Txt variant="body" tone="danger" accessibilityRole="alert">{item.error}</Txt>
                ) : null}
                <View style={styles.save}>
                  <Button
                    label="Save expense"
                    onPress={() => void save(item)}
                    busy={busyKey === item.key}
                    disabled={!item.accountId}
                    stretch
                    testID={`receipt-save-${item.key}`}
                  />
                </View>
              </>
            )}
          </Card>
        );
      })}
      <View style={styles.save}>
        <Button kind="quiet" label="Done" onPress={() => router.back()} stretch />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: space.md, gap: space.sm },
  save: { marginTop: space.md },
});
