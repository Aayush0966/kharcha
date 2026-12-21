import type { ImageLine } from '../../modules/kharcha-pdf-text';
import { isReceiptLabel } from './receipt';

/**
 * Turns the loose lines found on a receipt screenshot into the text a PDF of
 * it would give: a label and its value on one row, rows from top to bottom.
 */
export function screenshotText(found: readonly ImageLine[]): string {
  const rows: ImageLine[][] = [];
  for (const line of [...found].sort((a, b) => a.top - b.top)) {
    const row = rows.find((r) => sameRow(r[0]!, line));
    if (row) row.push(line);
    else rows.push([line]);
  }
  const lines = rows.map((r) => r.sort((a, b) => a.left - b.left).map((l) => l.text.trim()).join('  '));
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const next = lines[i + 1];
    // Some receipts print the value under its label.
    if (isReceiptLabel(lines[i]!) && next !== undefined && !isReceiptLabel(next)) {
      out.push(`${lines[i]}  ${next}`);
      i++;
    } else out.push(lines[i]!);
  }
  return out.join('\n');
}

/** The middle of either line falls inside the other, so tall and short text on one row still pair up. */
function sameRow(a: ImageLine, b: ImageLine): boolean {
  const middle = (l: ImageLine) => (l.top + l.bottom) / 2;
  const inside = (y: number, l: ImageLine) => y >= l.top && y <= l.bottom;
  return inside(middle(a), b) && inside(middle(b), a);
}
