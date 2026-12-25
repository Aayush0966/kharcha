import type { SqlExecutor } from '../storage/driver';

/** What the parser read next to what the user kept, so mistakes can be found and fixed. */
export interface LearningData {
  /** Shared receipts: text, parsed fields, and the payment each became. */
  receipts: unknown[];
  /** Payments from alerts that the user changed. `contentFingerprint` finds the alert in `captures`. */
  corrections: unknown[];
}

const json = (value: string | null) => (value === null ? null : JSON.parse(value) as unknown);

export async function loadLearningData(db: SqlExecutor): Promise<LearningData> {
  const receipts = await db.all<Record<string, string | number | null>>(
    `SELECT s.received_at, s.source, s.outcome, s.body, s.parsed_json,
        t.direction, t.amount_minor, t.occurred_at, t.counterparty, t.category_id, t.deleted
       FROM receipt_sources s LEFT JOIN transactions t ON t.id = s.transaction_id ORDER BY s.received_at`,
  );
  const corrections = await db.all<Record<string, string | number | null>>(
    `SELECT o.content_fingerprint, o.source_type, o.provider_id, o.template_id, o.parser_version,
        c.field, c.previous_value, c.new_value, c.created_at
       FROM user_corrections c JOIN sms_observations o ON o.transaction_id = c.transaction_id
      ORDER BY c.created_at`,
  );
  return {
    receipts: receipts.map((r) => ({
      at: r.received_at, source: r.source, outcome: r.outcome, text: r.body, parsed: json(r.parsed_json as string),
      final: r.direction === null ? null : {
        direction: r.direction, amountMinor: r.amount_minor, occurredAt: r.occurred_at,
        counterparty: r.counterparty, categoryId: r.category_id, deleted: r.deleted === 1,
      },
    })),
    corrections: corrections.map((c) => ({
      contentFingerprint: c.content_fingerprint, source: c.source_type, provider: c.provider_id, template: c.template_id,
      parserVersion: c.parser_version, field: c.field, previous: json(c.previous_value as string | null),
      corrected: json(c.new_value as string | null), at: c.created_at,
    })),
  };
}

/**
 * Validates the native raw-capture export before it is written to a shareable
 * file, so a malformed payload fails in the app instead of producing a
 * truncated or misleading archive.
 */
export function rawCaptureExportFile(
  captured: string, learning: LearningData, now: number,
): { name: string; contents: string; count: number } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(captured);
  } catch {
    throw new Error('Raw capture export was unreadable. Nothing was shared.');
  }
  const record = parsed as { format?: unknown; captures?: unknown; count?: unknown } | null;
  if (!record || record.format !== 'kharcha-raw-captures' || !Array.isArray(record.captures)) {
    throw new Error('Raw capture export was unreadable. Nothing was shared.');
  }
  const count = record.captures.length;
  if (typeof record.count === 'number' && record.count !== count) {
    throw new Error('Raw capture export was incomplete. Nothing was shared.');
  }
  return {
    name: `kharcha-raw-captures-${now}.json`,
    contents: JSON.stringify({ ...record, version: 2, ...learning }, null, 2),
    count: count + learning.receipts.length,
  };
}
