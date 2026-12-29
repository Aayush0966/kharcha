import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import PdfText, { type SharedReceiptPayload } from '../../modules/kharcha-pdf-text';
import { noteAppEvent } from '../diagnostics/appLog';
import type { Id, Transaction } from '../domain/models';
import { formatMinor, minor } from '../domain/money';
import { clockTime, shortDate } from '../domain/time';
import { loadLookups } from '../features/loaders';
import { discardCached } from '../import/deviceFiles';
import { receiptCategory, receiptCounterparty, type ReceiptDirection } from '../import/receipt';
import { screenshotText } from '../import/screenshot';
import { takePendingSharedReceipt } from '../import/sharedReceiptStore';
import { prepareReceipt, saveReceipt, type PreparedReceipt, type ReceiptChoice, type ReceiptResult, type ReceiptSource } from '../services/receipts';
import { useLedger } from '../state/LedgerProvider';
import { useLedgerAction, useLedgerQuery } from '../state/useLedgerQuery';
import { space } from '../theme/tokens';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Chip } from '../ui/Chip';
import { Field } from '../ui/Field';
import { AccountPicker, CategoryPicker } from '../ui/Pickers';
import { SectionHead } from '../ui/Rule';
import { Screen, TopBar } from '../ui/Screen';
import { EmptyState, ErrorState, LoadingRows } from '../ui/States';
import { Txt } from '../ui/Text';

type ItemState = 'review' | 'saved' | 'merged' | 'duplicate';

interface Item extends PreparedReceipt {
  key: string;
  state: ItemState;
  error: string | null;
  /** A recorded payment that looks like this one; the user decides. */
  similar: Transaction | null;
}

const PROVIDER_NAME = { esewa: 'eSewa', khalti: 'Khalti' } as const;
const DONE_TEXT: Record<Exclude<ItemState, 'review'>, string> = {
  saved: 'Saved.',
  merged: 'Added to the payment Kharcha had already recorded.',
  duplicate: 'Already in Kharcha, so it was not saved again.',
};

const providerName = (item: Item) => (item.receipt?.provider ? PROVIDER_NAME[item.receipt.provider] : 'Payment');

const unreadable = (key: string, error: string): Item => ({
  key, error, state: 'review', similar: null, sourceId: '', receipt: null, direction: null, accountId: null,
  counterparty: '', categoryId: null, duplicate: false, auto: false,
});

const choiceOf = (item: Item, match?: ReceiptChoice['match']): ReceiptChoice => ({
  sourceId: item.sourceId,
  receipt: item.receipt!,
  direction: item.direction!,
  accountId: item.accountId!,
  counterparty: item.counterparty.trim() || null,
  categoryId: item.categoryId,
  match,
});

const settled = (item: Item, result: ReceiptResult): Item =>
  result.status === 'ask' ? { ...item, similar: result.similar } : { ...item, state: result.status, transactionId: result.transactionId, similar: null, error: null };

/** Reads every shared file or text. The cached copy is deleted as soon as it has been read. */
async function readShared({ uris, images, text, failed = false }: SharedReceiptPayload) {
  const texts: { source: ReceiptSource; text: string }[] = [];
  const errors: string[] = failed ? ['Some files could not be opened. Share the receipt again or send a screenshot.'] : [];
  for (const uri of uris) {
    try {
      if (!PdfText) throw new Error('PDF reading is not available in this build.');
      const pdf = await PdfText.extractText(uri, null);
      if (pdf.text.trim()) texts.push({ source: 'pdf', text: pdf.text });
      else if (pdf.pages === 1 && PdfText.extractReceiptPage) {
        // Keep OCR on the manual confirmation path even for a PDF.
        texts.push({ source: 'image', text: screenshotText(await PdfText.extractReceiptPage(uri)) });
      } else errors.push('No readable PDF text. Share a screenshot of the receipt.');
    } catch (e) {
      errors.push(e instanceof Error && /password/i.test(e.message)
        ? 'This receipt PDF is password-protected, so Kharcha cannot read it.'
        : 'Kharcha could not read this receipt PDF.');
    } finally {
      discardCached(uri);
    }
  }
  for (const uri of images) {
    try {
      if (!PdfText?.extractImageText) throw new Error('Reading pictures is not available in this build.');
      texts.push({ source: 'image', text: screenshotText(await PdfText.extractImageText(uri)) });
    } catch {
      errors.push('Kharcha could not read the text on this picture.');
    } finally {
      discardCached(uri);
    }
  }
  if (text && !uris.length && !images.length && !failed) texts.push({ source: 'text', text });
  return { texts, errors };
}

