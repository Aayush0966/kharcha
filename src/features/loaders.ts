/**
 * Screen data loaders. They read through the Phase 1 repositories and engine
 * and return plain view data. They never add up money themselves: every
 * total comes from the engine (spendingForPeriod, spendingWithCertainty,
 * accountBalance). The UI only formats.
 */
import type {
  Account,
  AccountPhoneLink,
  Category,
  Id,
  Institution,
  Merchant,
  PhoneNumber,
  ReviewItem,
  SmsObservation,
  Transaction,
  Transfer,
} from '../domain/models';
import { ownedStatementWallet } from '../engine/walletRecipient';
import { sumMinor, type Minor } from '../domain/money';
import { DAY, startOfDayNpt, type Period } from '../domain/time';
import { monthReport, type MonthReport } from '../engine/analytics';
import { dailyCashflow, type CashflowEntry, type DayCashflow } from '../engine/cashflow';
import { UNCATEGORISED_EXPENSES, type SpendingSummary } from '../engine/spending';
import type { EngineContext } from '../engine/context';
import type { NativeProviderInfo } from '../../modules/kharcha-sms-parser';
import { SUPPORTED_SMS_PROVIDERS } from '../institutions/smsProviders';
import { getNativeParserInfo } from '../parser/native';
import { accountBalance } from '../services/ledger';
import { SETTING, type SmsChoice } from '../services/manage';
import { repos, type AccountActivity, type TransactionQuery } from '../storage/repositories';

export interface Lookups {
  accounts: Map<Id, Account>;
  categories: Map<Id, Category>;
  institutions: Map<Id, Institution>;
}

export async function loadLookups(ctx: EngineContext): Promise<Lookups> {
  const r = repos(ctx.db);
  const [accounts, categories, institutions] = await Promise.all([
    r.accounts.listAll(),
    r.categories.list(),
    r.institutions.list(),
  ]);
  return {
    accounts: new Map(accounts.map((a) => [a.id, a])),
    categories: new Map(categories.map((c) => [c.id, c])),
    institutions: new Map(institutions.map((i) => [i.id, i])),
  };
}

// -- Overview ----------------------------------------------------------------

export interface OverviewData {
  lookups: Lookups;
  spending: SpendingSummary;
  recent: Transaction[];
  budget: Minor | null;
  balances: Map<Id, Minor>;
  balance: Minor;
  income: Minor;
  pending: number;
  coverage: AccountActivity[];
}

export async function loadOverview(ctx: EngineContext, period: Period): Promise<OverviewData> {
  const r = repos(ctx.db);
  const [lookups, report, recent, coverage, pending] = await Promise.all([
    loadLookups(ctx),
    monthReport(ctx, period),
    r.transactions.find({ from: period.from, to: period.to, limit: 6 }),
    r.insights.accountActivity(period.from, period.to),
    r.reviews.countPending(),
  ]);
  const balances = new Map<Id, Minor>();
  for (const a of lookups.accounts.values()) {
    if (!a.archived) balances.set(a.id, await accountBalance(ctx, a.id));
  }
  return { lookups, ...report, recent, coverage, balances, balance: sumMinor(balances.values()), pending };
}

// -- Activity ------------------------------------------------------------------

export type ActivityKind = 'all' | 'spending' | 'income' | 'transfers' | 'refunds' | 'review';

/**
 * What each Activity chip lists. "All" is real money only: income from
 * outside, spending to outside, refunds, and the fee part of a transfer
 * between the user's own accounts. Those transfers themselves are listed only
 * under Transfers, one row each. Needs review lists every flagged row.
 */
const ACTIVITY_VIEW: Record<ActivityKind, Pick<TransactionQuery, 'realFlows' | 'withTransferFees' | 'transferRows' | 'confidences'>> = {
  all: { realFlows: ['expense', 'income', 'refund', 'reversal', 'excluded'], withTransferFees: true },
  spending: { realFlows: ['expense'], withTransferFees: true },
  income: { realFlows: ['income'] },
  transfers: { transferRows: true },
  refunds: { realFlows: ['refund', 'reversal'] },
  review: { confidences: ['probable', 'needs_review'] },
};

