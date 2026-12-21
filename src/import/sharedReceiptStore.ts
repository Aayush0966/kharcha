import type { SharedReceiptPayload } from '../../modules/kharcha-pdf-text';

/**
 * Hand-off between the share watcher (which receives the native payload)
 * and the review screen (which consumes it once). In-memory only: the
 * shared files already live in the app cache, and a receipt the user
 * never reviews is never saved.
 */
let pending: SharedReceiptPayload | null = null;

export function setPendingSharedReceipt(payload: SharedReceiptPayload): void {
  pending = payload;
}

export function takePendingSharedReceipt(): SharedReceiptPayload | null {
  const payload = pending;
  pending = null;
  return payload;
}

export function hasPendingSharedReceipt(): boolean {
  return pending !== null;
}
