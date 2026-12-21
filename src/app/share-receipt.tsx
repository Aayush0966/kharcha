import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, StyleSheet, ToastAndroid, View } from 'react-native';

import PdfText from '../../modules/kharcha-pdf-text';
import type { Id } from '../domain/models';
import { addMinor, formatMinor, minor } from '../domain/money';
import { clockTime, shortDate } from '../domain/time';
import { loadLookups } from '../features/loaders';
import { canAutoSaveReceipt, parseReceiptText, type SharedReceipt } from '../import/receipt';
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
  auto: boolean;
}

const PROVIDER_NAME = { esewa: 'eSewa', khalti: 'Khalti' } as const;

/**
 * Receipts shared from eSewa/Khalti. A confident, complete receipt with
 * exactly one matching wallet account is saved automatically, a toast
 * confirms it, and the app closes straight back to the wallet app — no
 * review tap needed. Anything ambiguous, failed, pending or unreadable
 * stays on this review screen; a duplicate reference is a no-op.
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
            error: 'Kharcha could not find an amount on this receipt. Add it manually instead.', auto: false,
          });
          continue;
        }
        const matching = receipt.provider
          ? active.filter((a) => a.institutionId === receipt.provider)
          : [];
        const wallet = matching[0] ?? active.find((a) => a.kind === 'wallet');
        const duplicate = await sharedReceiptExists(ctx, receipt.reference).catch(() => false);
        next.push({
          key: receipt.reference ?? `text-${index}`,
          receipt,
          error: null,
          accountId: wallet?.id ?? active[0]?.id ?? null,
          categoryId: receipt.categoryId,
          title: receipt.title ?? '',
          state: duplicate ? 'duplicate' : 'review',
          auto: !duplicate && canAutoSaveReceipt(receipt, matching.length),
        });
      }
      for (const [index, error] of errors.entries()) {
        next.push({ key: `error-${index}`, receipt: null, error, accountId: null, categoryId: null, title: '', state: 'review', auto: false });
      }
      // Auto-save every confident receipt; only leftovers need review.
      let addedMinor = minor(0);
      let addedCount = 0;
      let duplicateCount = 0;
      for (const item of next) {
        if (item.state === 'duplicate') duplicateCount += 1;
        if (!item.auto || !item.receipt || !item.accountId) continue;
        const receipt = item.receipt;
        const providerName = receipt.provider ? PROVIDER_NAME[receipt.provider] : 'Wallet';
        const result = await act((ledgerCtx) =>
          addSharedReceipt(ledgerCtx, {
            accountId: item.accountId!,
            amountMinor: receipt.amountMinor,
            occurredAt: receipt.occurredAt ?? Date.now(),
            categoryId: item.categoryId,
            counterparty: item.title.trim() || receipt.title,
            note: receipt.reference
              ? `${providerName} receipt · Ref ${receipt.reference}`
              : `${providerName} receipt`,
            reference: receipt.reference,
            provider: receipt.provider,
          }),
        ).catch(() => null);
        if (result?.ok && result.value.status === 'duplicate') {
          item.state = 'duplicate';
          duplicateCount += 1;
        } else if (result?.ok) {
          item.state = 'saved';
          addedCount += 1;
          addedMinor = addMinor(addedMinor, receipt.amountMinor);
        }
        // On failure the item stays in review below for a manual save.
      }
      const needsReview = next.some(
        (item) => item.state === 'review',
      );
      if (next.length > 0 && !needsReview) {
        const message =
          addedCount > 0
            ? `Added ${formatMinor(addedMinor)} to Kharcha`
            : 'Already added — this receipt is in Kharcha.';
        if (Platform.OS === 'android') {
          ToastAndroid.showWithGravity(message, ToastAndroid.LONG, ToastAndroid.BOTTOM);
        } else {
          snack(message);
        }
        // Give the toast a beat, then close back to the wallet app.
        setTimeout(() => {
          if (Platform.OS === 'android') BackHandler.exitApp();
          else router.back();
        }, 700);
        return;
      }
      if (addedCount > 0) snack(`Added ${formatMinor(addedMinor)} to Kharcha`);
      else if (duplicateCount > 0 && next.length > 1) snack('Already added — skipped duplicate receipt.');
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
        Confident receipts save automatically. Check anything left here, then save.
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