export interface ActivityFilter {
  kind: ActivityKind;
  search: string;
  accountId: Id | null;
  categoryId: Id | null;
  period: Period | null;
}

export const ACTIVITY_PAGE_SIZE = 100;

/**
 * One Activity row:
 * - `tx`: an ordinary row (spending, income, refund, excluded, or a flagged row under Needs review).
 * - `fee`: the fee taken on a transfer between own accounts; `tx` is the transfer's sending leg.
 * - `transfer`: a transfer between own accounts, shown once; `tx` is the leg that stands for it.
 */
export interface ActivityItem {
  kind: 'tx' | 'fee' | 'transfer';
  tx: Transaction;
  transfer: Transfer | null;
}

export interface PendingCounts { uncategorised: number; openReviews: number; total: number }

/** Payments waiting on the user: no category yet, or an open review question. */
export async function loadPendingCounts(ctx: EngineContext): Promise<PendingCounts> {
  const row = await ctx.db.first<{ uncategorised: number; open_reviews: number }>(
    `SELECT
       (SELECT COUNT(*) FROM transactions WHERE deleted = 0 AND flow = 'expense' AND category_id IS NULL) AS uncategorised,
       (SELECT COUNT(*) FROM review_items WHERE status = 'open') AS open_reviews`,
  );
  const uncategorised = Number(row?.uncategorised ?? 0);
  const openReviews = Number(row?.open_reviews ?? 0);
  return { uncategorised, openReviews, total: uncategorised + openReviews };
}

function activityQuery(f: ActivityFilter): TransactionQuery {
  return {
    ...ACTIVITY_VIEW[f.kind],
    withRecipientHint: true,
    search: f.search || undefined,
    accountId: f.accountId ?? undefined,
    categoryId: f.categoryId ?? undefined,
    from: f.period?.from,
    to: f.period?.to,
  };
}

function cashflowEntry(tx: Transaction, transfers: Map<Id, Transfer>): CashflowEntry {
  const transfer = tx.transferId ? transfers.get(tx.transferId) : undefined;
  return {
    flow: tx.flow,
    direction: tx.direction,
    amountMinor: tx.amountMinor,
    occurredAt: tx.occurredAt,
    transferFeeMinor: transfer && transfer.debitTransactionId === tx.id ? transfer.feeMinor : undefined,
  };
}

export async function loadActivity(ctx: EngineContext, f: ActivityFilter, page = 0) {
  const r = repos(ctx.db);
  const query = activityQuery(f);
  const [lookups, found, pending] = await Promise.all([
    loadLookups(ctx),
    r.transactions.find({ ...query, limit: ACTIVITY_PAGE_SIZE + 1, offset: page * ACTIVITY_PAGE_SIZE }),
    loadPendingCounts(ctx),
  ]);
  const rows = found.slice(0, ACTIVITY_PAGE_SIZE);
  const transfers = new Map(
    (await r.transfers.getMany(rows.flatMap((tx) => (tx.flow === 'internal_transfer' && tx.transferId ? [tx.transferId] : []))))
      .map((t) => [t.id, t]),
  );
  const items: ActivityItem[] = rows.map((tx) => {
    const transfer = tx.transferId ? transfers.get(tx.transferId) ?? null : null;
    if (tx.flow !== 'internal_transfer') return { kind: 'tx', tx, transfer: null };
    // In a money view, a transfer between own accounts appears only as its fee.
    if (query.realFlows) return { kind: 'fee', tx, transfer };
    return { kind: 'transfer', tx, transfer };
  });

  // Day totals cover each listed day in full, even when it runs onto the next page.
  // Transfers between own accounts are not money in or out, and Needs review is
  // a mixed queue, so those two views list days without totals.
  let days = new Map<number, DayCashflow>();
  if (rows.length && query.realFlows) {
    const newest = startOfDayNpt(rows[0]!.occurredAt) + DAY;
    const oldest = startOfDayNpt(rows[rows.length - 1]!.occurredAt);
    const inDays = await r.transactions.find({
      ...query,
      from: Math.max(oldest, f.period?.from ?? oldest),
      to: Math.min(newest, f.period?.to ?? newest),
    });
    const fees = new Map(
      (await r.transfers.getMany(inDays.flatMap((tx) => (tx.flow === 'internal_transfer' && tx.transferId ? [tx.transferId] : []))))
        .map((t) => [t.id, t]),
    );
    days = dailyCashflow(inDays.map((tx) => cashflowEntry(tx, fees)));
  }
  return { lookups, items, days, hasMore: found.length > ACTIVITY_PAGE_SIZE, pending };
}

