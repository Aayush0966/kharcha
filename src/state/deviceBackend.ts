import * as Crypto from 'expo-crypto';

import { resetNativeSmsState } from '../parser/native';
import { DatabaseKeyMismatchError, deleteEncryptedDatabase, openEncryptedDatabase } from '../storage/expoDriver';
import { deleteDatabaseKey, getOrCreateDatabaseKey } from '../storage/keyStore';
import { migrate } from '../storage/migrations';
import type { LedgerBackend } from './LedgerProvider';

/** The on-device ledger: SQLCipher database, key in the Android Keystore. */
export const deviceBackend: LedgerBackend = {
  async open() {
    const key = await getOrCreateDatabaseKey();
    const db = await openEncryptedDatabase(key.hex);
    await migrate(db);
    return { db, newId: () => Crypto.randomUUID(), now: () => Date.now() };
  },
  async erase() {
    // Stop tracking and drop queued (sanitized) events first, so nothing refills the new ledger.
    await resetNativeSmsState();
    await deleteEncryptedDatabase();
    await deleteDatabaseKey();
  },
  canEraseAfter: (e) => e instanceof DatabaseKeyMismatchError,
};
