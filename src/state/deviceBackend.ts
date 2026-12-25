import * as Crypto from 'expo-crypto';

import type { EngineContext } from '../engine/context';
import { Mutex, type SqlDriver } from '../storage/driver';
import Widgets from '../../modules/kharcha-widgets';
import { fingerprintPhone, resetNativeSmsState } from '../parser/native';
import { DatabaseKeyMismatchError, deleteEncryptedDatabase, openEncryptedDatabase } from '../storage/expoDriver';
import { deleteDatabaseKey, getOrCreateDatabaseKey } from '../storage/keyStore';
import { migrate } from '../storage/migrations';
import type { LedgerBackend } from './LedgerProvider';

const lifecycle = new Mutex();
let deviceDb: SqlDriver | null = null;

/** The on-device ledger: one SQLCipher handle, key in the Android Keystore. */
export const deviceBackend: LedgerBackend = {
  open() {
    return lifecycle.lock(async (): Promise<EngineContext> => {
      if (!deviceDb) {
        const key = await getOrCreateDatabaseKey();
        const db = await openEncryptedDatabase(key.hex);
        try {
          await migrate(db);
        } catch (error) {
          await db.close();
          throw error;
        }
        deviceDb = db;
      }
      return { db: deviceDb, newId: () => Crypto.randomUUID(), now: () => Date.now(), fingerprintPhone };
    });
  },
  erase() {
    return lifecycle.lock(async () => {
      if (deviceDb) {
        await deviceDb.close();
        deviceDb = null;
      }
      // Don't drop the SMS queue or the key when SQLite refuses deletion.
      await deleteEncryptedDatabase();
      await resetNativeSmsState();
      await Widgets?.clear();
      await deleteDatabaseKey();
    });
  },
  canEraseAfter: (e) => e instanceof DatabaseKeyMismatchError,
};
