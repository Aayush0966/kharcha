import type { SqlDriver } from '../storage/driver';

/** Everything the engine needs from the outside world, injectable for tests. */
export interface EngineContext {
  db: SqlDriver;
  newId: () => string;
  now: () => number;
  fingerprintPhone?: (number: string) => Promise<string | null>;
}
