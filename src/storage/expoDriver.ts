import * as SQLite from 'expo-sqlite';

import { Mutex, type RunResult, type SqlDriver, type SqlExecutor, type SqlValue } from './driver';
import { assertHexKey } from './keyStore';

export const DATABASE_NAME = 'kharcha.db';

export class EncryptionUnavailableError extends Error {
  override name = 'EncryptionUnavailableError';
  constructor() {
    super(
      'SQLCipher is not in this build, so the database would be stored unencrypted. ' +
        'Kharcha refuses to open it. Use a development build (not Expo Go) with useSQLCipher enabled.',
    );
  }
}

export class DatabaseKeyMismatchError extends Error {
  override name = 'DatabaseKeyMismatchError';
  constructor() {
    super('The database exists but cannot be decrypted with the key on this device.');
  }
}

class ExpoExecutor implements SqlExecutor {
  constructor(protected readonly db: SQLite.SQLiteDatabase) {}

  async run(sql: string, params: readonly SqlValue[] = []): Promise<RunResult> {
    const r = await this.db.runAsync(sql, params as SqlValue[]);
    return { changes: r.changes };
  }
  async all<T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
    return this.db.getAllAsync<T>(sql, params as SqlValue[]);
  }
  async first<T>(sql: string, params: readonly SqlValue[] = []): Promise<T | null> {
    return this.db.getFirstAsync<T>(sql, params as SqlValue[]);
  }
  async exec(sql: string): Promise<void> {
    await this.db.execAsync(sql);
  }
}

/**
 * SQLCipher-backed driver. Every call goes through one mutex, so a transaction
 * opened with withTransactionAsync cannot pick up unrelated statements (the
 * interleaving hazard described in the expo-sqlite docs). We do not use
 * withExclusiveTransactionAsync: it opens a second connection that would need
 * its own PRAGMA key and would not have foreign keys enabled.
 */
class ExpoSqlCipherDriver extends ExpoExecutor implements SqlDriver {
  private readonly mutex = new Mutex();
  private closed = false;

  override run(sql: string, params?: readonly SqlValue[]) {
    return this.mutex.lock(() => super.run(sql, params));
  }
  override all<T>(sql: string, params?: readonly SqlValue[]) {
    return this.mutex.lock(() => super.all<T>(sql, params));
  }
  override first<T>(sql: string, params?: readonly SqlValue[]) {
    return this.mutex.lock(() => super.first<T>(sql, params));
  }
  override exec(sql: string) {
    return this.mutex.lock(() => super.exec(sql));
  }

  transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
    return this.mutex.lock(async () => {
      let result!: T;
      await this.db.withTransactionAsync(async () => {
        result = await fn(new ExpoExecutor(this.db));
      });
      return result;
    });
  }

  async close(): Promise<void> {
    await this.mutex.lock(async () => {
      if (this.closed) return;
      await this.db.closeAsync();
      this.closed = true;
    });
  }
}

/**
 * Opens the encrypted database. Fails closed: if SQLCipher is missing, or the
 * key does not decrypt the file, it throws instead of falling back to plaintext.
 */
export async function openEncryptedDatabase(hexKey: string, name = DATABASE_NAME): Promise<SqlDriver> {
  assertHexKey(hexKey);
  const db = await SQLite.openDatabaseAsync(name);
  try {
    const cipher = await db.getFirstAsync<{ cipher_version: string }>('PRAGMA cipher_version');
    if (cipher == null) throw new EncryptionUnavailableError();

    // Raw-key form (x'..') skips SQLCipher's passphrase KDF: the key is already
    // 256 bits of CSPRNG output. hexKey was validated above, so interpolation is safe.
    await db.execAsync(`PRAGMA key = "x'${hexKey}'"`);
    try {
      await db.getFirstAsync('SELECT count(*) AS n FROM sqlite_master');
    } catch {
      throw new DatabaseKeyMismatchError();
    }
    await db.execAsync('PRAGMA foreign_keys = ON');
    await db.execAsync('PRAGMA secure_delete = ON');
    await db.execAsync('PRAGMA journal_mode = WAL');
    return new ExpoSqlCipherDriver(db);
  } catch (e) {
    await db.closeAsync().catch(() => undefined);
    throw e;
  }
}

/** Deletes the database file. Used only for the user's explicit "wipe all data". */
export async function deleteEncryptedDatabase(name = DATABASE_NAME): Promise<void> {
  await SQLite.deleteDatabaseAsync(name);
}
