import type { CurrencyCode, Minor } from './money';

export type Id = string;
export type EpochMs = number;

// ---------------------------------------------------------------------------
// Institutions and user-owned accounts
// ---------------------------------------------------------------------------

export type InstitutionKind = 'bank' | 'wallet' | 'payment_network' | 'cash' | 'other';

/**
 * A financial institution. Built-in rows come from `src/institutions/profiles.ts`;
 * users can add their own. Sender IDs are never shipped unless verified: see
 * `institution_senders`, which holds only mappings the user has confirmed.
 */
export interface Institution {
  id: Id;
  name: string;
  kind: InstitutionKind;
  /** Lower-case names that may appear in message text, e.g. "esewa". */
  aliases: readonly string[];
  isBuiltin: boolean;
}

export type AccountKind = 'bank_account' | 'wallet' | 'card' | 'cash' | 'other';

/** An account the user owns. Counterparty accounts are never stored. */
export interface Account {
  id: Id;
  institutionId: Id | null;
  name: string;
  kind: AccountKind;
  currency: CurrencyCode;
  /** Last 2-4 digits of the account or card number, as the user entered them. */
  numberHint: string | null;
  openingBalanceMinor: Minor;
  /** Beginning of the day for a dated balance, or null for a manual baseline. */
  openingBalanceAt: EpochMs | null;
  archived: boolean;
  createdAt: EpochMs;
  updatedAt: EpochMs;
}

/** A sender ID the user confirmed belongs to an institution. */
export interface InstitutionSender {
  sender: string;
  institutionId: Id;
  confirmedAt: EpochMs;
}

// ---------------------------------------------------------------------------
// Observations (sanitized; source text lives separately in the native archive)
// ---------------------------------------------------------------------------

/**
 * Where an observation came from. Manual entries are transactions without an
 * observation, so they have no observation source.
 */
export type ObservationSource = 'sms' | 'notification';

export type SmsEventKind =
  | 'credit'
  | 'debit'
  | 'payment'
  | 'transfer_out'
  | 'transfer_in'
  | 'wallet_load'
  | 'refund'
  | 'reversal'
  | 'fee';

export type Direction = 'debit' | 'credit';

export type PaymentChannel = 'atm' | 'pos' | 'qr' | 'interbank' | 'wallet' | 'online' | null;

export type ObservationStatus = 'linked' | 'duplicate' | 'unresolved_account' | 'ignored';

/**
 * One sanitized piece of evidence: an SMS alert or an app notification. Kept
 * in the `sms_observations` table for both sources (the name predates
 * notifications). Several observations can support one transaction.
 */
export interface SmsObservation {
  id: Id;
  sourceType: ObservationSource;
  /** Android package that posted the notification; null for SMS. */
  sourcePackage: string | null;
  /** Keyed hash identifying one notification posting; null for SMS. */
  sourceFingerprint: string | null;
  /** Provider from the native registry (verified SMS alias or approved app), if any. */
  providerId: string | null;
  contentFingerprint: string;
  /** SMS sender ID, or the synthetic "APP.<PROVIDER>" for notifications. */
  sender: string;
  receivedAt: EpochMs;
  institutionId: Id | null;
  accountId: Id | null;
  kind: SmsEventKind;
  direction: Direction;
  amountMinor: Minor;
  currency: CurrencyCode;
  feeMinor: Minor | null;
  balanceMinor: Minor | null;
  accountHint: string | null;
  referenceFingerprint: string | null;
  referenceTail: string | null;
  counterparty: string | null;
  reference?: string | null;
  recipientPhone?: string | null;
  recipientFingerprint?: string | null;
  /** Last four digits when only a masked destination was provided. */
  counterpartyHint?: string | null;
  channel: PaymentChannel;
  templateId: string;
  templateVersion: number;
  parserVersion: string;
  parseConfidence: number;
  /**
   * Android subscription id of the receiving SIM, when known. A routing hint
   * for picking between the user's accounts, never proof of ownership.
   */
  simSubscriptionId: number | null;
  status: ObservationStatus;
  transactionId: Id | null;
  createdAt: EpochMs;
}

