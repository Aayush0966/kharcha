import type { Institution } from '../domain/models';

const LEGAL_SUFFIX = /\b(pvt\.?|p\.?|private|ltd\.?|limited|inc\.?|co\.?)\b/g;

/** Canonical form of a merchant/counterparty label for alias lookup. */
export function normalizeLabel(label: string): string {
  return label
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[•*xX]{2,}\d*/g, ' ') // masked digit runs
    .replace(/[^\p{L}\p{N}&]+/gu, ' ')
    .replace(LEGAL_SUFFIX, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function containsWord(haystack: string, needle: string): boolean {
  if (needle.length === 0) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|\\s)${escaped}(\\s|$)`).test(haystack);
}

/**
 * Finds institutions whose brand alias appears in `text` (for example a bank
 * message that says the money went to eSewa). Longest alias wins.
 */
export function institutionsMentioned(text: string | null, institutions: readonly Institution[]): Institution[] {
  if (!text) return [];
  const norm = normalizeLabel(text);
  const hits: { inst: Institution; len: number }[] = [];
  for (const inst of institutions) {
    let best = 0;
    for (const alias of inst.aliases) {
      const a = normalizeLabel(alias);
      if (a.length > best && containsWord(norm, a)) best = a.length;
    }
    if (best > 0) hits.push({ inst, len: best });
  }
  return hits.sort((a, b) => b.len - a.len).map((h) => h.inst);
}

/** True when the label is the institution's own name ("GLOBAL IME BANK LTD."), not a person or shop that mentions it. */
export function isInstitutionItself(label: string | null, inst: Institution): boolean {
  if (!label) return false;
  const norm = normalizeLabel(label);
  return norm !== '' && [inst.name, ...inst.aliases].some((name) => normalizeLabel(name) === norm);
}

/** True when the last digits of two account hints agree. */
export function hintsMatch(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const len = Math.min(a.length, b.length);
  if (len < 2) return false;
  return a.slice(-len) === b.slice(-len);
}
