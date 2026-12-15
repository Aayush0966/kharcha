import { router } from 'expo-router';
import { memo, useCallback, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { SectionList, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { BUILTIN_CATEGORIES, selectableCategory } from '../../domain/categories';
import type { Category, Id, ReviewKind, Transaction } from '../../domain/models';
import { UnknownAccount } from '../../features/accounts/UnknownAccount';
import { loadReview, type Lookups, type ReviewData, type ReviewEntry } from '../../features/loaders';
import { accountLabel, money } from '../../features/present';
import {
  assignObservationAccount,
  closeReview,
  confirmTransfer,
  correctCategory,
  createCategoryForTransaction,
  markAllUnknownOtherExpense,
  markAsTransfer,
  unlinkTransfer,
} from '../../services/ledger';
import { confirmTransaction, removeManualTwin, separateDuplicate } from '../../services/manage';
import { useLedgerAction, useLedgerQuery } from '../../state/useLedgerQuery';
import { useTheme } from '../../theme/ThemeProvider';
import { Spot } from '../../ui/Postcard';
import { space } from '../../theme/tokens';
import { Button } from '../../ui/Button';
import { CategoryPie, type Wheel } from '../../ui/CategoryPie';
import { dragSlice, pieDrop, pieOuterRadius } from '../../ui/categoryPie';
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
  return (
    <View style={styles.card} testID={testID}>
      {children}
      <Rule />
    </View>
  );
}

function useReviewAction() {
  const act = useLedgerAction();
  const snack = useSnack();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);

  const run = async (fn: Parameters<typeof act>[0], message: string, kind: 'light' | 'confirm' = 'light') => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    const result = await act(fn);
    pending.current = false;
    setBusy(false);
    if (result.ok) {
      haptic(kind);
      snack(message);
    } else {
      snack(result.error);
    }
  };

  return { run, busy };
}

function EntryCard({ e, lookups: l, now }: { e: ReviewEntry; lookups: Lookups; now: number }) {
  const { run, busy } = useReviewAction();
  const [picking, setPicking] = useState(false);
  const [other, setOther] = useState<Id | null>(null);
  const dismiss = () => run((ctx) => closeReview(ctx, e.item.id, 'dismissed'), 'Dismissed');
  const { item, tx } = e;

  if (item.kind === 'unknown_account' && e.observation) {
    const observation = e.observation;
    return (
      <Card testID={`review-${item.id}`}>
        <UnknownAccount
          obs={observation}
          lookups={l}
          now={now}
          busy={busy}
          onAssign={(accountId, remember) => run(
            (ctx) => assignObservationAccount(ctx, observation.id, accountId, remember),
            'Assigned to your account',
            'confirm',
          )}
        />
        <Button disabled={busy} kind="quiet" label="Not mine, ignore it" onPress={dismiss} />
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
            <Button disabled={busy} label="Confirm" icon="check" haptics="none" onPress={() => run((ctx) => confirmTransfer(ctx, e.transfer!.id), 'Transfer confirmed', 'confirm')} testID={`confirm-${item.id}`} />
            <Button disabled={busy} kind="secondary" icon="unlink" label="Not a transfer" onPress={() => run((ctx) => unlinkTransfer(ctx, e.transfer!.id), 'Unlinked; counted as spending or income again')} />
          </>
        ) : null}
        {item.kind === 'cash_withdrawal' && tx ? (
          <>
            <Button disabled={busy} label="Spent it as cash" onPress={() => run((ctx) => confirmTransaction(ctx, tx.id), 'Kept as spending')} />
            <Button disabled={busy} kind="secondary" icon="plus" label="Track cash instead" onPress={() => router.push('/account/new')} />
          </>
        ) : null}
        {item.kind === 'possible_duplicate' && item.observationId && tx && !e.related ? (
          <>
            <Button disabled={busy} label="Same payment" onPress={() => run((ctx) => closeReview(ctx, item.id, 'resolved'), 'Kept as one payment', 'confirm')} />
            <Button disabled={busy} kind="secondary" label="Two payments" onPress={() => run((ctx) => separateDuplicate(ctx, item.id), 'Recorded as a separate payment')} testID={`separate-${item.id}`} />
          </>
        ) : null}
        {item.kind === 'possible_duplicate' && e.related ? (
          <>
            <Button disabled={busy} label="Remove my entry" onPress={() => run((ctx) => removeManualTwin(ctx, item.id), 'Merged: your typed entry was removed')} />
            <Button disabled={busy} kind="secondary" label="Keep both" onPress={dismiss} />
          </>
        ) : null}
        {item.kind === 'possible_duplicate' && !item.observationId && !e.related && tx ? (
          <Button disabled={busy} kind="secondary" icon="link" label="Link to an account" onPress={() => setPicking((p) => !p)} />
        ) : null}
        {(item.kind === 'possible_wallet_topup' || item.kind === 'unmatched_transfer') && tx ? (
          <>
            <Button disabled={busy} label="Someone else" onPress={() => run((ctx) => confirmTransaction(ctx, tx.id), 'Counted as spending', 'confirm')} testID={`others-${item.id}`} />
            <Button disabled={busy} kind="secondary" icon="link" label="My own account" onPress={() => setPicking((p) => !p)} testID={`mine-${item.id}`} />
          </>
        ) : null}
        {item.kind === 'low_confidence' && tx ? (
          <Button disabled={busy} label="It’s right" icon="check" onPress={() => run((ctx) => confirmTransaction(ctx, tx.id), 'Marked as checked', 'confirm')} />
        ) : null}
        {item.kind === 'unlinked_refund' && tx ? (
          <Button disabled={busy} kind="secondary" icon="link" label="Link to purchase" onPress={() => router.push(`/transaction/${tx.id}`)} />
        ) : null}
        {/* Transfer questions need an answer: dismissing would leave the payment unconfirmed for good. */}
        {item.kind !== 'inferred_transfer' && item.kind !== 'possible_wallet_topup' && item.kind !== 'unmatched_transfer' ? (
          <Button disabled={busy} kind="quiet" label="Dismiss" onPress={dismiss} />
        ) : null}
      </View>

      {picking && tx ? (
        <View>
          <AccountPicker label="Other account" accounts={[...l.accounts.values()]} institutions={l.institutions} exclude={tx.accountId} value={other} onChange={setOther} />
          <Button
            label="Link as transfer"
            disabled={!other || busy}
            onPress={() => run((ctx) => markAsTransfer(ctx, tx.id, other!), 'Linked as a transfer', 'confirm')}
          />
        </View>
      ) : null}
    </Card>
  );
}

