import type { Minor } from '../domain/money';
import { NOTE_ART, NOTE_ART_LIGHT } from './noteArt';

/**
 * Money-stack geometry. Pure and deterministic; no rendering here.
 *
 * Invariant (tested): a stack's height is exactly proportional to its amount.
 * Every stack in one scene uses the same note denomination and the same
 * height per paisa, so NPR 5,000 stands exactly 6.25x as tall as NPR 800.
 *
 * Amounts come from the engine (spendingForPeriod.byCategory). This module
 * only turns them into shapes; it never sums money.
 */

/** Fictional Kharcha specimen notes, in paisa. Not legal tender designs. */
export const DENOMINATIONS_MINOR = [10_000, 50_000, 100_000, 500_000] as const; // Rs 100, 500, 1,000, 5,000

/** Note footprint in world units (roughly banknote proportions). */
export const NOTE_W = 1.6;
export const NOTE_D = 0.74;
const GAP_X = 0.5;
const GAP_Z = 0.55;
/** The tallest stack in a scene is this many world units high. */
export const MAX_STACK_HEIGHT = 3.4;
/** Above this many notes per stack, bands mark bundles of 10 instead of single notes. */
const MAX_SINGLE_BANDS = 40;

export interface StackInput {
  categoryId: string;
  amountMinor: Minor;
}

export interface StackSpec {
  categoryId: string;
  amountMinor: Minor;
  /** amountMinor / denomination, exact as a float of two integers. */
  noteCount: number;
  /** World height; heightPerMinor * amountMinor. */
  height: number;
  /** Number of band lines drawn up the sides (one per note or per bundle). */
  bands: number;
  /** Bottom-left-back corner on the floor (y = 0). */
  x: number;
  z: number;
  /** Share of the largest stack, 0-1, for the 2D fallback bars. */
  shareOfMax: number;
}

export interface StackScene {
  denominationMinor: number;
  heightPerMinor: number;
  /** Notes per band line: 1 or 10. */
  notesPerBand: number;
  stacks: StackSpec[];
  columns: number;
  /** Half-extent of the layout on x and z, for framing. */
  extentX: number;
  extentZ: number;
}

export function chooseDenomination(maxAmountMinor: number): number {
  for (const d of DENOMINATIONS_MINOR) {
    if (maxAmountMinor / d <= MAX_SINGLE_BANDS) return d;
  }
  return DENOMINATIONS_MINOR[3];
}

export function buildStackScene(inputs: readonly StackInput[], options: { maxHeight?: number } = {}): StackScene {
  const items = inputs.filter((i) => i.amountMinor > 0);
  const maxHeight = options.maxHeight ?? MAX_STACK_HEIGHT;
  const maxAmount = items.reduce((m, i) => Math.max(m, i.amountMinor), 0);
  const denominationMinor = chooseDenomination(maxAmount);
  const heightPerMinor = maxAmount > 0 ? maxHeight / maxAmount : 0;
  const maxNotes = maxAmount / denominationMinor;
  const notesPerBand = maxNotes <= MAX_SINGLE_BANDS ? 1 : 10;

  // Largest first, front row first; stable by category id for ties.
  const sorted = [...items].sort((a, b) => b.amountMinor - a.amountMinor || a.categoryId.localeCompare(b.categoryId));
  const columns = sorted.length <= 3 ? Math.max(1, sorted.length) : sorted.length <= 8 ? 4 : 5;
  const rows = Math.ceil(sorted.length / columns);
  const pitchX = NOTE_W + GAP_X;
  const pitchZ = NOTE_D + GAP_Z;
  const extentX = (columns * pitchX - GAP_X) / 2;
  const extentZ = (rows * pitchZ - GAP_Z) / 2;

  const stacks = sorted.map((item, i) => {
    const col = i % columns;
    const row = Math.floor(i / columns);
    const noteCount = item.amountMinor / denominationMinor;
    return {
      categoryId: item.categoryId,
      amountMinor: item.amountMinor,
      noteCount,
      height: item.amountMinor * heightPerMinor,
      bands: Math.floor(noteCount / notesPerBand),
      x: -extentX + col * pitchX,
      // Row 0 (largest) sits at the back so tall stacks do not hide short ones.
      z: -extentZ + row * pitchZ,
      shareOfMax: maxAmount > 0 ? item.amountMinor / maxAmount : 0,
    };
  });

  return { denominationMinor, heightPerMinor, notesPerBand, stacks, columns, extentX, extentZ };
}

/** Level of detail: full note artwork up to 8 stacks, a lighter version above. */
export function artFor(stackCount: number): readonly number[] {
  return stackCount > 8 ? NOTE_ART_LIGHT : NOTE_ART;
}
