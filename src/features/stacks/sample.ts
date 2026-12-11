import { CATEGORY } from '../../domain/categories';
import { minor } from '../../domain/money';
import type { StackInput } from '../../visual/stackGeometry';

/**
 * Synthetic preview shown only when the chosen month has no spending. It is
 * labelled "Sample data" on screen, is never stored, and cannot be opened.
 * The pair mirrors the reference case: NPR 5,000 beside NPR 800.
 */
export const SAMPLE_STACKS: readonly StackInput[] = [
  { categoryId: CATEGORY.rent, amountMinor: minor(500_000) },
  { categoryId: CATEGORY.food, amountMinor: minor(80_000) },
];

/**
 * A fuller month for the Overview scene when there is no spending yet. Shown
 * as "SAMPLE · NOT YOUR SPENDING", never stored. Keeps the NPR 5,000 / 800 pair.
 */
export const HOME_SAMPLE_STACKS: readonly StackInput[] = [
  { categoryId: CATEGORY.rent, amountMinor: minor(500_000) },
  { categoryId: CATEGORY.groceries, amountMinor: minor(320_000) },
  { categoryId: CATEGORY.transport, amountMinor: minor(150_000) },
  { categoryId: CATEGORY.utilities, amountMinor: minor(110_000) },
  { categoryId: CATEGORY.food, amountMinor: minor(80_000) },
];