export default function ShareReceiptScreen() {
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
      if (!payload) return setItems([]);
      const { texts, errors } = await readShared(payload);
      const next: Item[] = [];
      for (const [index, { source, text }] of texts.entries()) {
        const key = `receipt-${index}`;
        const prepared = await prepareReceipt(ctx, source, text, [...q.data.accounts.values()]).catch(() => null);
        if (!prepared) {
          next.push(unreadable(key, 'Could not prepare this payment. Check Activity before sharing it again.'));
          continue;
        }
        if (!prepared.receipt) {
          next.push(unreadable(key, 'Kharcha could not find an amount on this receipt. Add it manually instead.'));
          continue;
        }
        let item: Item = { ...prepared, key, error: null, similar: null, state: prepared.duplicate ? 'duplicate' : 'review' };
        if (item.auto) {
          const result = await act((c) => saveReceipt(c, choiceOf(item)));
          item = result.ok ? settled(item, result.value) : { ...item, error: result.error };
        }
        next.push(item);
      }
      next.push(...errors.map((error, index) => unreadable(`error-${index}`, error)));

      for (const item of next) noteAppEvent(item.error ? 'receipt_error' : `receipt_${item.state}`);
      setItems(next);
    })().catch(() => {
      noteAppEvent('receipt_error');
      setItems([unreadable('error', 'Receipt import stopped. Check Activity before sharing again.')]);
    });
    // Runs once, when account lookups are ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.status]);

  if (q.status === 'error') {
    return <Screen header={<TopBar title="Shared receipt" />}><ErrorState message={q.error} onRetry={q.reload} /></Screen>;
  }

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
          body="In your wallet app, open a transaction, tap Share, and choose Kharcha. A screenshot works too."
          action={{ label: 'Done', onPress: () => router.back() }}
        />
      </Screen>
    );
  }

  const patch = (key: string, change: (item: Item) => Item) =>
    setItems((current) => current?.map((item) => (item.key === key ? change(item) : item)) ?? current);

  const choose = (item: Item, direction: ReceiptDirection) =>
    patch(item.key, (i) => ({
      ...i,
      direction,
      similar: null,
      counterparty: receiptCounterparty(i.receipt!, direction) ?? '',
      categoryId: receiptCategory(i.receipt!, direction),
    }));

  const save = async (item: Item, match?: ReceiptChoice['match']) => {
    if (!item.receipt || !item.accountId || !item.direction) return;
    setBusyKey(item.key);
    const result = await act((c) => saveReceipt(c, choiceOf(item, match)));
    noteAppEvent(!result.ok ? 'receipt_error' : result.value.status === 'ask' ? 'receipt_review' : `receipt_${result.value.status}`);
    setBusyKey(null);
    patch(item.key, (i) => (result.ok ? settled(i, result.value) : { ...i, error: result.error }));
  };

  return (
    <Screen header={<TopBar title="Shared receipt" />} testID="share-receipt-screen">
      {items.map((item) => {
        const { receipt, direction, similar } = item;
        if (!receipt) {
          return (
            <Card key={item.key} style={styles.card}>
              <Txt variant="body" tone="danger" accessibilityRole="alert">{item.error}</Txt>
              <Button kind="quiet" label="Add manually" onPress={() => router.push('/add')} />
            </Card>
          );
        }
        const busy = busyKey === item.key;
        const blocked = receipt.status === 'failed' || receipt.status === 'pending';
        return (
          <Card key={item.key} style={styles.card}>
            <Txt variant="caption" tone="inkMuted">
              {providerName(item)} receipt{receipt.reference ? ` · Ref ${receipt.reference}` : ''}
            </Txt>
            <Txt variant="headline">{formatMinor(receipt.amountMinor)}</Txt>
            <Txt variant="body" tone="inkSoft">
              {receipt.occurredAt
                ? `${shortDate(receipt.occurredAt)}${receipt.hasTime ? ` · ${clockTime(receipt.occurredAt)}` : ''}`
                : 'No date on the receipt. Saved with today’s date.'}
              {receipt.feeMinor > minor(0) ? ` · Charge ${formatMinor(receipt.feeMinor)}` : ''}
            </Txt>
            {receipt.remarks ? <Txt variant="caption" tone="inkMuted">{receipt.remarks}</Txt> : null}

            {item.state === 'review' && !blocked && !similar && direction && accounts.length > 0 ? (
              <Txt variant="caption" tone="review">Check the amount and account, then tap Save.</Txt>
            ) : null}
            {item.state !== 'review' ? (
              <>
                <Txt variant="bodyStrong" accessibilityRole="alert">{DONE_TEXT[item.state]}</Txt>
                {item.transactionId ? (
                  <Button label="View payment" onPress={() => router.push(`/transaction/${item.transactionId}`)} />
                ) : null}
              </>
            ) : blocked ? (
              <Txt variant="body" tone="danger" accessibilityRole="alert">
                This payment is {receipt.status}, so it is not saved.
              </Txt>
            ) : accounts.length === 0 ? (
              <>
                <Txt variant="body">Add your {receipt.provider ? PROVIDER_NAME[receipt.provider] : 'account'} first, then share the receipt again.</Txt>
                <Button label="Add an account" onPress={() => router.push('/account/new')} />
              </>
            ) : similar ? (
              <SimilarPayment
                similar={similar}
                busy={busy}
                onSame={() => void save(item, { sameAs: similar.id })}
                onSeparate={() => void save(item, 'separate')}
              />
            ) : (
              <>
                <View style={styles.choices} accessibilityRole="radiogroup">
                  <Chip label="Money out" selected={direction === 'debit'} onPress={() => choose(item, 'debit')} testID={`${item.key}-out`} />
                  <Chip label="Money in" selected={direction === 'credit'} onPress={() => choose(item, 'credit')} testID={`${item.key}-in`} />
                </View>
                {direction === null ? (
                  <Txt variant="caption" tone="inkSoft">
                    {`${receipt.payer.name ?? 'Unknown'} → ${receipt.payee.name ?? 'Unknown'}. Save your full number under Phones and SIMs and Kharcha will know next time.`}
                  </Txt>
                ) : (
                  <>
                    <Field
                      label={direction === 'debit' ? 'Paid to' : 'Received from'}
                      value={item.counterparty}
                      onChangeText={(counterparty) => patch(item.key, (i) => ({ ...i, counterparty }))}
                      testID={`${item.key}-counterparty`}
                    />
                    <SectionHead title="Account" />
                    {!item.accountId ? <Txt variant="caption">Select the account used for this payment.</Txt> : null}
                    <AccountPicker
                      label="Account"
                      accounts={accounts}
                      institutions={q.data.institutions}
                      value={item.accountId}
                      onChange={(accountId: Id | null) => patch(item.key, (i) => ({ ...i, accountId }))}
                    />
                    <SectionHead title="Category" />
                    <CategoryPicker
                      categories={[...q.data.categories.values()]}
                      kind={direction === 'debit' ? 'expense' : 'income'}
                      value={item.categoryId}
                      onChange={(id: Id | null) => patch(item.key, (i) => ({ ...i, categoryId: id === i.categoryId ? null : id }))}
                    />
                    <Button label="Save" onPress={() => void save(item)} busy={busy} disabled={!item.accountId} stretch testID={`${item.key}-save`} />
                  </>
                )}
                {item.error ? <Txt variant="body" tone="danger" accessibilityRole="alert">{item.error}</Txt> : null}
              </>
            )}
          </Card>
        );
      })}
      <View style={styles.done}>
        <Button kind="quiet" label="Done" onPress={() => router.back()} stretch />
      </View>
    </Screen>
  );
}

function SimilarPayment({ similar, busy, onSame, onSeparate }: {
  similar: Transaction; busy: boolean; onSame: () => void; onSeparate: () => void;
}) {
  return (
    <>
      <Txt variant="bodyStrong" accessibilityRole="alert">Is this the same payment?</Txt>
      <Txt variant="body" tone="inkSoft">
        {`Kharcha already has ${formatMinor(similar.amountMinor)}${similar.counterparty ? ` · ${similar.counterparty}` : ''}, ${shortDate(similar.occurredAt)} · ${clockTime(similar.occurredAt)}.`}
      </Txt>
      <Button label="Same payment" onPress={onSame} busy={busy} stretch testID="receipt-same" />
      <Button kind="secondary" label="Save as a separate payment" onPress={onSeparate} disabled={busy} testID="receipt-separate" />
    </>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: space.md, gap: space.sm },
  choices: { flexDirection: 'row', gap: space.sm },
  done: { marginTop: space.md },
});