// ---------------------------------------------------------------------------
// Transactions and categories
// ---------------------------------------------------------------------------

/**
 * How a transaction affects spending. Only `expense` adds to spending;
 * `refund` and `reversal` subtract (see engine/spending.ts). Transfers between
 * owned accounts are `internal_transfer` and never count.
 */
export type Flow = 'expense' | 'income' | 'internal_transfer' | 'refund' | 'reversal' | 'excluded';

export type TransactionKind =
  | 'purchase'
  | 'merchant_payment'
  | 'bill_payment'
  | 'p2p_transfer'
  | 'bank_transfer'
  | 'wallet_load'
  | 'atm_withdrawal'
  | 'refund'
  | 'reversal'
  | 'fee'
  | 'income'
  | 'other';

/**
 * How a transaction was created. 'sms' predates app notifications and means
 * "created from an automatic observation" (SMS or app notification); see
 * `capture` for which. Kept as-is so existing rows and the table CHECK stay valid.
 */
export type TransactionSource = 'manual' | 'sms' | 'inferred';

/**
 * Which automatic sources back a transaction, maintained by the repository
 * from its observations: one SMS channel, one notification channel, or
 * several sources matched into one transaction. Null when none.
 */
export type TransactionCapture = 'sms' | 'notification' | 'multiple';

/**
 * - confirmed: deterministic evidence (both legs seen, or a clear single parse)
 * - probable: inferred with good evidence, shown normally
 * - needs_review: shown with a review item; still counted by its flow
 * - user_verified: the user set or confirmed it; the engine never overrides it
 */
export type Confidence = 'confirmed' | 'probable' | 'needs_review' | 'user_verified';

/**
 * How the category was chosen:
 * - user: the user picked or confirmed it
 * - merchant: the merchant's learned default (from earlier user corrections)
 * - keyword: a keyword guess from the counterparty name — unconfirmed
 * - kind: implied by the transaction kind/channel (fee, ATM, income)
 * - fallback: no idea; filed under Other expense / Other income
 * Keyword guesses and fallbacks wait in Review until the user checks them.
 */
export type CategorySource = 'user' | 'merchant' | 'keyword' | 'kind' | 'fallback';

export interface Transaction {
  id: Id;
  accountId: Id;
  direction: Direction;
  amountMinor: Minor;
  currency: CurrencyCode;
  occurredAt: EpochMs;
  /** Posting date confirmed against a bank statement. Does not change ledger timing. */
  statementAt?: EpochMs | null;
  flow: Flow;
  kind: TransactionKind;
  /** Prevent an unrelated later credit from overriding a known recipient mismatch. */
  externalRecipient?: boolean;
  /** Masked destination in Activity. */
  recipientHint?: string | null;
  categoryId: Id | null;
  /** How categoryId was chosen; null for rows recorded before it was tracked. */
  categorySource?: CategorySource | null;
  merchantId: Id | null;
  counterparty: string | null;
  note: string | null;
  source: TransactionSource;
  confidence: Confidence;
  /** The expense a refund or reversal offsets. */
  linkedTransactionId: Id | null;
  transferId: Id | null;
  /** Read-only here: derived from linked observations by the repository. Optional for callers that build rows. */
  capture?: TransactionCapture | null;
  deleted: boolean;
  createdAt: EpochMs;
  updatedAt: EpochMs;
}

export type CategoryKind = 'expense' | 'income' | 'system';

export interface Category {
  id: Id;
  name: string;
  kind: CategoryKind;
  isBuiltin: boolean;
}

// ---------------------------------------------------------------------------
// Transfers and reconciliation groups
// ---------------------------------------------------------------------------

export type TransferStatus =
  /** Both legs observed (or entered) and linked. */
  | 'matched'
  /** One leg observed; the other was inferred from an owned-account hint. */
  | 'inferred_counterpart'
  | 'user_confirmed';