/** Shared pie state owned by the queue; cards drive it from their gesture. */
interface PieControls extends Wheel {
  left: number;
  top: number;
  enabled: boolean;
  save: (id: Id, category: Category) => Promise<boolean>;
  create: (id: Id, name: string) => Promise<{ ok: true } | { ok: false; error: string }>;
}

/**
 * One expense waiting on a category decision: unknown (app had no idea) or
 * guessed (app picked from keywords). Hold the payment and throw it into a
 * pie slice, tap It's right on a guess, or use the category grid.
 */
const CategoryReviewCard = memo(function CategoryReviewCard({
  tx,
  lookups,
  now,
  variant,
  pie,
}: {
  tx: Transaction;
  lookups: Lookups;
  now: number;
  variant: 'unknown' | 'guessed';
  pie: PieControls;
}) {
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const { width, height, left, top, fingerX, fingerY, hover, visible } = pie;
  const count = pie.categories.length;
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const choose = async (category?: Category) => {
    if (!category) return;
    setBusy(true);
    await pie.save(tx.id, category);
    setBusy(false);
  };
  const file = (index: number) => void choose(pie.categories[index]);

  const gesture = usePanGesture({
    enabled: !busy && pie.enabled,
    activateAfterLongPress: 160,
    maxPointers: 1,
    onActivate: (e) => {
      'worklet';
      startX.set(e.absoluteX - left);
      startY.set(e.absoluteY - top);
      fingerX.set(startX.get());
      fingerY.set(startY.get());
      hover.set(null);
      visible.set(true);
      scheduleOnRN(haptic, 'light');
    },
    onUpdate: (e) => {
      'worklet';
      const x = e.absoluteX - left;
      const y = e.absoluteY - top;
      fingerX.set(x);
      fingerY.set(y);
      const index = dragSlice(count, x, y, startX.get(), startY.get(), width, height);
      if (hover.get() !== index) hover.set(index);
    },
    onDeactivate: (e) => {
      'worklet';
      const release = dragSlice(count, e.absoluteX - left, e.absoluteY - top, startX.get(), startY.get(), width, height);
      const index = pieDrop(hover.get(), release, e.canceled);
      visible.set(false);
      hover.set(null);
      if (index !== null) scheduleOnRN(file, index);
    },
  });

  return (
    <Card testID={variant === 'unknown' ? `uncat-${tx.id}` : `guessed-${tx.id}`}>
      <GestureDetector gesture={gesture}>
        <View collapsable={false}>
          <TransactionRow tx={tx} lookups={lookups} now={now} draggable={pie.enabled} />
        </View>
      </GestureDetector>
      {busy ? (
        <Txt variant="caption" tone="inkMuted" accessibilityLiveRegion="polite">Saving category…</Txt>
      ) : picking ? (
        <CategoryPicker
          categories={[...lookups.categories.values()]}
          kind="expense"
          value={variant === 'guessed' ? tx.categoryId : null}
          onCreate={(name) => pie.create(tx.id, name)}
          onChange={(categoryId) => choose(lookups.categories.get(categoryId))}
        />
      ) : (
        <View style={styles.actions}>
          {variant === 'guessed' && tx.categoryId ? (
            <Button
              disabled={busy}
              label="It’s right"
              icon="check"
              onPress={() => choose(lookups.categories.get(tx.categoryId!))}
              testID={`guessed-right-${tx.id}`}
            />
          ) : null}
          <Button kind="secondary" icon="edit" label="Choose category" onPress={() => setPicking(true)} />
        </View>
      )}
    </Card>
  );
});

