import { CATEGORY } from '../domain/categories';
import type { PaymentChannel, TransactionKind } from '../domain/models';
import { normalizeLabel } from './text';

/**
 * Keyword fallback for categorising a merchant the user has not categorised
 * yet. Generic words only: no brand is assumed to belong to a category. A
 * merchant's learned default (from user corrections) always wins over this.
 */
const RULES: readonly { pattern: RegExp; category: string }[] = [
  { pattern: /\b(restaurant|cafe|caf|coffee|momo|khaja|bakery|kitchen|food|pizza|burger|canteen|bhojanalaya)\b/, category: CATEGORY.food },
  { pattern: /\b(mart|supermarket|grocery|groceries|kirana|bhandar|departmental|fresh|vegetable|dairy)\b/, category: CATEGORY.groceries },
  { pattern: /\b(petrol|fuel|diesel|pump|filling station)\b/, category: CATEGORY.fuel },
  { pattern: /\b(taxi|ride|bus|yatayat|transport|parking|airlines?|air)\b/, category: CATEGORY.transport },
  { pattern: /\b(electricity|nea|water|khanepani|gas|waste)\b/, category: CATEGORY.utilities },
  { pattern: /\b(recharge|top ?up|topup|ntc|ncell|internet|broadband|data pack|isp)\b/, category: CATEGORY.mobileInternet },
  { pattern: /\b(hospital|clinic|pharmacy|medical|medicine|health|dental|lab)\b/, category: CATEGORY.health },
  { pattern: /\b(school|college|university|campus|tuition|academy|exam)\b/, category: CATEGORY.education },
  { pattern: /\b(cinema|movie|cinemas|netflix|spotify|game|games)\b/, category: CATEGORY.entertainment },
  { pattern: /\b(hotel|resort|travel|tours|trek|trekking)\b/, category: CATEGORY.travel },
  { pattern: /\b(insurance|premium)\b/, category: CATEGORY.insurance },
  { pattern: /\b(tax|ird|municipality|nagarpalika|traffic|government|ward office)\b/, category: CATEGORY.taxes },
  { pattern: /\b(rent|house ?owner|landlord)\b/, category: CATEGORY.rent },
  { pattern: /\b(fashion|clothing|store|shop|electronics|mall|traders)\b/, category: CATEGORY.shopping },
];

export function categorizeByKeywords(counterparty: string | null): string | null {
  if (!counterparty) return null;
  const norm = normalizeLabel(counterparty);
  for (const rule of RULES) if (rule.pattern.test(norm)) return rule.category;
  return null;
}

/** Category implied by the transaction's kind or channel alone, if any. */
export function categoryForKind(kind: TransactionKind, channel: PaymentChannel): string | null {
  if (kind === 'fee') return CATEGORY.fees;
  if (kind === 'atm_withdrawal' || channel === 'atm') return CATEGORY.cash;
  if (kind === 'income') return CATEGORY.otherIncome;
  return null;
}
