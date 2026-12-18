import type { Code } from '../diagnostics/appLog';
import type { EngineContext } from '../engine/context';
import { ingestValidatedEvent } from '../engine/ingest';
import { ackNativeQueue, drainNativeQueue } from '../parser/native';
import { parseQueuedEnvelope } from '../parser/contract';

export interface DrainSummary {
  stored: number;
  replays: number;
  rejected: number;
  /** True when a database error stopped the drain; the rest stays queued for next time. */
  interrupted: boolean;
}

const BATCH = 50;

/**
 * Moves sanitized events from the native queue into the ledger, oldest first.
 * The queue holds SMS and app-notification events alike; both enter the same
 * engine through `ingestValidatedEvent`.
 *
 * - Each event is ingested in its own database transaction.
 * - Accepted records leave the pending queue after a ledger commit.
 *   The ! prefix routes rejected archive entries to Review instead.
 * - A database error stops the drain without acknowledging that event or any
 *   later one, so order is kept and nothing is lost; the next drain retries.
 * - Redelivered events are exact replays and only restored fields trigger a refresh.
 */
export async function drainSmsQueue(
  ctx: EngineContext,
  onBatch?: (s: DrainSummary) => void,
  maxBatches = 40,
  onEvents?: (rows: { at: number; code: Code }[]) => void,
): Promise<DrainSummary> {
  const sum: DrainSummary = { stored: 0, replays: 0, rejected: 0, interrupted: false };
  for (let b = 0; b < maxBatches; b++) {
    const items = await drainNativeQueue(BATCH);
    if (items.length === 0) break;
    const done: string[] = [];
    const outcomes: { at: number; code: Code }[] = [];
    for (const item of items) {
      let envelope;
      try {
        envelope = parseQueuedEnvelope(item.json);
      } catch {
        outcomes.push({ at: Date.now(), code: 'envelope_rejected' });
        sum.rejected++;
        done.push(item.id.startsWith('a') ? '!' + item.id : item.id);
        continue;
      }
      try {
        const res = await ingestValidatedEvent(ctx, envelope.event, {
          subscriptionId: envelope.subscriptionId,
          providerId: envelope.providerId,
          source: envelope.source === 'notification' ? 'notification' : 'sms',
          packageName: envelope.packageName,
          sourceFingerprint: envelope.sourceFingerprint,
        });
        const source = envelope.source === 'notification' ? 'notification' : 'sms';
        const outcome = (res.status === 'linked' && res.mergedWith) || (res.status === 'replay' && res.enriched)
          ? 'matched' : res.status;
        outcomes.push({ at: Date.now(), code: `${source}_${outcome}` });
        if (res.status === 'replay' && !res.enriched) sum.replays++;
        else if (res.status === 'rejected') sum.rejected++;
        else sum.stored++;
        done.push(res.status === 'rejected' && item.id.startsWith('a') ? '!' + item.id : item.id);
      } catch {
        sum.interrupted = true;
        break;
      }
    }
    await ackNativeQueue(done);
    onEvents?.(outcomes);
    onBatch?.(sum);
    if (sum.interrupted || items.length < BATCH) break;
  }
  return sum;
}