// -- Transaction detail ----------------------------------------------------------

export interface TransactionDetail {
  lookups: Lookups;
  tx: Transaction;
  merchant: Merchant | null;
  transfer: Transfer | null;
  otherLeg: Transaction | null;
  linkedExpense: Transaction | null;
  refunds: Transaction[];
  /** Every SMS or notification observation supporting this transaction, linked one first. */
  observations: SmsObservation[];
  reviews: ReviewItem[];
  corrections: number;
  suggestedWallet?: Account;
}

export async function loadTransaction(ctx: EngineContext, id: Id): Promise<TransactionDetail | null> {
  const r = repos(ctx.db);
  const tx = await r.transactions.get(id);
  if (!tx) return null;
  const transfer = tx.transferId ? await r.transfers.get(tx.transferId) : null;
  const otherId = transfer ? (transfer.debitTransactionId === tx.id ? transfer.creditTransactionId : transfer.debitTransactionId) : null;
  const [lookups, merchant, otherLeg, linkedExpense, refunds, open, corrections, observations] = await Promise.all([
    loadLookups(ctx),
    tx.merchantId ? r.merchants.get(tx.merchantId) : Promise.resolve(null),
    otherId ? r.transactions.get(otherId) : Promise.resolve(null),
    tx.linkedTransactionId ? r.transactions.get(tx.linkedTransactionId) : Promise.resolve(null),
    r.transactions.offsetsFor([tx.id]),
    r.reviews.openForTransaction(tx.id),
    r.insights.correctionCount(tx.id),
    r.observations.forTransaction(tx.id),
  ]);
  const suggestedWallet = tx.source === 'manual' && tx.direction === 'debit' && tx.flow === 'expense' &&
    !tx.deleted && !tx.transferId
    ? await ownedStatementWallet(r, tx.accountId, tx.counterparty, ctx.fingerprintPhone, 'suggest')
    : undefined;
  return {
    lookups,
    tx,
    merchant,
    suggestedWallet,
    transfer,
    otherLeg,
    linkedExpense,
    refunds,
    observations,
    reviews: open,
    corrections,
  };
}

/** Purchases a refund could be linked to (same account, earlier, still expenses). */
export async function loadRefundCandidates(ctx: EngineContext, offset: Transaction): Promise<Transaction[]> {
  return repos(ctx.db).transactions.find({
    accountId: offset.accountId,
    flows: ['expense'],
    direction: 'debit',
    from: offset.occurredAt - 90 * 86_400_000,
    to: offset.occurredAt + 3_600_000,
    limit: 40,
  });
}

// -- Merchant ------------------------------------------------------------------

export async function loadMerchant(ctx: EngineContext, id: Id) {
  const r = repos(ctx.db);
  const merchant = await r.merchants.get(id);
  if (!merchant) return null;
  const [lookups, aliases, stats, recent] = await Promise.all([
    loadLookups(ctx),
    r.merchants.aliasesFor(id),
    r.insights.merchantStats(id),
    r.transactions.find({ merchantId: id, limit: 50 }),
  ]);
  return { lookups, merchant, aliases, stats, recent };
}

// -- Accounts --------------------------------------------------------------------

export interface AccountsData {
  report: MonthReport;
  lookups: Lookups;
  accounts: Account[];
  balances: Map<Id, Minor>;
  activity: Map<Id, AccountActivity>;
  phones: PhoneNumber[];
  links: AccountPhoneLink[];
}

