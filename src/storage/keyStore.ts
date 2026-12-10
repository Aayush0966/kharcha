import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

/**
 * The database key is 32 random bytes generated on first launch and stored with
 * expo-secure-store. On Android, SecureStore encrypts values with an AES key
 * held in the Android Keystore, so the database key is only recoverable on this
 * device, by this app. It is never logged, exported or backed up
 * (allowBackup=false).
 */
const DB_KEY_NAME = 'kharcha.db.key.v1';
const HEX_KEY = /^[0-9a-f]{64}$/;

export class KeyStoreError extends Error {
  override name = 'KeyStoreError';
}

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}

export interface DatabaseKey {
  hex: string;
  /** True when the key was generated in this call (first launch or after reset). */
  created: boolean;
}

export async function getOrCreateDatabaseKey(): Promise<DatabaseKey> {
  if (!(await SecureStore.isAvailableAsync())) {
    throw new KeyStoreError('Secure key storage is not available on this device.');
  }
  const existing = await SecureStore.getItemAsync(DB_KEY_NAME);
  if (existing !== null) {
    if (!HEX_KEY.test(existing)) throw new KeyStoreError('Stored database key is malformed.');
    return { hex: existing, created: false };
  }
  const bytes = await Crypto.getRandomBytesAsync(32);
  const hex = toHex(bytes);
  await SecureStore.setItemAsync(DB_KEY_NAME, hex, {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return { hex, created: true };
}

/** Removes the key. Only called when the user chooses to wipe all local data. */
export async function deleteDatabaseKey(): Promise<void> {
  await SecureStore.deleteItemAsync(DB_KEY_NAME);
}

export function assertHexKey(hex: string): void {
  if (!HEX_KEY.test(hex)) throw new KeyStoreError('Database key must be 64 lower-case hex characters.');
}
