/**
 * Display wording for transactions. Labels only; no arithmetic on money.
 */
import type { Account, Confidence, Flow, Institution, Transaction, TransactionKind } from '../domain/models';
import { formatMinor, type Minor } from '../domain/money';
import type { Lookups } from './loaders';

export const FLOW_LABEL: Record<Flow, string> = {
  expense: 'Spending',
  income: 'Income',
  internal_transfer: 'Transfer between your accounts',
  refund: 'Refund',
  reversal: 'Reversal',
  excluded: 'Excluded from totals',
};

export const KIND_LABEL: Record<TransactionKind, string> = {
  purchase: 'Purchase',
  merchant_payment: 'Merchant payment',
  bill_payment: 'Bill payment',
  p2p_transfer: 'Sent to a person',
  bank_transfer: 'Bank transfer',
  wallet_load: 'Wallet load',
  atm_withdrawal: 'ATM withdrawal',
  refund: 'Refund',
  reversal: 'Reversal',
  fee: 'Fee',
  income: 'Income',
  other: 'Other',
};

export function statusLabel(c: Confidence): { label: string; needsReview: boolean } {
  switch (c) {
    case 'user_verified':
      return { label: 'Checked by you', needsReview: false };
    case 'confirmed':
      return { label: 'Confirmed', needsReview: false };
    case 'probable':
      return { label: 'Probable', needsReview: true };
    case 'needs_review':
      return { label: 'Needs review', needsReview: true };
  }
}

export function accountLabel(a: Account | undefined, institutions?: Map<string, Institution>): string {
  if (!a) return 'Unknown account';
  const inst = a.institutionId ? institutions?.get(a.institutionId) : undefined;
  const hint = a.numberHint ? ` ··${a.numberHint}` : '';
  return inst && !a.name.toLowerCase().includes(inst.name.toLowerCase().split(' ')[0]!)
    ? `${a.name}${hint} · ${inst.name}`
    : `${a.name}${hint}`;
}

export function categoryName(id: string | null, l: Lookups): string {
  if (!id) return 'Uncategorised';
  return l.categories.get(id)?.name ?? 'Uncategorised';
}

/** Headline for a row: who was paid, else what kind of movement it was. */
export function titleFor(tx: Transaction, l: Lookups): string {
  if (tx.flow === 'internal_transfer') {
    return tx.direction === 'debit' ? 'Moved out' : 'Moved in';
  }
  if (tx.counterparty) return tx.counterparty;
  if (tx.flow === 'expense') return categoryName(tx.categoryId, l);
  return KIND_LABEL[tx.kind];
}

/** Signed display amount: money in shows "+", spending shows no sign. */
export function displayAmount(tx: Pick<Transaction, 'amountMinor' | 'direction'>): string {
  const base = formatMinor(tx.amountMinor);
  return tx.direction === 'credit' ? `+${base}` : base;
}

export function money(m: Minor): string {
  return formatMinor(m);
}

/** Where a row came from; manual entries carry no label. */
export const SOURCE_LABEL: Record<Transaction['source'], string | null> = {
  manual: null,
  sms: 'Message',
  inferred: 'Inferred',
};

/** Text a screen reader speaks for a row. */
export function rowAccessibilityLabel(tx: Transaction, l: Lookups, date: string): string {
  const account = accountLabel(l.accounts.get(tx.accountId), l.institutions);
  const status = statusLabel(tx.confidence);
  return [
    titleFor(tx, l),
    `${tx.direction === 'credit' ? 'received' : 'paid'} ${formatMinor(tx.amountMinor)}`,
    FLOW_LABEL[tx.flow],
    account,
    SOURCE_LABEL[tx.source] ? `from ${SOURCE_LABEL[tx.source]!.toLowerCase()}` : null,
    date,
    status.needsReview ? status.label : null,
  ]
    .filter(Boolean)
    .join(', ');
}