export async function loadAccounts(ctx: EngineContext, period: Period): Promise<AccountsData> {
  const r = repos(ctx.db);
  const [report, lookups, accounts, activity, phones, links] = await Promise.all([
    monthReport(ctx, period),
    loadLookups(ctx),
    r.accounts.listAll(),
    r.insights.accountActivity(period.from, period.to),
    r.phones.list(),
    r.phones.links(),
  ]);
  const balances = new Map<Id, Minor>();
  for (const a of accounts) balances.set(a.id, await accountBalance(ctx, a.id));
  return {
    lookups,
    accounts,
    balances,
    report,
    activity: new Map(activity.map((x) => [x.accountId, x])),
    phones,
    links,
  };
}

export async function loadAccount(ctx: EngineContext, id: Id, period: Period) {
  const r = repos(ctx.db);
  const account = await r.accounts.get(id);
  if (!account) return null;
  const [report, lookups, balance, recent, phones, links] = await Promise.all([
    monthReport(ctx, period, id),
    loadLookups(ctx),
    accountBalance(ctx, id),
    r.transactions.find({ accountId: id, limit: 30 }),
    r.phones.list(),
    r.phones.links(),
  ]);
  return { report, lookups, account, balance, recent, phones, links: links.filter((l) => l.accountId === id) };
}

// -- Review centre -----------------------------------------------------------------

export interface ReviewEntry {
  item: ReviewItem;
  tx: Transaction | null;
  related: Transaction | null;
  transfer: Transfer | null;
  observation: SmsObservation | null;
}

export interface ReviewData {
  lookups: Lookups;
  entries: ReviewEntry[];
  /** Expenses the app categorised by keyword guess, not yet checked. */
  guessed: Transaction[];
  uncategorised: Transaction[];
}

export async function loadReview(ctx: EngineContext): Promise<ReviewData> {
  const [lookups, queue] = await Promise.all([
    loadLookups(ctx),
    ctx.db.transaction(async (sql) => {
      const r = repos(sql).reviews;
      // Read related records in bulk from the same snapshot as the review items.
      const open = await r.listOpen();
      const transactions = open.length ? await r.transactionsForOpen() : [];
      const transfers = open.some((item) => item.kind === 'inferred_transfer') ? await r.transfersForOpen() : [];
      const observations = open.some((item) => item.kind === 'unknown_account') ? await r.observationsForOpen() : [];
      const categories = await r.categoriesForReview();
      return { open, transactions, transfers, observations, categories };
    }),
  ]);

  const transactions = new Map(queue.transactions.map((tx) => [tx.id, tx]));
  const transfers = new Map(queue.transfers.map((transfer) => [transfer.id, transfer]));
  const observations = new Map(queue.observations.map((observation) => [observation.id, observation]));
  const entries = queue.open.map((item) => {
    const tx = transactions.get(item.transactionId ?? '') ?? null;
    return {
      item,
      tx,
      related: transactions.get(item.relatedTransactionId ?? '') ?? null,
      transfer: tx?.transferId ? transfers.get(tx.transferId) ?? null : null,
      observation: observations.get(item.observationId ?? '') ?? null,
    };
  });
  return { lookups, entries,
    guessed: queue.categories.filter(tx => tx.categoryId !== null),
    uncategorised: queue.categories.filter(tx => tx.categoryId === null),
  };
}

// -- Settings -------------------------------------------------------------------------

export interface SettingsData {
  smsChoice: SmsChoice;
  parserVersion: string | null;
  counts: { accounts: number; transactions: number; phones: number };
}

export async function loadSettings(ctx: EngineContext): Promise<SettingsData> {
  const r = repos(ctx.db);
  const [choice, accounts, phones, txCount] = await Promise.all([
    r.settings.get(SETTING.smsChoice),
    r.accounts.listAll(),
    r.phones.list(),
    ctx.db.first<{ c: number }>('SELECT COUNT(*) AS c FROM transactions WHERE deleted = 0'),
  ]);
  return {
    smsChoice: choice === 'automatic' || choice === 'later' || choice === 'without_sms' ? choice : 'undecided',
    parserVersion: getNativeParserInfo()?.parserVersion ?? null,
    counts: { accounts: accounts.length, transactions: Number(txCount?.c ?? 0), phones: phones.length },
  };
}

