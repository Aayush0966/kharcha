import type { Direction, PaymentChannel, SmsEventKind } from '../domain/models';
import { minor, type Minor } from '../domain/money';

/**
 * The only shape of SMS-derived data allowed to cross from Kotlin into
 * TypeScript. Mirrors `SanitizedEvent` + `BridgeMapper` in
 * modules/kharcha-sms-parser/parser-core. Bump SCHEMA_VERSION on both sides
 * together; the golden fixture file pins the shape.
 *
 * Validation is strict: unknown keys are rejected, so if native code ever
 * started sending extra fields (such as message text) the event is dropped
 * rather than stored.
 */
export const SANITIZED_EVENT_SCHEMA_VERSION = 2;

/** Must equal MAX_LABEL in Extractors.kt. A shorter limit here silently drops alerts with long remarks. */
export const MAX_COUNTERPARTY = 120;

export interface SanitizedSmsEvent {
  schemaVersion: 1 | 2;
  parserVersion: string;
  templateId: string;
  templateVersion: number;
  /** Keyed HMAC of sender + normalized message; cannot be reversed. */
  contentFingerprint: string;
  sender: string;
  receivedAt: number;
  kind: SmsEventKind;
  direction: Direction;
  amountMinor: Minor;
  currency: 'NPR';
  feeMinor: Minor | null;
  balanceMinor: Minor | null;
  /** Last 2-4 digits of the user's account or card, if the message had one. */
  accountHint: string | null;
  referenceFingerprint: string | null;
  /** Last 4 characters of the reference, for display. */
  referenceTail: string | null;
  reference?: string | null;
  recipientPhone?: string | null;
  recipientFingerprint?: string | null;
  /** Merchant or counterparty label; phone and account numbers masked. */
  counterparty: string | null;
  /** Last 4 digits of the counterparty phone/wallet number, if the message had one. */
  counterpartyHint?: string | null;
  channel: PaymentChannel;
  /** 0-100. */
  confidence: number;
}

const KINDS: readonly SmsEventKind[] = [
  'credit',
  'debit',
  'payment',
  'transfer_out',
  'transfer_in',
  'wallet_load',
  'refund',
  'reversal',
  'fee',
];
const CHANNELS: readonly Exclude<PaymentChannel, null>[] = ['atm', 'pos', 'qr', 'interbank', 'wallet', 'online'];

const ALLOWED_KEYS = new Set<keyof SanitizedSmsEvent>([
  'schemaVersion',
  'parserVersion',
  'templateId',
  'templateVersion',
  'contentFingerprint',
  'sender',
  'receivedAt',
  'kind',
  'direction',
  'amountMinor',
  'currency',
  'feeMinor',
  'balanceMinor',
  'accountHint',
  'referenceFingerprint',
  'referenceTail',
  'reference',
  'recipientPhone',
  'recipientFingerprint',
  'counterparty',
  'counterpartyHint',
  'channel',
  'confidence',
]);

export class ContractError extends Error {
  override name = 'ContractError';
}

type Rec = Record<string, unknown>;

function str(o: Rec, k: string, max: number, pattern?: RegExp): string {
  const v = o[k];
  if (typeof v !== 'string' || v.length === 0 || v.length > max) throw new ContractError(`bad ${k}`);
  if (pattern && !pattern.test(v)) throw new ContractError(`bad ${k}`);
  return v;
}

function optStr(o: Rec, k: string, max: number, pattern?: RegExp): string | null {
  return o[k] === null || o[k] === undefined ? null : str(o, k, max, pattern);
}

function int(o: Rec, k: string, min: number, max = Number.MAX_SAFE_INTEGER): number {
  const v = o[k];
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min || v > max) {
    throw new ContractError(`bad ${k}`);
  }
  return v;
}

function optMinor(o: Rec, k: string): Minor | null {
  return o[k] === null || o[k] === undefined ? null : minor(int(o, k, 0));
}

function oneOf<T extends string>(o: Rec, k: string, values: readonly T[]): T {
  const v = o[k];
  if (typeof v !== 'string' || !(values as readonly string[]).includes(v)) throw new ContractError(`bad ${k}`);
  return v as T;
}

const HEX64 = /^[0-9a-f]{64}$/;

