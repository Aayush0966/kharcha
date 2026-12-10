// Test-only driver backed by Node's built-in SQLite. Never imported by app code.
import { DatabaseSync } from 'node:sqlite';

import { Mutex, type RunResult, type SqlDriver, type SqlExecutor, type SqlValue } from '../driver';

class NodeExecutor implements SqlExecutor {
  constructor(protected readonly db: DatabaseSync) {}

  async run(sql: string, params: readonly SqlValue[] = []): Promise<RunResult> {
    const r = this.db.prepare(sql).run(...params);
    return { changes: Number(r.changes) };
  }

  async all<T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
    return this.db.prepare(sql).all(...params) as T[];
  }

  async first<T>(sql: string, params: readonly SqlValue[] = []): Promise<T | null> {
    return (this.db.prepare(sql).get(...params) as T | undefined) ?? null;
  }

  async exec(sql: string): Promise<void> {
    this.db.exec(sql);
  }
}

export class NodeSqliteDriver extends NodeExecutor implements SqlDriver {
  private readonly mutex = new Mutex();

  static open(path = ':memory:'): NodeSqliteDriver {
    const db = new DatabaseSync(path);
    db.exec('PRAGMA foreign_keys = ON');
    return new NodeSqliteDriver(db);
  }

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
      const tx = new NodeExecutor(this.db);
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(tx);
        this.db.exec('COMMIT');
        return result;
      } catch (e) {
        this.db.exec('ROLLBACK');
        throw e;
      }
    });
  }

  async close(): Promise<void> {
    this.db.close();
  }
}
