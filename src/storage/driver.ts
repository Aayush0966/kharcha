/**
 * Minimal SQL driver abstraction. The app uses the SQLCipher-backed Expo driver
 * (expoDriver.ts); tests use node:sqlite (testing/nodeSqliteDriver.ts). All
 * repositories and the engine depend only on this interface.
 */
export type SqlValue = string | number | null;

export interface RunResult {
  changes: number;
}

export interface SqlExecutor {
  run(sql: string, params?: readonly SqlValue[]): Promise<RunResult>;
  all<T>(sql: string, params?: readonly SqlValue[]): Promise<T[]>;
  first<T>(sql: string, params?: readonly SqlValue[]): Promise<T | null>;
  /** Runs several statements without parameters (DDL only). */
  exec(sql: string): Promise<void>;
}

export interface SqlDriver extends SqlExecutor {
  /**
   * Runs `fn` inside a transaction. Calls are serialized: no other statement
   * issued through this driver can interleave with an open transaction.
   */
  transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** FIFO async lock used by drivers to serialize work. */
export class Mutex {
  private tail: Promise<void> = Promise.resolve();

  async lock<T>(fn: () => Promise<T>): Promise<T> {
    const previous = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await fn();
    } finally {
      release();
    }
  }
}