export interface Transfer {
  id: Id;
  fromAccountId: Id;
  toAccountId: Id;
  debitTransactionId: Id;
  creditTransactionId: Id;
  amountMinor: Minor;
  /** Debit minus credit when the sending side was charged a fee in the same leg. */
  feeMinor: Minor;
  status: TransferStatus;
  createdAt: EpochMs;
}

export type ReconciliationKind = 'transfer' | 'refund' | 'reversal' | 'duplicate' | 'manual_sms_merge';
export type ReconciliationStatus = 'auto' | 'user_confirmed' | 'user_rejected';
export type ReconciliationRole =
  | 'debit_leg'
  | 'credit_leg'
  | 'original'
  | 'offset'
  | 'canonical'
  | 'duplicate';

export interface ReconciliationGroup {
  id: Id;
  kind: ReconciliationKind;
  status: ReconciliationStatus;
  /** Short machine-readable explanation, e.g. "amount+window+alias". */
  reason: string;
  createdAt: EpochMs;
}

export interface ReconciliationMember {
  groupId: Id;
  transactionId: Id | null;
  observationId: Id | null;
  role: ReconciliationRole;
}

// ---------------------------------------------------------------------------
// Merchants and aliases
// ---------------------------------------------------------------------------

export interface Merchant {
  id: Id;
  name: string;
  defaultCategoryId: Id | null;
  createdAt: EpochMs;
}

export type AliasSource = 'observed' | 'user';

export interface MerchantAlias {
  alias: string;
  merchantId: Id;
  source: AliasSource;
}

// ---------------------------------------------------------------------------
// User corrections and review items
// ---------------------------------------------------------------------------

export type CorrectionField =
  | 'direction'
  | 'category'
  | 'flow'
  | 'merchant'
  | 'account'
  | 'amount'
  | 'transfer_link'
  | 'duplicate'
  | 'refund_link';

export interface UserCorrection {
  id: Id;
  transactionId: Id | null;
  field: CorrectionField;
  /** JSON text. Never contains message text. */
  previousValue: string | null;
  newValue: string | null;
  createdAt: EpochMs;
}

export type ReviewKind =
  | 'unknown_account'
  | 'possible_duplicate'
  | 'manual_sms_match'
  | 'inferred_transfer'
  | 'unlinked_refund'
  | 'low_confidence'
  | 'cash_withdrawal'
  /** A debit names a wallet the user owns, but the wording does not show it was a top-up of their own wallet. */
  | 'possible_wallet_topup'
  /** A transfer-type message whose other side is not one of the user's accounts as far as Kharcha can tell. */
  | 'unmatched_transfer';

export type ReviewStatus = 'open' | 'resolved' | 'dismissed';

export interface ReviewItem {
  id: Id;
  kind: ReviewKind;
  status: ReviewStatus;
  transactionId: Id | null;
  observationId: Id | null;
  relatedTransactionId: Id | null;
  /** Short human-readable explanation; never contains message text. */
  message: string;
  createdAt: EpochMs;
  resolvedAt: EpochMs | null;
}

// ---------------------------------------------------------------------------
// Phones / SIMs (Phase 2). Informational only: never proof of ownership.
// ---------------------------------------------------------------------------

export type Carrier = 'ntc' | 'ncell' | 'other';

export interface PhoneNumber {
  id: Id;
  label: string;
  carrier: Carrier;
  simSlot: 1 | 2 | null;
  /** Device-keyed comparison for wallet destinations, independent of SIM routing. */
  numberFingerprint?: string | null;
  /** Last 2-4 digits only; the full SIM number is never stored here. */
  numberHint: string | null;
  /**
   * Android subscription id learned when the user assigned a message that
   * arrived on this SIM. Optional routing hint; cleared when it stops matching.
   */
  subscriptionId: number | null;
  createdAt: EpochMs;
}

export type PhoneRelation = 'receives_alerts' | 'wallet_login';

export interface AccountPhoneLink {
  accountId: Id;
  phoneId: Id;
  relation: PhoneRelation;
}
