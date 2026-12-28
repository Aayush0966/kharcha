import type {
  Account,
  AccountPhoneLink,
  Category,
  Confidence,
  CorrectionField,
  Id,
  Institution,
  Merchant,
  PhoneNumber,
  ReconciliationKind,
  ReconciliationRole,
  ReconciliationStatus,
  ReviewItem,
  ReviewKind,
  ReviewStatus,
  SmsObservation,
  Transaction,
  Transfer,
} from '../domain/models';
import { minor, type Minor } from '../domain/money';
import type { SqlExecutor, SqlValue } from './driver';

/**
 * Repositories bound to an executor, so the same code runs inside or outside
 * a transaction: `repos(db)` or `repos(tx)`.
 */

type Row = Record<string, SqlValue>;

const s = (v: SqlValue | undefined): string => String(v);
const sn = (v: SqlValue | undefined): string | null => (v === null || v === undefined ? null : String(v));
const n = (v: SqlValue | undefined): number => Number(v);
const m = (v: SqlValue | undefined): Minor => minor(Number(v));
const mn = (v: SqlValue | undefined): Minor | null => (v === null || v === undefined ? null : minor(Number(v)));
const b = (v: SqlValue | undefined): boolean => Number(v) === 1;

function toInstitution(r: Row): Institution {
  return {
    id: s(r.id),
    name: s(r.name),
    kind: s(r.kind) as Institution['kind'],
    aliases: JSON.parse(s(r.aliases)) as string[],
    isBuiltin: b(r.is_builtin),
  };
}

function toAccount(r: Row): Account {
  return {
    id: s(r.id),
    institutionId: sn(r.institution_id),
    name: s(r.name),
    kind: s(r.kind) as Account['kind'],
    currency: 'NPR',
    numberHint: sn(r.number_hint),
    openingBalanceMinor: m(r.opening_balance_minor),
    openingBalanceAt: r.opening_balance_at == null ? null : n(r.opening_balance_at),
    archived: b(r.archived),
    createdAt: n(r.created_at),
    updatedAt: n(r.updated_at),
  };
}

function toTransaction(r: Row): Transaction {
  return {
    id: s(r.id),
    accountId: s(r.account_id),
    direction: s(r.direction) as Transaction['direction'],
    amountMinor: m(r.amount_minor),
    currency: 'NPR',
    occurredAt: n(r.occurred_at),
    flow: s(r.flow) as Transaction['flow'],
    kind: s(r.kind) as Transaction['kind'],
    externalRecipient: b(r.external_recipient),
    recipientHint: sn(r.recipient_hint),
    categoryId: sn(r.category_id),
    categorySource: sn(r.category_source) as Transaction['categorySource'],
    merchantId: sn(r.merchant_id),
    counterparty: sn(r.counterparty),
    note: sn(r.note),
    source: s(r.source) as Transaction['source'],
    confidence: s(r.confidence) as Confidence,
    linkedTransactionId: sn(r.linked_transaction_id),
    transferId: sn(r.transfer_id),
    statementAt: r.statement_at == null ? null : n(r.statement_at),
    capture: sn(r.capture) as Transaction['capture'],
    deleted: b(r.deleted),
    createdAt: n(r.created_at),
    updatedAt: n(r.updated_at),
  };
}

function toTransfer(r: Row): Transfer {
  return {
    id: s(r.id),
    fromAccountId: s(r.from_account_id),
    toAccountId: s(r.to_account_id),
    debitTransactionId: s(r.debit_transaction_id),
    creditTransactionId: s(r.credit_transaction_id),
    amountMinor: m(r.amount_minor),
    feeMinor: m(r.fee_minor),
    status: s(r.status) as Transfer['status'],
    createdAt: n(r.created_at),
  };
}

function toObservation(r: Row): SmsObservation {
  return {
    id: s(r.id),
    // Rows written before migration 5 read back as SMS.
    sourceType: (sn(r.source_type) ?? 'sms') as SmsObservation['sourceType'],
    sourcePackage: sn(r.source_package),
    sourceFingerprint: sn(r.source_fingerprint),
    providerId: sn(r.provider_id),
    contentFingerprint: s(r.content_fingerprint),
    sender: s(r.sender),
    receivedAt: n(r.received_at),
    institutionId: sn(r.institution_id),
    accountId: sn(r.account_id),
    kind: s(r.kind) as SmsObservation['kind'],
    direction: s(r.direction) as SmsObservation['direction'],
    amountMinor: m(r.amount_minor),
    currency: 'NPR',
    feeMinor: mn(r.fee_minor),
    balanceMinor: mn(r.balance_minor),
    accountHint: sn(r.account_hint),
    referenceFingerprint: sn(r.reference_fingerprint),
    referenceTail: sn(r.reference_tail),
    reference: sn(r.reference_value),
    recipientPhone: sn(r.recipient_phone),
    recipientFingerprint: sn(r.recipient_fingerprint),
    counterpartyHint: sn(r.counterparty_hint),
    counterparty: sn(r.counterparty),
    channel: sn(r.channel) as SmsObservation['channel'],
    templateId: s(r.template_id),
    templateVersion: n(r.template_version),
    parserVersion: s(r.parser_version),
    parseConfidence: n(r.parse_confidence),
    simSubscriptionId: r.sim_subscription_id === null || r.sim_subscription_id === undefined ? null : n(r.sim_subscription_id),
    status: s(r.status) as SmsObservation['status'],
    transactionId: sn(r.transaction_id),
    createdAt: n(r.created_at),
  };
}

function toReview(r: Row): ReviewItem {
  return {
    id: s(r.id),
    kind: s(r.kind) as ReviewKind,
    status: s(r.status) as ReviewStatus,
    transactionId: sn(r.transaction_id),
    observationId: sn(r.observation_id),
    relatedTransactionId: sn(r.related_transaction_id),
    message: s(r.message),
    createdAt: n(r.created_at),
    resolvedAt: r.resolved_at === null ? null : n(r.resolved_at),
  };
}

// ---------------------------------------------------------------------------