// -- Bank messages (Phase 3) ------------------------------------------------------------

export interface SourceProvider {
  id: string;
  name: string;
  type: 'bank' | 'wallet';
  /** From the native registry when present; otherwise the static list. */
  verification: NativeProviderInfo['verification'];
  note: string;
  parserVersion: number | null;
  /** The user's accounts at this provider. */
  accountCount: number;
}

export interface SourceCoverage {
  institutionId: string;
  name: string;
  /** Observations stored from SMS and from app notifications. */
  sms: number;
  notifications: number;
}

export interface MessagesData {
  providers: SourceProvider[];
  senders: { sender: string; institutionName: string }[];
  /** Stored SMS observations by status (linked, duplicate, unresolved_account). */
  counts: Record<string, number>;
  lastMessageAt: number | null;
  /** Stored notification observations by status. */
  notificationCounts: Record<string, number>;
  lastNotificationAt: number | null;
  /** Open review items raised by app notifications. */
  notificationReviewCount: number;
  coverage: SourceCoverage[];
  parserVersion: string | null;
}

/** Counts and names only: no observation details. */
export async function loadMessages(ctx: EngineContext): Promise<MessagesData> {
  const r = repos(ctx.db);
  const [institutions, accounts, senders, counts, lastMessageAt, notificationCounts, lastNotificationAt, notificationReviewCount, rawCoverage] =
    await Promise.all([
      r.institutions.list(),
      r.accounts.listActive(),
      r.institutions.listSenders(),
      r.observations.countByStatus('sms'),
      r.observations.lastReceivedAt('sms'),
      r.observations.countByStatus('notification'),
      r.observations.lastReceivedAt('notification'),
      r.observations.openNotificationReviewCount(),
      r.observations.coverage(),
    ]);
  const info = getNativeParserInfo();
  const names = new Map(institutions.map((i) => [i.id, i.name]));
  const providers = SUPPORTED_SMS_PROVIDERS.map((p): SourceProvider => {
    const n = info?.providers?.find((x) => x.id === p.id);
    return {
      id: p.id,
      name: n?.displayName ?? names.get(p.id) ?? p.id,
      type: p.type,
      verification: n?.verification ?? p.verification,
      note: n?.supportNote ?? p.note,
      parserVersion: n?.parserVersion ?? null,
      accountCount: accounts.filter((a) => a.institutionId === p.id).length,
    };
  });
  return {
    providers,
    senders: senders.map((s) => ({ sender: s.sender, institutionName: names.get(s.institutionId) ?? s.institutionId })),
    counts,
    lastMessageAt,
    notificationCounts,
    lastNotificationAt,
    notificationReviewCount,
    coverage: coverageByInstitution(rawCoverage, names),
    parserVersion: info?.parserVersion ?? null,
  };
}

function coverageByInstitution(
  rows: { sourceType: 'sms' | 'notification'; institutionId: string | null; count: number }[],
  names: Map<string, string>,
): SourceCoverage[] {
  const byId = new Map<string, SourceCoverage>();
  for (const row of rows) {
    if (!row.institutionId) continue;
    const c = byId.get(row.institutionId) ?? { institutionId: row.institutionId, name: names.get(row.institutionId) ?? row.institutionId, sms: 0, notifications: 0 };
    if (row.sourceType === 'notification') c.notifications += row.count;
    else c.sms += row.count;
    byId.set(row.institutionId, c);
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

// -- Category drill-down ------------------------------------------------------------

/** Spending transactions behind one category (drill-down). */
export async function loadCategoryPayments(ctx: EngineContext, period: Period, categoryId: Id): Promise<Transaction[]> {
  return repos(ctx.db).transactions.find({ from: period.from, to: period.to, flows: ['expense'], categoryId: categoryId === UNCATEGORISED_EXPENSES ? null : categoryId, limit: 100 });
}