/** Validates an untrusted payload from the native bridge. Throws ContractError. */
export function parseSanitizedEvent(input: unknown): SanitizedSmsEvent {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new ContractError('not an object');
  }
  const o = input as Rec;
  for (const key of Object.keys(o)) {
    if (!ALLOWED_KEYS.has(key as keyof SanitizedSmsEvent)) throw new ContractError(`unexpected key ${key}`);
  }
  if (o.schemaVersion !== 1 && o.schemaVersion !== SANITIZED_EVENT_SCHEMA_VERSION) throw new ContractError('unsupported schema');
  if (o.currency !== 'NPR') throw new ContractError('bad currency');

  const channel = o.channel === null || o.channel === undefined ? null : oneOf(o, 'channel', CHANNELS);

  return {
    schemaVersion: o.schemaVersion,
    parserVersion: str(o, 'parserVersion', 32),
    templateId: str(o, 'templateId', 64, /^[a-z0-9_.-]+$/),
    templateVersion: int(o, 'templateVersion', 1, 10_000),
    contentFingerprint: str(o, 'contentFingerprint', 64, HEX64),
    sender: str(o, 'sender', 32, /^[A-Za-z0-9 _.-]+$/),
    receivedAt: int(o, 'receivedAt', 0),
    kind: oneOf(o, 'kind', KINDS),
    direction: oneOf(o, 'direction', ['debit', 'credit'] as const),
    amountMinor: minor(int(o, 'amountMinor', 1)),
    currency: 'NPR',
    feeMinor: optMinor(o, 'feeMinor'),
    balanceMinor: optMinor(o, 'balanceMinor'),
    accountHint: optStr(o, 'accountHint', 4, /^\d{2,4}$/),
    referenceFingerprint: optStr(o, 'referenceFingerprint', 64, HEX64),
    referenceTail: optStr(o, 'referenceTail', 4, /^[A-Z0-9]{1,4}$/),
    reference: optStr(o, 'reference', 64, /^(?=.*\d)[A-Za-z0-9][A-Za-z0-9_/-]{2,62}[A-Za-z0-9]$/),
    recipientPhone: optStr(o, 'recipientPhone', 10, /^9[678]\d{8}$/),
    recipientFingerprint: optStr(o, 'recipientFingerprint', 64, HEX64),
    counterparty: optStr(o, 'counterparty', MAX_COUNTERPARTY),
    counterpartyHint: optStr(o, 'counterpartyHint', 4, /^\d{4}$/),
    channel,
    confidence: int(o, 'confidence', 0, 100),
  };
}

// ---------------------------------------------------------------------------
// Queue envelope (Phase 3)
// ---------------------------------------------------------------------------

/**
 * What the native queue stores around one sanitized event. Built by
 * SmsPipeline.kt (SMS) and NotificationPipeline.kt (app notifications).
 * Validated as strictly as the event: unknown keys reject it.
 */
export type QueuedSource = 'live' | 'import' | 'notification';

export interface QueuedSmsEnvelope {
  /** 'live' from the SMS receiver, 'import' from the inbox importer, 'notification' from the listener. */
  source: QueuedSource;
  /**
   * Android subscription id of the SIM that received the message. A routing
   * hint only: it changes when SIMs are swapped and proves nothing about
   * account ownership. Always null for notifications.
   */
  subscriptionId: number | null;
  /**
   * SMS: set only when the sender matched a VERIFIED provider sender alias.
   * Notification: always set; the provider whose allowlisted, user-selected,
   * signer-pinned app posted it.
   */
  providerId: string | null;
  /** Android package that posted the notification. Null for SMS. */
  packageName: string | null;
  /** Keyed hash of (package, notification key, event time, text). Null for SMS. */
  sourceFingerprint: string | null;
  event: SanitizedSmsEvent;
}

const ENVELOPE_KEYS = new Set(['source', 'subscriptionId', 'providerId', 'packageName', 'sourceFingerprint', 'event']);
const PACKAGE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;

/** Validates a queue entry's JSON. Throws ContractError. */
export function parseQueuedEnvelope(json: string): QueuedSmsEnvelope {
  let input: unknown;
  try {
    input = JSON.parse(json);
  } catch {
    throw new ContractError('envelope is not JSON');
  }
  if (typeof input !== 'object' || input === null || Array.isArray(input)) throw new ContractError('not an object');
  const o = input as Rec;
  for (const key of Object.keys(o)) {
    if (!ENVELOPE_KEYS.has(key)) throw new ContractError(`unexpected key ${key}`);
  }
  const source = oneOf(o, 'source', ['live', 'import', 'notification'] as const);
  const subscriptionId = o.subscriptionId === null || o.subscriptionId === undefined ? null : int(o, 'subscriptionId', 0, 1_000_000);
  const providerId = optStr(o, 'providerId', 32, /^[a-z0-9][a-z0-9-]*$/);
  const packageName = optStr(o, 'packageName', 100, PACKAGE);
  const sourceFingerprint = optStr(o, 'sourceFingerprint', 64, HEX64);
  const event = parseSanitizedEvent(o.event);
  if (source === 'notification') {
    if (subscriptionId !== null) throw new ContractError('notification with subscriptionId');
    if (!providerId || !packageName || !sourceFingerprint) throw new ContractError('notification without source metadata');
    if (!event.sender.startsWith('APP.')) throw new ContractError('notification with SMS sender');
  } else {
    if (packageName !== null || sourceFingerprint !== null) throw new ContractError('SMS with notification metadata');
    if (event.sender.toUpperCase().startsWith('APP.')) throw new ContractError('SMS with reserved sender');
  }
  return { source, subscriptionId, providerId, packageName, sourceFingerprint, event };
}