export function institutionsRepo(x: SqlExecutor) {
  return {
    async list(): Promise<Institution[]> {
      return (await x.all<Row>('SELECT * FROM institutions ORDER BY kind, name')).map(toInstitution);
    },
    async get(id: Id): Promise<Institution | null> {
      const r = await x.first<Row>('SELECT * FROM institutions WHERE id = ?', [id]);
      return r ? toInstitution(r) : null;
    },
    async insert(i: Institution): Promise<void> {
      await x.run('INSERT INTO institutions (id, name, kind, aliases, is_builtin) VALUES (?, ?, ?, ?, ?)', [
        i.id,
        i.name,
        i.kind,
        JSON.stringify(i.aliases),
        i.isBuiltin ? 1 : 0,
      ]);
    },
    /** Records that the user confirmed `sender` belongs to `institutionId`. */
    async confirmSender(sender: string, institutionId: Id, at: number): Promise<void> {
      await x.run(
        `INSERT INTO institution_senders (sender, institution_id, confirmed_at) VALUES (?, ?, ?)
         ON CONFLICT(sender) DO UPDATE SET institution_id = excluded.institution_id, confirmed_at = excluded.confirmed_at`,
        [sender.toUpperCase(), institutionId, at],
      );
    },
    async listSenders(): Promise<{ sender: string; institutionId: Id; confirmedAt: number }[]> {
      return (await x.all<Row>('SELECT * FROM institution_senders ORDER BY institution_id, sender')).map((r) => ({
        sender: s(r.sender),
        institutionId: s(r.institution_id),
        confirmedAt: n(r.confirmed_at),
      }));
    },
    /** Future messages from `sender` need confirming again; past records are untouched. */
    async forgetSender(sender: string): Promise<void> {
      await x.run('DELETE FROM institution_senders WHERE sender = ?', [sender.toUpperCase()]);
    },
    async institutionForSender(sender: string): Promise<Id | null> {
      const r = await x.first<Row>('SELECT institution_id FROM institution_senders WHERE sender = ?', [
        sender.toUpperCase(),
      ]);
      return r ? s(r.institution_id) : null;
    },
  };
}