type ReviewSection = {
  key: Group | 'purposes' | 'guessed';
  label: string;
  title: string;
  data: (ReviewEntry | Transaction)[];
};

/** Expense categories in builtin order (customs last, by name) for stable pie slices. */
function pieCategories(lookups: Lookups): Category[] {
  const order = new Map(BUILTIN_CATEGORIES.map((c, i) => [c.id, i]));
  return [...lookups.categories.values()]
    .filter((c) => c.kind === 'expense' && selectableCategory(c))
    .sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999) || a.name.localeCompare(b.name));
}

function ReviewQueue({ data }: { data: ReviewData }) {
  const { palette, look } = useTheme();
  const [now] = useState(() => Date.now());
  const [filter, setFilter] = useState<ReviewSection['key'] | 'all'>('all');
  const queue = useRef<ComponentRef<typeof View>>(null);
  const [frame, setFrame] = useState({ left: 0, top: 0, width: 0, height: 0 });
  const { width, height } = frame;
  const saving = useRef(new Set<Id>());
  const act = useLedgerAction<ReviewData>('review');
  const snack = useSnack();
  const [markingAll, setMarkingAll] = useState(false);
  const fingerX = useSharedValue(0);
  const fingerY = useSharedValue(0);
  const visible = useSharedValue(false);
  const hover = useSharedValue<number | null>(null);
  const categories = useMemo(() => pieCategories(data.lookups), [data.lookups]);
  const save = useCallback(async (id: Id, category: Category) => {
    if (saving.current.has(id)) return false;
    saving.current.add(id);
    try {
      const result = await act((ctx) => correctCategory(ctx, id, category.id), (current) => ({
        ...current,
        unknown: current.unknown.filter(t => t.id !== id),
        guessed: current.guessed.filter(t => t.id !== id),
      }));
      if (result.ok) {
        haptic('confirm');
        snack(`Saved under ${category.name}`);
      } else snack(result.error);
      return result.ok;
    } finally {
      saving.current.delete(id);
    }
  }, [act, snack]);
  const create = useCallback(async (id: Id, name: string) => {
    const result = await act(ctx => createCategoryForTransaction(ctx, id, name));
    if (result.ok) snack(`Saved under ${result.value.name}`);
    return result;
  }, [act, snack]);

  const radius = pieOuterRadius(width, height);
  // Leave the tap picker available if targets would be too small.
  const enabled = height / 2 - radius >= 82 && radius >= 116 &&
    categories.length > 0 && categories.length <= Math.floor(Math.PI * (radius + 74) / 40);
  const pie = useMemo<PieControls>(() => ({
    ...frame, categories, enabled, visible, hover, fingerX, fingerY, save, create,
  }), [categories, frame, enabled, visible, hover, fingerX, fingerY, save, create]);

  const sections = useMemo(() => {
    const groups: Record<Group, ReviewEntry[]> = { transfers: [], duplicates: [], unknown: [], checks: [] };
    for (const entry of data.entries) groups[GROUP_OF[entry.item.kind]].push(entry);
    const result: ReviewSection[] = (Object.keys(GROUP_TITLE) as Group[]).map((key) => ({
      key, label: GROUP_TITLE[key], title: GROUP_TITLE[key], data: groups[key],
    }));
    result.push(
      { key: 'purposes', label: 'Unknown purposes', title: 'Unknown merchants & purposes', data: data.unknown },
      { key: 'guessed', label: 'Guessed', title: 'Guessed categories', data: data.guessed },
    );
    return result.filter((section) => section.data.length > 0);
  }, [data]);
  const total = data.entries.length + data.unknown.length + data.guessed.length;
  const selected = sections.find((section) => section.key === filter);
  if (filter !== 'all' && !selected) setFilter('all');

  if (total === 0) {
    return <EmptyState testID="review-empty" art="reviewClear" title="All clear" body="Nothing needs review." />;
  }

  const makeAllOther = async () => {
    if (markingAll) return;
    setMarkingAll(true);
    const result = await act((ctx) => markAllUnknownOtherExpense(ctx));
    setMarkingAll(false);
    if (result.ok) {
      haptic('confirm');
      snack(`${result.value} marked as Other expense`);
    } else {
      snack(result.error);
    }
  };

  return (
    <View
      ref={queue}
      collapsable={false}
      style={styles.flex}
      onLayout={() => queue.current?.measureInWindow((left, top, width, height) => {
        setFrame({ left, top, width, height });
      })}
    >
      <SectionList<ReviewEntry | Transaction, ReviewSection>
        key={filter}
        sections={selected ? [selected] : sections}
        keyExtractor={(row) => 'item' in row ? row.item.id : row.id}
        renderItem={({ item, section }) => 'item' in item ? (
          <EntryCard e={item} lookups={data.lookups} now={now} />
        ) : (
          <CategoryReviewCard
            tx={item}
            lookups={data.lookups}
            now={now}
            variant={section.key === 'guessed' ? 'guessed' : 'unknown'}
            pie={pie}
          />
        )}
        renderSectionHeader={({ section }) => (
          <View>
            <SectionHead title={section.title} trailing={<Txt variant="meta" tone="review">{section.data.length}</Txt>} />
            {section.key === 'purposes' ? (
              <View style={styles.sectionActions}>
                <Txt variant="caption" tone="inkSoft">
                  {enabled ? 'Hold a payment and slide to an icon. Release in the center to cancel.' : 'Choose a category for each payment.'}
                </Txt>
                <Button
                  kind="secondary"
                  label="Make all Other expense"
                  busy={markingAll}
                  disabled={markingAll}
                  onPress={() => void makeAllOther()}
                  testID="make-all-other"
                />
              </View>
            ) : null}
            {section.key === 'guessed' ? (
              <Txt variant="caption" tone="inkSoft" style={styles.sectionHint}>
                {enabled ? 'Hold and slide to change a guess, or tap It’s right.' : 'Confirm a guess or choose another category.'}
              </Txt>
            ) : null}
          </View>
        )}
        ListHeaderComponent={
          <View style={styles.filterBar}>
            <View style={[styles.summary, { backgroundColor: palette.reviewTint, borderRadius: look.radius.control }]}>
              <Spot subject="files" size={44} />
              <Txt variant="bodyStrong" tone="review" style={styles.flex}>{total} {total === 1 ? 'item' : 'items'} to review</Txt>
            </View>
            <View style={styles.chips}>
              <Chip label="All" count={total} selected={filter === 'all'} onPress={() => setFilter('all')} />
              {sections.map((section) => (
                <Chip key={section.key} label={section.label} count={section.data.length} selected={filter === section.key} onPress={() => setFilter(section.key)} />
              ))}
            </View>
          </View>
        }
        contentContainerStyle={styles.list}
        stickySectionHeadersEnabled={false}
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        keyboardShouldPersistTaps="handled"
      />
      {enabled && (data.unknown.length + data.guessed.length > 0) ? <CategoryPie wheel={pie} /> : null}
    </View>
  );
}

export default function ReviewScreen() {
  const q = useLedgerQuery(loadReview, [], 'review');
  const header = <View style={styles.pad}><PageTitle title="Review" /></View>;

  if (q.status !== 'ready') {
    return <Screen header={header}>{q.status === 'error' ? <ErrorState message={q.error} onRetry={q.reload} /> : <LoadingRows />}</Screen>;
  }

  return (
    <Screen header={header} scroll={false} padded={false} testID="review-screen">
      <ReviewQueue data={q.data} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pad: { paddingHorizontal: space.xl },
  list: { paddingHorizontal: space.xl, paddingBottom: space.xxxl },
  filterBar: { gap: space.md },
  summary: { flexDirection: 'row', paddingHorizontal: space.md, paddingVertical: space.sm, gap: space.md, alignItems: 'center' },
  card: { paddingTop: space.md, gap: space.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingVertical: space.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  sectionActions: { gap: space.sm, paddingBottom: space.sm, alignItems: 'flex-start' },
  sectionHint: { paddingBottom: space.sm },
});