export function accountsRepo(x: SqlExecutor) {
  return {
    async insert(a: Account): Promise<void> {
      await x.run(
        `INSERT INTO accounts (id, institution_id, name, kind, currency, number_hint, opening_balance_minor,
           archived, created_at, updated_at, opening_balance_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          a.id,
          a.institutionId,
          a.name,
          a.kind,
          a.currency,
          a.numberHint,
          a.openingBalanceMinor,
          a.archived ? 1 : 0,
          a.createdAt,
          a.updatedAt,
          a.openingBalanceAt,
        ],
      );
    },
    async get(id: Id): Promise<Account | null> {
      const r = await x.first<Row>('SELECT * FROM accounts WHERE id = ?', [id]);
      return r ? toAccount(r) : null;
    },
    async listActive(): Promise<Account[]> {
      return (await x.all<Row>('SELECT * FROM accounts WHERE archived = 0 ORDER BY created_at')).map(toAccount);
    },
    async listByInstitution(institutionId: Id): Promise<Account[]> {
      return (
        await x.all<Row>('SELECT * FROM accounts WHERE archived = 0 AND institution_id = ? ORDER BY created_at', [
          institutionId,
        ])
      ).map(toAccount);
    },
    async listAll(): Promise<Account[]> {
      return (await x.all<Row>('SELECT * FROM accounts ORDER BY archived, created_at')).map(toAccount);
    },
    async update(
      id: Id,
      patch: Partial<Pick<Account, 'name' | 'numberHint' | 'archived' | 'openingBalanceMinor' | 'openingBalanceAt' | 'institutionId' | 'kind'>>,
      at: number,
    ): Promise<void> {
      const cols: Record<string, string> = {
        name: 'name',
        numberHint: 'number_hint',
        archived: 'archived',
        openingBalanceMinor: 'opening_balance_minor',
        openingBalanceAt: 'opening_balance_at',
        institutionId: 'institution_id',
        kind: 'kind',
      };
      const sets: string[] = [];
      const params: SqlValue[] = [];
      for (const [k, v] of Object.entries(patch)) {
        const col = cols[k];
        if (!col || v === undefined) continue;
        sets.push(`${col} = ?`);
        params.push(typeof v === 'boolean' ? (v ? 1 : 0) : (v as SqlValue));
      }
      if (sets.length === 0) return;
      sets.push('updated_at = ?');
      params.push(at, id);
      await x.run(`UPDATE accounts SET ${sets.join(', ')} WHERE id = ?`, params);
    },
    async firstOfKind(kind: Account['kind']): Promise<Account | null> {
      const r = await x.first<Row>('SELECT * FROM accounts WHERE archived = 0 AND kind = ? ORDER BY created_at', [
        kind,
      ]);
      return r ? toAccount(r) : null;
    },
  };
}

export function categoriesRepo(x: SqlExecutor) {
  return {
    async insert(category: Category): Promise<void> {
      await x.run(
        'INSERT INTO categories (id, name, kind, is_builtin) VALUES (?, ?, ?, ?)',
        [category.id, category.name, category.kind, category.isBuiltin ? 1 : 0],
      );
    },
    async list(): Promise<Category[]> {
      return (await x.all<Row>('SELECT * FROM categories ORDER BY kind, name')).map((r) => ({
        id: s(r.id),
        name: s(r.name),
        kind: s(r.kind) as Category['kind'],
        isBuiltin: b(r.is_builtin),
      }));
    },
    async exists(id: Id): Promise<boolean> {
      return (await x.first<Row>('SELECT 1 AS ok FROM categories WHERE id = ?', [id])) !== null;
    },
  };
}

export function merchantsRepo(x: SqlExecutor) {
  return {
    async findByAlias(alias: string): Promise<Merchant | null> {
      const r = await x.first<Row>(
        `SELECT m.* FROM merchant_aliases a JOIN merchants m ON m.id = a.merchant_id WHERE a.alias = ?`,
        [alias],
      );
      return r
        ? { id: s(r.id), name: s(r.name), defaultCategoryId: sn(r.default_category_id), createdAt: n(r.created_at) }
        : null;
    },
    async get(id: Id): Promise<Merchant | null> {
      const r = await x.first<Row>('SELECT * FROM merchants WHERE id = ?', [id]);
      return r
        ? { id: s(r.id), name: s(r.name), defaultCategoryId: sn(r.default_category_id), createdAt: n(r.created_at) }
        : null;
    },
    async insert(mr: Merchant): Promise<void> {
      await x.run('INSERT INTO merchants (id, name, default_category_id, created_at) VALUES (?, ?, ?, ?)', [
        mr.id,
        mr.name,
        mr.defaultCategoryId,
        mr.createdAt,
      ]);
    },
    async addAlias(alias: string, merchantId: Id, source: 'observed' | 'user'): Promise<void> {
      await x.run(
        `INSERT INTO merchant_aliases (alias, merchant_id, source) VALUES (?, ?, ?)
         ON CONFLICT(alias) DO UPDATE SET merchant_id = excluded.merchant_id, source = excluded.source
         WHERE excluded.source = 'user' OR merchant_aliases.source = 'observed'`,
        [alias, merchantId, source],
      );
    },
    async aliasesFor(id: Id): Promise<{ alias: string; source: string }[]> {
      return (await x.all<Row>('SELECT alias, source FROM merchant_aliases WHERE merchant_id = ? ORDER BY alias', [id])).map(
        (r) => ({ alias: s(r.alias), source: s(r.source) }),
      );
    },
    async setDefaultCategory(id: Id, categoryId: Id | null): Promise<void> {
      await x.run('UPDATE merchants SET default_category_id = ? WHERE id = ?', [categoryId, id]);
    },
  };
}

export interface TransactionQuery {
  accountId?: Id;
  direction?: Transaction['direction'];
  amountMinor?: number;
  from?: number;
  to?: number;
  flows?: readonly Transaction['flow'][];
  sources?: readonly Transaction['source'][];
  excludeIds?: readonly Id[];
  withoutTransfer?: boolean;
  withRecipientHint?: boolean;
  categoryId?: Id | null;
  merchantId?: Id;
  /** Case-insensitive match on counterparty or note. */
  search?: string;
  confidences?: readonly Transaction['confidence'][];
  /**
   * Activity's money view: only these flows, plus (with `withTransferFees`)
   * the sending leg of each transfer between own accounts that carried a fee.
   */
  realFlows?: readonly Transaction['flow'][];
  withTransferFees?: boolean;
  /**
   * Activity's Transfers view: one row per transfer between own accounts (its
   * sending leg, or the receiving leg when the sending one is gone) plus
   * transfer legs that are not paired. With `accountId`, a transfer matches
   * either end; `search` also matches the other leg and both account names.
   */
  transferRows?: boolean | 'include';
  limit?: number;
  offset?: number;
}

/** True for a transfer's sending leg when the transfer carried a fee. */
const FEE_LEG_SQL = `(flow = 'internal_transfer' AND EXISTS (
  SELECT 1 FROM transfers tr WHERE tr.id = transactions.transfer_id
  AND tr.debit_transaction_id = transactions.id AND tr.fee_minor > 0))`;

/** A transfer leg shown as the transfer's one row: unpaired, or no live sending leg other than itself. */
const TRANSFER_ROW_SQL = `(flow = 'internal_transfer' AND (transfer_id IS NULL OR NOT EXISTS (
  SELECT 1 FROM transfers tr JOIN transactions d ON d.id = tr.debit_transaction_id
  WHERE tr.id = transactions.transfer_id AND d.id <> transactions.id AND d.deleted = 0 AND d.flow = 'internal_transfer')))`;

export function transactionsRepo(x: SqlExecutor) {
  return {
    async insert(t: Transaction): Promise<void> {
      await x.run(
        `INSERT INTO transactions (id, account_id, direction, amount_minor, currency, occurred_at, flow, kind,
           category_id, category_source, merchant_id, counterparty, note, source, confidence, linked_transaction_id, transfer_id,
           external_recipient, deleted, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          t.id,
          t.accountId,
          t.direction,
          t.amountMinor,
          t.currency,
          t.occurredAt,
          t.flow,
          t.kind,
          t.categoryId,
          t.categorySource ?? null,
          t.merchantId,
          t.counterparty?.slice(0, 60) ?? null,
          t.note?.slice(0, 500) ?? null,
          t.source,
          t.confidence,
          t.linkedTransactionId,
          t.transferId,
          t.externalRecipient ? 1 : 0,
          t.deleted ? 1 : 0,
          t.createdAt,
          t.updatedAt,
        ],
      );
    },
    async get(id: Id): Promise<Transaction | null> {
      const r = await x.first<Row>('SELECT * FROM transactions WHERE id = ?', [id]);
      return r ? toTransaction(r) : null;
    },
    async update(
      id: Id,
      patch: Partial<
        Pick<
          Transaction,
          | 'direction'
          | 'flow'
          | 'kind'
          | 'categoryId'
          | 'categorySource'
          | 'merchantId'
          | 'confidence'
          | 'linkedTransactionId'
          | 'transferId'
          | 'source'
          | 'externalRecipient'
          | 'deleted'
          | 'note'
          | 'occurredAt'
          | 'amountMinor'
          | 'counterparty'
        >
      >,
      at: number,
    ): Promise<void> {
      const cols: Record<string, string> = {
        amountMinor: 'amount_minor',
        direction: 'direction',
        flow: 'flow',
        kind: 'kind',
        categoryId: 'category_id',
        categorySource: 'category_source',
        merchantId: 'merchant_id',
        confidence: 'confidence',
        linkedTransactionId: 'linked_transaction_id',
        transferId: 'transfer_id',
        source: 'source',
        externalRecipient: 'external_recipient',
        deleted: 'deleted',
        note: 'note',
        occurredAt: 'occurred_at',
        counterparty: 'counterparty',
      };
      const sets: string[] = [];
      const params: SqlValue[] = [];
      for (const [k, v] of Object.entries(patch)) {
        const col = cols[k];
        if (!col || v === undefined) continue;
        sets.push(`${col} = ?`);
        params.push(typeof v === 'boolean' ? (v ? 1 : 0) : (v as SqlValue));
      }
      if (sets.length === 0) return;
      sets.push('updated_at = ?');
      params.push(at, id);
      await x.run(`UPDATE transactions SET ${sets.join(', ')} WHERE id = ?`, params);
    },
    async find(q: TransactionQuery): Promise<Transaction[]> {
      const where: string[] = ['deleted = 0'];
      const p: SqlValue[] = [];
      const eq = (clause: string, value: SqlValue | undefined) => {
        if (value === undefined) return;
        where.push(clause);
        p.push(value);
      };
      if (q.transferRows && q.accountId !== undefined) {
        where.push(`(account_id = ? OR EXISTS (SELECT 1 FROM transfers tr WHERE tr.id = transactions.transfer_id
          AND (tr.from_account_id = ? OR tr.to_account_id = ?)))`);
        p.push(q.accountId, q.accountId, q.accountId);
      } else {
        eq('account_id = ?', q.accountId);
      }
      eq('direction = ?', q.direction);
      eq('amount_minor = ?', q.amountMinor);
      eq('occurred_at >= ?', q.from);
      eq('occurred_at < ?', q.to);
      if (q.categoryId === null) where.push('category_id IS NULL');
      else eq('category_id = ?', q.categoryId);
      eq('merchant_id = ?', q.merchantId);
      if (q.search !== undefined && q.search.trim() !== '') {
        const like = `%${q.search.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
        if (q.transferRows) {
          where.push(`(counterparty LIKE ? ESCAPE '\\' OR note LIKE ? ESCAPE '\\'
            OR EXISTS (SELECT 1 FROM transactions o WHERE transactions.transfer_id IS NOT NULL AND o.transfer_id = transactions.transfer_id
              AND o.deleted = 0 AND (o.counterparty LIKE ? ESCAPE '\\' OR o.note LIKE ? ESCAPE '\\'))
            OR EXISTS (SELECT 1 FROM accounts a WHERE a.name LIKE ? ESCAPE '\\' AND (a.id = transactions.account_id
              OR a.id IN (SELECT tr.from_account_id FROM transfers tr WHERE tr.id = transactions.transfer_id)
              OR a.id IN (SELECT tr.to_account_id FROM transfers tr WHERE tr.id = transactions.transfer_id))))`);
          p.push(like, like, like, like, like);
        } else {
          where.push("(counterparty LIKE ? ESCAPE '\\' OR note LIKE ? ESCAPE '\\')");
          p.push(like, like);
        }
      }
      if (q.confidences?.length) {
        where.push(`confidence IN (${q.confidences.map(() => '?').join(',')})`);
        p.push(...q.confidences);
      }
      if (q.withoutTransfer) where.push('transfer_id IS NULL');
      if (q.flows?.length) {
        where.push(`flow IN (${q.flows.map(() => '?').join(',')})`);
        p.push(...q.flows);
      }
      if (q.realFlows) {
        const flows = q.realFlows.length ? `flow IN (${q.realFlows.map(() => '?').join(',')})` : '0';
        where.push(q.withTransferFees ? `(${flows} OR ${FEE_LEG_SQL})` : flows);
        p.push(...q.realFlows);
      }
      if (q.transferRows) {
        where.push(q.transferRows === 'include' ? `(flow <> 'internal_transfer' OR ${TRANSFER_ROW_SQL})` : TRANSFER_ROW_SQL);
      }
      if (q.sources?.length) {
        where.push(`source IN (${q.sources.map(() => '?').join(',')})`);
        p.push(...q.sources);
      }
      if (q.excludeIds?.length) {
        where.push(`id NOT IN (${q.excludeIds.map(() => '?').join(',')})`);
        p.push(...q.excludeIds);
      }
      const limit = q.limit !== undefined ? ` LIMIT ${Math.max(1, Math.floor(q.limit))}` : '';
      const offset = limit && q.offset ? ` OFFSET ${Math.max(0, Math.floor(q.offset))}` : '';
      const recipient = q.withRecipientHint ? `, (
        SELECT o.counterparty_hint FROM sms_observations o WHERE o.transaction_id = transactions.id AND transactions.direction = 'debit'
        AND o.status IN ('linked','duplicate') AND o.counterparty_hint IS NOT NULL ORDER BY o.status DESC LIMIT 1
      ) AS recipient_hint` : '';
      const rows = await x.all<Row>(
        `SELECT *${recipient} FROM transactions WHERE ${where.join(' AND ')} ORDER BY occurred_at DESC, created_at DESC, id DESC${limit}${offset}`,
        p,
      );
      return rows.map(toTransaction);
    },
    async confirmStatement(id: Id, at: number): Promise<void> {
      await x.run('UPDATE transactions SET statement_at = ? WHERE id = ? AND statement_at IS NULL AND deleted = 0', [at, id]);
    },
    /** Refunds/reversals pointing at any of `ids`. */
    async offsetsFor(ids: readonly Id[]): Promise<Transaction[]> {
      if (ids.length === 0) return [];
      const rows = await x.all<Row>(
        `SELECT * FROM transactions WHERE deleted = 0 AND flow IN ('refund','reversal')
         AND linked_transaction_id IN (${ids.map(() => '?').join(',')})`,
        [...ids],
      );
      return rows.map(toTransaction);
    },
    async hasObservation(id: Id): Promise<boolean> {
      return (await x.first<Row>('SELECT 1 AS ok FROM sms_observations WHERE transaction_id = ?', [id])) !== null;
    },
  };
}

export function transfersRepo(x: SqlExecutor) {
  return {
    async insert(t: Transfer): Promise<void> {
      await x.run(
        `INSERT INTO transfers (id, from_account_id, to_account_id, debit_transaction_id, credit_transaction_id,
           amount_minor, fee_minor, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          t.id,
          t.fromAccountId,
          t.toAccountId,
          t.debitTransactionId,
          t.creditTransactionId,
          t.amountMinor,
          t.feeMinor,
          t.status,
          t.createdAt,
        ],
      );
    },
    async get(id: Id): Promise<Transfer | null> {
      const r = await x.first<Row>('SELECT * FROM transfers WHERE id = ?', [id]);
      return r ? toTransfer(r) : null;
    },
    async getMany(ids: readonly Id[]): Promise<Transfer[]> {
      const unique = [...new Set(ids)];
      if (unique.length === 0) return [];
      const out: Transfer[] = [];
      // Stay well under SQLite's bound-parameter limit.
      for (let i = 0; i < unique.length; i += 500) {
        const chunk = unique.slice(i, i + 500);
        const rows = await x.all<Row>(`SELECT * FROM transfers WHERE id IN (${chunk.map(() => '?').join(',')})`, chunk);
        out.push(...rows.map(toTransfer));
      }
      return out;
    },
    async setStatus(id: Id, status: Transfer['status']): Promise<void> {
      await x.run('UPDATE transfers SET status = ? WHERE id = ?', [status, id]);
    },
    async setAmounts(id: Id, amountMinor: Minor, feeMinor: Minor): Promise<void> {
      await x.run('UPDATE transfers SET amount_minor = ?, fee_minor = ? WHERE id = ?', [amountMinor, feeMinor, id]);
    },
    async delete(id: Id): Promise<void> {
      await x.run('DELETE FROM transfers WHERE id = ?', [id]);
    },
  };
}

/** Re-derives `transactions.capture` from the observations that support it. */
async function refreshCapture(x: SqlExecutor, transactionId: Id): Promise<void> {
  await x.run(
    `UPDATE transactions SET capture = (
       SELECT CASE WHEN COUNT(DISTINCT o.source_type) > 1 THEN 'multiple' ELSE MAX(o.source_type) END
       FROM sms_observations o WHERE o.transaction_id = ? AND o.status IN ('linked','duplicate')
     ) WHERE id = ?`,
    [transactionId, transactionId],
  );
}

export function observationsRepo(x: SqlExecutor) {
  return {
    async insert(o: SmsObservation): Promise<void> {
      await x.run(
        `INSERT INTO sms_observations (id, content_fingerprint, sender, received_at, institution_id, account_id,
           kind, direction, amount_minor, currency, fee_minor, balance_minor, account_hint, reference_fingerprint,
           reference_tail, counterparty, channel, template_id, template_version, parser_version, parse_confidence,
           sim_subscription_id, status, transaction_id, created_at, source_type, source_package, source_fingerprint,
           provider_id, reference_value, recipient_phone, recipient_fingerprint, counterparty_hint)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          o.id,
          o.contentFingerprint,
          o.sender,
          o.receivedAt,
          o.institutionId,
          o.accountId,
          o.kind,
          o.direction,
          o.amountMinor,
          o.currency,
          o.feeMinor,
          o.balanceMinor,
          o.accountHint,
          o.referenceFingerprint,
          o.referenceTail,
          o.counterparty,
          o.channel,
          o.templateId,
          o.templateVersion,
          o.parserVersion,
          o.parseConfidence,
          o.simSubscriptionId,
          o.status,
          o.transactionId,
          o.createdAt,
          o.sourceType,
          o.sourcePackage,
          o.sourceFingerprint,
          o.providerId,
          o.reference ?? null,
          o.recipientPhone ?? null,
          o.recipientFingerprint ?? null,
          o.counterpartyHint ?? null,
        ],
      );
      if (o.transactionId) await refreshCapture(x, o.transactionId);
    },
    async get(id: Id): Promise<SmsObservation | null> {
      const r = await x.first<Row>('SELECT * FROM sms_observations WHERE id = ?', [id]);
      return r ? toObservation(r) : null;
    },
    async byFingerprint(fp: string): Promise<SmsObservation[]> {
      return (
        await x.all<Row>("SELECT * FROM sms_observations WHERE content_fingerprint = ? AND status <> 'ignored'", [fp])
      ).map(toObservation);
    },
    async byReference(refFp: string): Promise<SmsObservation[]> {
      return (
        await x.all<Row>("SELECT * FROM sms_observations WHERE reference_fingerprint = ? AND status <> 'ignored'", [
          refFp,
        ])
      ).map(toObservation);
    },
    async link(id: Id, accountId: Id, transactionId: Id): Promise<void> {
      const before = await x.first<Row>('SELECT transaction_id FROM sms_observations WHERE id = ?', [id]);
      await x.run("UPDATE sms_observations SET status = 'linked', account_id = ?, transaction_id = ? WHERE id = ?", [
        accountId,
        transactionId,
        id,
      ]);
      await refreshCapture(x, transactionId);
      const previous = sn(before?.transaction_id);
      if (previous && previous !== transactionId) await refreshCapture(x, previous);
    },
    /** Records an observation as further evidence for an existing transaction (it adds no money). */
    async attachDuplicate(id: Id, accountId: Id, transactionId: Id): Promise<void> {
      const before = await x.first<Row>('SELECT transaction_id FROM sms_observations WHERE id = ?', [id]);
      await x.run("UPDATE sms_observations SET status = 'duplicate', account_id = ?, transaction_id = ? WHERE id = ?", [
        accountId,
        transactionId,
        id,
      ]);
      await refreshCapture(x, transactionId);
      const previous = sn(before?.transaction_id);
      if (previous && previous !== transactionId) await refreshCapture(x, previous);
    },
    /** True when this exact notification posting (keyed source fingerprint) is already stored. */
    async isSourceReplay(sourceFingerprint: string): Promise<boolean> {
      const r = await x.first<Row>('SELECT 1 AS one FROM sms_observations WHERE source_fingerprint = ? LIMIT 1', [
        sourceFingerprint,
      ]);
      return r !== null && r !== undefined;
    },
    /** Financial SMS already captured on this account, including secondary evidence. */
    async statementSms(accountId: Id, from: number, to: number): Promise<SmsObservation[]> {
      return (await x.all<Row>(
        "SELECT o.* FROM sms_observations o JOIN transactions t ON t.id = o.transaction_id " +
        "WHERE t.account_id = ? AND t.deleted = 0 AND o.source_type = 'sms' " +
        "AND o.status IN ('linked','duplicate') AND o.received_at >= ? AND o.received_at < ?",
        [accountId, from, to],
      )).map(toObservation);
    },
    /** Every observation supporting a transaction (linked first, then duplicates), oldest first. */
    async forTransaction(transactionId: Id): Promise<SmsObservation[]> {
      return (
        await x.all<Row>(
          "SELECT * FROM sms_observations WHERE transaction_id = ? AND status IN ('linked','duplicate') ORDER BY status DESC, received_at",
          [transactionId],
        )
      ).map(toObservation);
    },
    /**
     * Transactions on one account that another capture channel already
     * recorded, with the same direction and amount, inside [from, to].
     * `channelType`/`channelPackage` identify the new observation's channel:
     * a transaction that already has an observation from that channel is not
     * a candidate (one payment produces one alert per channel), and neither is
     * one the user already said is a different payment.
     */
    async crossSourceCandidates(q: {
      accountId: Id;
      direction: Transaction['direction'];
      amountMinor: number;
      from: number;
      to: number;
      channelType: SmsObservation['sourceType'];
      channelPackage: string | null;
      observationId: Id;
    }): Promise<Transaction[]> {
      const rows = await x.all<Row>(
        `SELECT t.* FROM transactions t
         WHERE t.deleted = 0 AND t.account_id = ? AND t.direction = ? AND t.amount_minor = ?
           AND t.occurred_at >= ? AND t.occurred_at <= ?
           AND EXISTS (SELECT 1 FROM sms_observations o WHERE o.transaction_id = t.id AND o.status = 'linked')
           AND NOT EXISTS (SELECT 1 FROM sms_observations o WHERE o.transaction_id = t.id
             AND o.status IN ('linked','duplicate') AND o.source_type = ? AND COALESCE(o.source_package, '') = ?)
           AND t.id NOT IN (SELECT mm.transaction_id FROM reconciliation_members mm
             JOIN reconciliation_groups g ON g.id = mm.group_id
             WHERE g.kind = 'duplicate' AND g.status = 'user_rejected' AND mm.transaction_id IS NOT NULL
               AND g.id IN (SELECT group_id FROM reconciliation_members WHERE observation_id = ?))
         ORDER BY t.occurred_at`,
        [q.accountId, q.direction, q.amountMinor, q.from, q.to, q.channelType, q.channelPackage ?? '', q.observationId],
      );
      return rows.map(toTransaction);
    },
    /** Observations from one channel with this amount and direction in a window (repeated-amount check). */
    async countSameChannelAmount(q: {
      accountId: Id;
      direction: Transaction['direction'];
      amountMinor: number;
      from: number;
      to: number;
      channelType: SmsObservation['sourceType'];
      channelPackage: string | null;
      excludeId: Id;
    }): Promise<number> {
      const r = await x.first<Row>(
        `SELECT COUNT(*) AS c FROM sms_observations WHERE account_id = ? AND direction = ? AND amount_minor = ?
           AND received_at >= ? AND received_at <= ? AND source_type = ? AND COALESCE(source_package, '') = ?
           AND id <> ? AND status IN ('linked','duplicate')`,
        [q.accountId, q.direction, q.amountMinor, q.from, q.to, q.channelType, q.channelPackage ?? '', q.excludeId],
      );
      return n(r?.c ?? 0);
    },
    /** Stored observations per source and institution: counts only. */
    async coverage(): Promise<{ sourceType: SmsObservation['sourceType']; institutionId: Id | null; count: number; lastAt: number | null }[]> {
      const rows = await x.all<Row>(
        `SELECT source_type, institution_id, COUNT(*) AS c, MAX(received_at) AS t FROM sms_observations
         WHERE status <> 'ignored' GROUP BY source_type, institution_id`,
      );
      return rows.map((row) => ({
        sourceType: s(row.source_type) as SmsObservation['sourceType'],
        institutionId: sn(row.institution_id),
        count: n(row.c),
        lastAt: row.t === null || row.t === undefined ? null : n(row.t),
      }));
    },
    /** Open review items raised for notification observations or their transactions. */
    async openNotificationReviewCount(): Promise<number> {
      const r = await x.first<Row>(
        `SELECT COUNT(DISTINCT ri.id) AS c FROM review_items ri
         JOIN sms_observations o ON (o.id = ri.observation_id OR (ri.transaction_id IS NOT NULL AND o.transaction_id = ri.transaction_id))
         WHERE ri.status = 'open' AND o.source_type = 'notification'`,
      );
      return n(r?.c ?? 0);
    },
    /** Find the previous observation by keyed fingerprint and sender timestamp. */
    async replay(fp: string, receivedAt: number): Promise<SmsObservation | null> {
      const r = await x.first<Row>(
        'SELECT * FROM sms_observations WHERE content_fingerprint = ? AND received_at = ? LIMIT 1',
        [fp, receivedAt],
      );
      return r ? toObservation(r) : null;
    },
    async fillDetails(id: Id, data: Pick<SmsObservation, 'reference' | 'recipientPhone' | 'recipientFingerprint' | 'counterpartyHint'>) {
      await x.run(`UPDATE sms_observations SET reference_value = COALESCE(reference_value, ?),
        recipient_phone = COALESCE(recipient_phone, ?), recipient_fingerprint = COALESCE(recipient_fingerprint, ?),
        counterparty_hint = COALESCE(counterparty_hint, ?) WHERE id = ?`,
        [data.reference ?? null, data.recipientPhone ?? null, data.recipientFingerprint ?? null, data.counterpartyHint ?? null, id]);
    },
    async countByStatus(sourceType: SmsObservation['sourceType'] = 'sms'): Promise<Record<string, number>> {
      const rows = await x.all<Row>('SELECT status, COUNT(*) AS c FROM sms_observations WHERE source_type = ? GROUP BY status', [
        sourceType,
      ]);
      const out: Record<string, number> = {};
      for (const row of rows) out[s(row.status)] = n(row.c);
      return out;
    },
    async lastReceivedAt(sourceType: SmsObservation['sourceType'] = 'sms'): Promise<number | null> {
      const r = await x.first<Row>('SELECT MAX(received_at) AS t FROM sms_observations WHERE source_type = ?', [sourceType]);
      return r && r.t !== null && r.t !== undefined ? n(r.t) : null;
    },
    async setInstitution(id: Id, institutionId: Id | null): Promise<void> {
      await x.run('UPDATE sms_observations SET institution_id = ? WHERE id = ?', [institutionId, id]);
    },
    async listUnresolved(): Promise<SmsObservation[]> {
      return (
        await x.all<Row>("SELECT * FROM sms_observations WHERE status = 'unresolved_account' ORDER BY received_at")
      ).map(toObservation);
    },
  };
}

export function reconciliationRepo(x: SqlExecutor) {
  return {
    async create(
      id: Id,
      kind: ReconciliationKind,
      reason: string,
      at: number,
      members: { transactionId?: Id; observationId?: Id; role: ReconciliationRole }[],
      status: ReconciliationStatus = 'auto',
    ): Promise<void> {
      await x.run('INSERT INTO reconciliation_groups (id, kind, status, reason, created_at) VALUES (?, ?, ?, ?, ?)', [
        id,
        kind,
        status,
        reason,
        at,
      ]);
      for (const mem of members) {
        await x.run(
          'INSERT INTO reconciliation_members (group_id, transaction_id, observation_id, role) VALUES (?, ?, ?, ?)',
          [id, mem.transactionId ?? null, mem.observationId ?? null, mem.role],
        );
      }
    },
    async setStatusForTransaction(transactionId: Id, kind: ReconciliationKind, status: ReconciliationStatus) {
      await x.run(
        `UPDATE reconciliation_groups SET status = ? WHERE kind = ? AND id IN
           (SELECT group_id FROM reconciliation_members WHERE transaction_id = ?)`,
        [status, kind, transactionId],
      );
    },
    async setStatusForObservation(observationId: Id, kind: ReconciliationKind, status: ReconciliationStatus) {
      await x.run(
        `UPDATE reconciliation_groups SET status = ? WHERE kind = ? AND id IN
           (SELECT group_id FROM reconciliation_members WHERE observation_id = ?)`,
        [status, kind, observationId],
      );
    },
    async groupsForTransaction(transactionId: Id): Promise<{ id: Id; kind: ReconciliationKind; status: string }[]> {
      return (
        await x.all<Row>(
          `SELECT g.id, g.kind, g.status FROM reconciliation_groups g JOIN reconciliation_members mm
             ON mm.group_id = g.id WHERE mm.transaction_id = ?`,
          [transactionId],
        )
      ).map((r) => ({ id: s(r.id), kind: s(r.kind) as ReconciliationKind, status: s(r.status) }));
    },
  };
}

// Keep category work and explicit ledger checks from showing the same expense twice.
// Guessed: the app picked a category from keywords; the user has not checked it.
const notInOpenReview = `id NOT IN (
    SELECT transaction_id FROM review_items WHERE status = 'open' AND transaction_id IS NOT NULL
  )`;
const uncategorisedForReview = `
  deleted = 0 AND flow = 'expense' AND category_id IS NULL
  AND ${notInOpenReview}`;
const guessedForReview = `
  deleted = 0 AND flow = 'expense' AND category_source = 'keyword'
  AND category_id IS NOT NULL AND category_id <> 'other_expense'
  AND confidence <> 'user_verified'
  AND ${notInOpenReview}`;

export function reviewRepo(x: SqlExecutor) {
  return {
    async open(item: Omit<ReviewItem, 'status' | 'resolvedAt'>): Promise<void> {
      await x.run(
        `INSERT INTO review_items (id, kind, status, transaction_id, observation_id, related_transaction_id, message,
           created_at) VALUES (?, ?, 'open', ?, ?, ?, ?, ?)`,
        [
          item.id,
          item.kind,
          item.transactionId,
          item.observationId,
          item.relatedTransactionId,
          item.message.slice(0, 200),
          item.createdAt,
        ],
      );
    },
    async openForTransaction(id: Id): Promise<ReviewItem[]> {
      return (await x.all<Row>(
        `SELECT * FROM review_items WHERE status = 'open' AND (transaction_id = ? OR related_transaction_id = ?)
         ORDER BY created_at DESC`, [id, id],
      )).map(toReview);
    },
    async listOpen(): Promise<ReviewItem[]> {
      return (await x.all<Row>("SELECT * FROM review_items WHERE status = 'open' ORDER BY created_at DESC")).map(
        toReview,
      );
    },
    async countPending(): Promise<number> {
      const row = await x.first<{ count: number }>(
        `SELECT (SELECT COUNT(*) FROM review_items WHERE status = 'open') +
                (SELECT COUNT(*) FROM transactions WHERE (${uncategorisedForReview}) OR (${guessedForReview})) AS count`,
      );
      return row?.count ?? 0;
    },
    async transactionsForOpen(): Promise<Transaction[]> {
      return (await x.all<Row>(
        `SELECT * FROM transactions WHERE id IN (
           SELECT transaction_id FROM review_items WHERE status = 'open' AND transaction_id IS NOT NULL
           UNION
           SELECT related_transaction_id FROM review_items WHERE status = 'open' AND related_transaction_id IS NOT NULL
         )`,
      )).map(toTransaction);
    },
    async transfersForOpen(): Promise<Transfer[]> {
      return (await x.all<Row>(
        `SELECT * FROM transfers WHERE id IN (
           SELECT t.transfer_id FROM review_items r JOIN transactions t ON t.id = r.transaction_id
           WHERE r.status = 'open' AND r.kind = 'inferred_transfer' AND t.transfer_id IS NOT NULL
         )`,
      )).map(toTransfer);
    },
    async observationsForOpen(): Promise<SmsObservation[]> {
      return (await x.all<Row>(
        `SELECT * FROM sms_observations WHERE id IN (
           SELECT observation_id FROM review_items
           WHERE status = 'open' AND kind = 'unknown_account' AND observation_id IS NOT NULL
         )`,
      )).map(toObservation);
    },
    async waitingAccountIds(): Promise<Id[]> {
      return (await x.all<{ id: Id }>(
        `SELECT DISTINCT o.id FROM review_items r JOIN sms_observations o ON o.id = r.observation_id
         WHERE r.status = 'open' AND r.kind = 'unknown_account' AND o.status = 'unresolved_account'
         ORDER BY o.received_at, o.id`,
      )).map((row) => row.id);
    },
    async waitingAccountAlerts(ids?: readonly Id[]): Promise<{ reviewId: Id; observation: SmsObservation }[]> {
      if (ids?.length === 0) return [];
      const scope = ids ? `AND o.id IN (${ids.map(() => '?').join(',')})` : '';
      return (await x.all<Row>(
        `SELECT o.*, r.id AS review_id
         FROM review_items r JOIN sms_observations o ON o.id = r.observation_id
         WHERE r.status = 'open' AND r.kind = 'unknown_account' AND o.status = 'unresolved_account' ${scope}
         ORDER BY o.received_at, o.id`,
        ids,
      )).map((row) => ({ reviewId: s(row.review_id), observation: toObservation(row) }));
    },
    async categoriesForReview(): Promise<Transaction[]> {
      return (await x.all<Row>(
        `SELECT * FROM transactions WHERE (${uncategorisedForReview}) OR (${guessedForReview})
         ORDER BY occurred_at DESC, id DESC`,
      )).map(toTransaction);
    },
    async get(id: Id): Promise<ReviewItem | null> {
      const r = await x.first<Row>('SELECT * FROM review_items WHERE id = ?', [id]);
      return r ? toReview(r) : null;
    },
    async close(id: Id, status: 'resolved' | 'dismissed', at: number): Promise<void> {
      await x.run('UPDATE review_items SET status = ?, resolved_at = ? WHERE id = ?', [status, at, id]);
    },
    async closeForTransaction(transactionId: Id, kinds: readonly ReviewKind[], at: number): Promise<void> {
      await x.run(
        `UPDATE review_items SET status = 'resolved', resolved_at = ? WHERE status = 'open'
           AND (transaction_id = ? OR related_transaction_id = ?) AND kind IN (${kinds.map(() => '?').join(',')})`,
        [at, transactionId, transactionId, ...kinds],
      );
    },
  };
}

export function correctionsRepo(x: SqlExecutor) {
  return {
    async record(
      id: Id,
      transactionId: Id | null,
      field: CorrectionField,
      previous: unknown,
      next: unknown,
      at: number,
    ): Promise<void> {
      await x.run(
        `INSERT INTO user_corrections (id, transaction_id, field, previous_value, new_value, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [id, transactionId, field, JSON.stringify(previous ?? null), JSON.stringify(next ?? null), at],
      );
    },
    async forTransaction(transactionId: Id) {
      return x.all<Row>('SELECT * FROM user_corrections WHERE transaction_id = ? ORDER BY created_at', [transactionId]);
    },
  };
}

function toPhone(r: Row): PhoneNumber {
  const slot = r.sim_slot === null ? null : Number(r.sim_slot);
  return {
    id: s(r.id),
    label: s(r.label),
    carrier: s(r.carrier) as PhoneNumber['carrier'],
    simSlot: slot === 1 || slot === 2 ? slot : null,
    numberHint: sn(r.number_hint),
    numberFingerprint: sn(r.number_fingerprint),
    subscriptionId: r.subscription_id === null || r.subscription_id === undefined ? null : n(r.subscription_id),
    createdAt: n(r.created_at),
  };
}

/**
 * SIM subscription IDs only route alerts. Number fingerprints identify wallet destinations.
 */
export function phonesRepo(x: SqlExecutor) {
  return {
    async list(): Promise<PhoneNumber[]> {
      return (await x.all<Row>('SELECT * FROM phone_numbers ORDER BY sim_slot IS NULL, sim_slot, created_at')).map(toPhone);
    },
    async get(id: Id): Promise<PhoneNumber | null> {
      const r = await x.first<Row>('SELECT * FROM phone_numbers WHERE id = ?', [id]);
      return r ? toPhone(r) : null;
    },
    async insert(p: PhoneNumber): Promise<void> {
      await x.run(
        'INSERT INTO phone_numbers (id, label, carrier, sim_slot, number_hint, number_fingerprint, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [p.id, p.label, p.carrier, p.simSlot, p.numberHint, p.numberFingerprint ?? null, p.createdAt],
      );
    },
    async update(p: PhoneNumber): Promise<void> {
      await x.run('UPDATE phone_numbers SET label = ?, carrier = ?, sim_slot = ?, number_hint = ?, number_fingerprint = ? WHERE id = ?', [
        p.label,
        p.carrier,
        p.simSlot,
        p.numberHint,
        p.numberFingerprint ?? null,
        p.id,
      ]);
    },
    async delete(id: Id): Promise<void> {
      await x.run('DELETE FROM phone_numbers WHERE id = ?', [id]);
    },
    /** Learned routing hint; a subscription id points to at most one phone. */
    async setSubscription(id: Id, subscriptionId: number | null): Promise<void> {
      if (subscriptionId !== null) {
        await x.run('UPDATE phone_numbers SET subscription_id = NULL WHERE subscription_id = ? AND id <> ?', [
          subscriptionId,
          id,
        ]);
      }
      await x.run('UPDATE phone_numbers SET subscription_id = ? WHERE id = ?', [subscriptionId, id]);
    },
    async bySubscription(subscriptionId: number): Promise<PhoneNumber | null> {
      const r = await x.first<Row>('SELECT * FROM phone_numbers WHERE subscription_id = ?', [subscriptionId]);
      return r ? toPhone(r) : null;
    },
    async links(): Promise<AccountPhoneLink[]> {
      return (await x.all<Row>('SELECT * FROM account_phone_links ORDER BY created_at')).map((r) => ({
        accountId: s(r.account_id),
        phoneId: s(r.phone_id),
        relation: s(r.relation) as AccountPhoneLink['relation'],
      }));
    },
    async link(l: AccountPhoneLink, at: number): Promise<void> {
      await x.run(
        'INSERT OR IGNORE INTO account_phone_links (account_id, phone_id, relation, created_at) VALUES (?, ?, ?, ?)',
        [l.accountId, l.phoneId, l.relation, at],
      );
    },
    async unlink(l: AccountPhoneLink): Promise<void> {
      await x.run('DELETE FROM account_phone_links WHERE account_id = ? AND phone_id = ? AND relation = ?', [
        l.accountId,
        l.phoneId,
        l.relation,
      ]);
    },
  };
}

export function settingsRepo(x: SqlExecutor) {
  return {
    async get(key: string): Promise<string | null> {
      const r = await x.first<Row>('SELECT value FROM app_settings WHERE key = ?', [key]);
      return r ? s(r.value) : null;
    },
    async set(key: string, value: string, at: number): Promise<void> {
      await x.run(
        `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        [key, value, at],
      );
    },
  };
}

export interface AccountActivity {
  accountId: Id;
  transactionCount: number;
  smsCount: number;
  needsReviewCount: number;
  lastActivityAt: number | null;
}

/** Read-only aggregate queries (counts and dates only; money totals come from the engine). */
export function insightsRepo(x: SqlExecutor) {
  return {
    async accountActivity(from: number, to: number): Promise<AccountActivity[]> {
      const rows = await x.all<Row>(
        `SELECT a.id AS account_id,
           COUNT(t.id) AS tx_count,
           SUM(CASE WHEN t.source = 'sms' THEN 1 ELSE 0 END) AS sms_count,
           SUM(CASE WHEN t.confidence IN ('needs_review','probable') THEN 1 ELSE 0 END) AS review_count,
           MAX(t.occurred_at) AS last_at
         FROM accounts a
         LEFT JOIN transactions t ON t.account_id = a.id AND t.deleted = 0 AND t.occurred_at >= ? AND t.occurred_at < ?
         WHERE a.archived = 0
         GROUP BY a.id ORDER BY a.created_at`,
        [from, to],
      );
      return rows.map((r) => ({
        accountId: s(r.account_id),
        transactionCount: n(r.tx_count),
        smsCount: Number(r.sms_count ?? 0),
        needsReviewCount: Number(r.review_count ?? 0),
        lastActivityAt: r.last_at === null || r.last_at === undefined ? null : n(r.last_at),
      }));
    },
    async merchantStats(merchantId: Id): Promise<{ count: number; firstAt: number | null; lastAt: number | null }> {
      const r = await x.first<Row>(
        `SELECT COUNT(*) AS c, MIN(occurred_at) AS f, MAX(occurred_at) AS l FROM transactions
         WHERE deleted = 0 AND merchant_id = ?`,
        [merchantId],
      );
      return {
        count: n(r?.c ?? 0),
        firstAt: r?.f === null || r?.f === undefined ? null : n(r.f),
        lastAt: r?.l === null || r?.l === undefined ? null : n(r.l),
      };
    },
    async observationForTransaction(transactionId: Id): Promise<SmsObservation | null> {
      const r = await x.first<Row>('SELECT * FROM sms_observations WHERE transaction_id = ? ORDER BY received_at LIMIT 1', [
        transactionId,
      ]);
      return r ? toObservation(r) : null;
    },
    async correctionCount(transactionId: Id): Promise<number> {
      const r = await x.first<Row>('SELECT COUNT(*) AS c FROM user_corrections WHERE transaction_id = ?', [transactionId]);
      return n(r?.c ?? 0);
    },
  };
}

export function repos(x: SqlExecutor) {
  return {
    institutions: institutionsRepo(x),
    accounts: accountsRepo(x),
    categories: categoriesRepo(x),
    merchants: merchantsRepo(x),
    transactions: transactionsRepo(x),
    transfers: transfersRepo(x),
    observations: observationsRepo(x),
    reconciliation: reconciliationRepo(x),
    reviews: reviewRepo(x),
    corrections: correctionsRepo(x),
    phones: phonesRepo(x),
    settings: settingsRepo(x),
    insights: insightsRepo(x),
  };
}

export type Repos = ReturnType<typeof repos>;
