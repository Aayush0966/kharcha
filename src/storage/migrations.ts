import { BUILTIN_CATEGORIES } from '../domain/categories';
import { ALL_PROFILES } from '../institutions/profiles';
import type { SqlDriver, SqlExecutor } from './driver';

/**
 * Append-only list of schema migrations. Never edit a migration that has
 * shipped; add a new one. Each runs in its own transaction and is recorded in
 * `schema_migrations`.
 *
 * Money columns are INTEGER minor units. Booleans are 0/1. Times are epoch ms.
 * SMS and notification text is never stored here (it stays in the native capture
 * archive). Statement and receipt text the user hands over is.
 */
export interface Migration {
  version: number;
  name: string;
  up(tx: SqlExecutor): Promise<void>;
}

const V1_SCHEMA = `
CREATE TABLE institutions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('bank','wallet','payment_network','cash','other')),
  aliases TEXT NOT NULL DEFAULT '[]',
  is_builtin INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE institution_senders (
  sender TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id),
  confirmed_at INTEGER NOT NULL
);

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  institution_id TEXT REFERENCES institutions(id),
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('bank_account','wallet','card','cash','other')),
  currency TEXT NOT NULL DEFAULT 'NPR',
  number_hint TEXT CHECK (number_hint IS NULL OR (length(number_hint) BETWEEN 2 AND 4)),
  opening_balance_minor INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_accounts_institution ON accounts(institution_id);

CREATE TABLE categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('expense','income','system')),
  is_builtin INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE merchants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  default_category_id TEXT REFERENCES categories(id),
  created_at INTEGER NOT NULL
);

CREATE TABLE merchant_aliases (
  alias TEXT PRIMARY KEY,
  merchant_id TEXT NOT NULL REFERENCES merchants(id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('observed','user'))
);

CREATE TABLE transfers (
  id TEXT PRIMARY KEY,
  from_account_id TEXT NOT NULL REFERENCES accounts(id),
  to_account_id TEXT NOT NULL REFERENCES accounts(id),
  debit_transaction_id TEXT NOT NULL,
  credit_transaction_id TEXT NOT NULL,
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  fee_minor INTEGER NOT NULL DEFAULT 0 CHECK (fee_minor >= 0),
  status TEXT NOT NULL CHECK (status IN ('matched','inferred_counterpart','user_confirmed')),
  created_at INTEGER NOT NULL,
  CHECK (from_account_id <> to_account_id)
);

CREATE TABLE transactions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  direction TEXT NOT NULL CHECK (direction IN ('debit','credit')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'NPR',
  occurred_at INTEGER NOT NULL,
  flow TEXT NOT NULL CHECK (flow IN ('expense','income','internal_transfer','refund','reversal','excluded')),
  kind TEXT NOT NULL,
  category_id TEXT REFERENCES categories(id),
  merchant_id TEXT REFERENCES merchants(id),
  counterparty TEXT CHECK (counterparty IS NULL OR length(counterparty) <= 60),
  note TEXT CHECK (note IS NULL OR length(note) <= 500),
  source TEXT NOT NULL CHECK (source IN ('manual','sms','inferred')),
  confidence TEXT NOT NULL CHECK (confidence IN ('confirmed','probable','needs_review','user_verified')),
  linked_transaction_id TEXT REFERENCES transactions(id),
  transfer_id TEXT REFERENCES transfers(id),
  deleted INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  -- direction and flow must agree
  CHECK (NOT (flow = 'expense' AND direction <> 'debit')),
  CHECK (NOT (flow IN ('income','refund','reversal') AND direction <> 'credit'))
);
CREATE INDEX idx_tx_account_time ON transactions(account_id, occurred_at);
CREATE INDEX idx_tx_time ON transactions(occurred_at);
CREATE INDEX idx_tx_linked ON transactions(linked_transaction_id);

CREATE TABLE sms_observations (
  id TEXT PRIMARY KEY,
  content_fingerprint TEXT NOT NULL,
  sender TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  institution_id TEXT REFERENCES institutions(id),
  account_id TEXT REFERENCES accounts(id),
  kind TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('debit','credit')),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'NPR',
  fee_minor INTEGER,
  balance_minor INTEGER,
  account_hint TEXT CHECK (account_hint IS NULL OR length(account_hint) <= 4),
  reference_fingerprint TEXT,
  reference_tail TEXT CHECK (reference_tail IS NULL OR length(reference_tail) <= 4),
  counterparty TEXT CHECK (counterparty IS NULL OR length(counterparty) <= 40),
  channel TEXT,
  template_id TEXT NOT NULL,
  template_version INTEGER NOT NULL,
  parser_version TEXT NOT NULL,
  parse_confidence INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('linked','duplicate','unresolved_account','ignored')),
  transaction_id TEXT REFERENCES transactions(id),
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_obs_fingerprint ON sms_observations(content_fingerprint);
CREATE INDEX idx_obs_reference ON sms_observations(reference_fingerprint);

CREATE TABLE reconciliation_groups (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('transfer','refund','reversal','duplicate','manual_sms_merge')),
  status TEXT NOT NULL CHECK (status IN ('auto','user_confirmed','user_rejected')),
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE reconciliation_members (
  group_id TEXT NOT NULL REFERENCES reconciliation_groups(id) ON DELETE CASCADE,
  transaction_id TEXT REFERENCES transactions(id),
  observation_id TEXT REFERENCES sms_observations(id),
  role TEXT NOT NULL,
  CHECK (transaction_id IS NOT NULL OR observation_id IS NOT NULL)
);
CREATE INDEX idx_recon_member_tx ON reconciliation_members(transaction_id);

CREATE TABLE user_corrections (
  id TEXT PRIMARY KEY,
  transaction_id TEXT REFERENCES transactions(id),
  field TEXT NOT NULL,
  previous_value TEXT,
  new_value TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE review_items (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('open','resolved','dismissed')),
  transaction_id TEXT REFERENCES transactions(id),
  observation_id TEXT REFERENCES sms_observations(id),
  related_transaction_id TEXT REFERENCES transactions(id),
  message TEXT NOT NULL CHECK (length(message) <= 200),
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
);
CREATE INDEX idx_review_status ON review_items(status);
`;

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'initial_schema',
    async up(tx) {
      await tx.exec(V1_SCHEMA);
    },
  },
  {
    version: 2,
    name: 'seed_builtin_reference_data',
    async up(tx) {
      for (const c of BUILTIN_CATEGORIES) {
        await tx.run('INSERT INTO categories (id, name, kind, is_builtin) VALUES (?, ?, ?, 1)', [
          c.id,
          c.name,
          c.kind,
        ]);
      }
      for (const p of ALL_PROFILES) {
        await tx.run(
          'INSERT INTO institutions (id, name, kind, aliases, is_builtin) VALUES (?, ?, ?, ?, 1)',
          [p.id, p.name, p.kind, JSON.stringify(p.aliases)],
        );
      }
    },
  },
  {
    version: 3,
    name: 'phones_and_settings',
    async up(tx) {
      // Phone numbers / SIMs the user carries. Only the last 2-4 digits are
      // stored. A link between a phone and an account is a hint for the user
      // (and for Phase 3 sender routing); it is NEVER evidence that the user
      // owns an account, and the ingest engine does not read these tables.
      await tx.exec(`
        CREATE TABLE phone_numbers (
          id TEXT PRIMARY KEY,
          label TEXT NOT NULL CHECK (length(label) BETWEEN 1 AND 40),
          carrier TEXT NOT NULL CHECK (carrier IN ('ntc','ncell','other')),
          sim_slot INTEGER CHECK (sim_slot IS NULL OR sim_slot IN (1, 2)),
          number_hint TEXT CHECK (number_hint IS NULL OR length(number_hint) BETWEEN 2 AND 4),
          created_at INTEGER NOT NULL
        );
        CREATE TABLE account_phone_links (
          account_id TEXT NOT NULL REFERENCES accounts(id),
          phone_id TEXT NOT NULL REFERENCES phone_numbers(id) ON DELETE CASCADE,
          relation TEXT NOT NULL CHECK (relation IN ('receives_alerts','wallet_login')),
          created_at INTEGER NOT NULL,
          PRIMARY KEY (account_id, phone_id, relation)
        );
        CREATE TABLE app_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL CHECK (length(value) <= 200),
          updated_at INTEGER NOT NULL
        );
      `);
    },
  },
  {
    version: 4,
    name: 'sms_intake',
    async up(tx) {
      // Phase 3. Android subscription ids are routing hints only: they change
      // when a SIM is swapped and never make an account "owned". Still no
      // column anywhere can hold message text.
      await tx.exec(`
        ALTER TABLE sms_observations ADD COLUMN sim_subscription_id INTEGER;
        ALTER TABLE phone_numbers ADD COLUMN subscription_id INTEGER;
        CREATE INDEX idx_obs_status ON sms_observations(status);
        CREATE INDEX idx_obs_received ON sms_observations(received_at);
      `);
    },
  },
  {
    version: 5,
    name: 'notification_observations',
    async up(tx) {
      // Phase 3.5. App notifications share the observation table with SMS.
      // Only package names, provider ids and keyed fingerprints are added;
      // still no column can hold message or notification text. Existing rows
      // become source 'sms'. `transactions.capture` is derived from linked
      // observations and filled here for existing rows.
      await tx.exec(`
        ALTER TABLE sms_observations ADD COLUMN source_type TEXT NOT NULL DEFAULT 'sms'
          CHECK (source_type IN ('sms','notification'));
        ALTER TABLE sms_observations ADD COLUMN source_package TEXT
          CHECK (source_package IS NULL OR length(source_package) <= 100);
        ALTER TABLE sms_observations ADD COLUMN source_fingerprint TEXT
          CHECK (source_fingerprint IS NULL OR length(source_fingerprint) = 64);
        ALTER TABLE sms_observations ADD COLUMN provider_id TEXT
          CHECK (provider_id IS NULL OR length(provider_id) <= 32);
        ALTER TABLE transactions ADD COLUMN capture TEXT
          CHECK (capture IS NULL OR capture IN ('sms','notification','multiple'));
        CREATE INDEX idx_obs_transaction ON sms_observations(transaction_id);
        CREATE INDEX idx_obs_source_fp ON sms_observations(source_fingerprint);
        UPDATE transactions SET capture = (
          SELECT CASE WHEN COUNT(DISTINCT o.source_type) > 1 THEN 'multiple' ELSE MAX(o.source_type) END
          FROM sms_observations o WHERE o.transaction_id = transactions.id AND o.status IN ('linked','duplicate')
        );
      `);
    },
  },
  {
    version: 6,
    name: 'simplify_expense_categories',
    async up(tx) {
      // Keep historical category labels on previously recorded purchases.
      await tx.exec(`
        INSERT OR IGNORE INTO categories (id, name, kind, is_builtin) VALUES ('emi', 'EMI', 'expense', 1);
        UPDATE transactions SET category_id = 'emi' WHERE category_id IN
          (SELECT id FROM categories WHERE kind = 'expense' AND is_builtin = 0 AND lower(trim(name)) = 'emi');
        UPDATE merchants SET default_category_id = 'emi' WHERE default_category_id IN
          (SELECT id FROM categories WHERE kind = 'expense' AND is_builtin = 0 AND lower(trim(name)) = 'emi');
        DELETE FROM categories WHERE kind = 'expense' AND is_builtin = 0 AND lower(trim(name)) = 'emi';
        UPDATE merchants SET default_category_id = NULL WHERE default_category_id IN
          ('education','health','insurance','fees_charges','transport','taxes_government','utilities','travel');
        DELETE FROM categories WHERE is_builtin = 1
          AND id IN ('education','health','insurance','fees_charges','transport','taxes_government','utilities','travel')
          AND NOT EXISTS (SELECT 1 FROM transactions WHERE category_id = categories.id);
      `);
    },
  },
  {
    version: 7,
    name: 'category_source',
    async up(tx) {
      // Record how each category was chosen so Review can ask about the
      // app's guesses, not only the ones it had no idea about. Backfill is
      // best-effort from what the old rows prove.
      await tx.exec(`
        ALTER TABLE transactions ADD COLUMN category_source TEXT
          CHECK (category_source IS NULL OR category_source IN ('user','merchant','keyword','kind','fallback'));
        UPDATE transactions SET category_source = 'user'
          WHERE confidence = 'user_verified' OR source = 'manual';
        UPDATE transactions SET category_source = 'fallback'
          WHERE category_source IS NULL AND flow = 'expense' AND category_id = 'other_expense';
        UPDATE transactions SET category_source = 'merchant'
          WHERE category_source IS NULL AND merchant_id IS NOT NULL AND category_id IS NOT NULL
            AND category_id = (SELECT default_category_id FROM merchants WHERE merchants.id = transactions.merchant_id);
        UPDATE transactions SET category_source = 'keyword'
          WHERE category_source IS NULL AND flow = 'expense' AND category_id IS NOT NULL;
      `);
    },
  },
  {
    version: 8,
    name: 'wallet_recipient_and_transaction_reference',
    async up(tx) {
      await tx.exec(`
        ALTER TABLE sms_observations ADD COLUMN reference_value TEXT CHECK (length(reference_value) BETWEEN 4 AND 64);
        ALTER TABLE sms_observations ADD COLUMN recipient_phone TEXT CHECK (length(recipient_phone) = 10);
        ALTER TABLE sms_observations ADD COLUMN recipient_fingerprint TEXT CHECK (length(recipient_fingerprint) = 64);
        ALTER TABLE sms_observations ADD COLUMN counterparty_hint TEXT CHECK (length(counterparty_hint) = 4);
        ALTER TABLE phone_numbers ADD COLUMN number_fingerprint TEXT CHECK (length(number_fingerprint) = 64);
        ALTER TABLE transactions ADD COLUMN external_recipient INTEGER NOT NULL DEFAULT 0 CHECK (external_recipient IN (0,1));
      `);
    },
  },
  {
    version: 9,
    name: 'dated_opening_balances',
    async up(tx) {
      await tx.exec('ALTER TABLE accounts ADD COLUMN opening_balance_at INTEGER');
    },
  },
  {
    version: 10,
    name: 'keep_unknown_expenses_uncategorised',
    async up(tx) {
      await tx.exec(`
        UPDATE transactions SET category_id = NULL
        WHERE deleted = 0 AND flow = 'expense' AND category_id = 'other_expense' AND category_source = 'fallback';
      `);
    },
  },
  {
    version: 11,
    name: 'statement_reconciliation',
    async up(tx) {
      await tx.exec('ALTER TABLE transactions ADD COLUMN statement_at INTEGER');
    },
  },
  {
    version: 12,
    name: 'statement_sources',
    async up(tx) {
      await tx.exec(`CREATE TABLE statement_sources (
        id TEXT PRIMARY KEY, account_id TEXT NOT NULL, imported_at INTEGER NOT NULL,
        file_name TEXT NOT NULL, extracted_text TEXT NOT NULL, page_count INTEGER NOT NULL,
        rows_json TEXT NOT NULL
      )`);
    },
  },
  {
    version: 13,
    name: 'shared_receipts',
    async up(tx) {
      // One row per receipt shared into Kharcha, keyed by its reference
      // code: sharing the same receipt twice must not add it twice. Only
      // the code and the transaction it became are kept, never receipt text.
      await tx.exec(`CREATE TABLE shared_receipts (
        reference TEXT PRIMARY KEY,
        provider TEXT,
        transaction_id TEXT NOT NULL REFERENCES transactions(id),
        created_at INTEGER NOT NULL
      )`);
    },
  },
  {
    version: 14,
    name: 'receipt_sources',
    async up(tx) {
      // The text of every shared receipt, what the parser read from it and
      // what it became. Encrypted with the rest of the ledger; leaves the
      // phone only through the user's own raw export.
      await tx.exec(`
        CREATE TABLE receipt_sources (
          id TEXT PRIMARY KEY,
          received_at INTEGER NOT NULL,
          source TEXT NOT NULL CHECK (source IN ('pdf','text')),
          body TEXT NOT NULL UNIQUE CHECK (length(body) <= 20000),
          parsed_json TEXT NOT NULL,
          outcome TEXT NOT NULL CHECK (outcome IN ('review','unreadable','saved','merged','duplicate')),
          transaction_id TEXT REFERENCES transactions(id)
        );
        CREATE INDEX idx_shared_receipts_tx ON shared_receipts(transaction_id);
      `);
    },
  },
  {
    version: 15,
    name: 'receipt_screenshots',
    async up(tx) {
      // SQLite cannot change a CHECK in place.
      await tx.exec(`
        ALTER TABLE receipt_sources RENAME TO receipt_sources_v14;
        CREATE TABLE receipt_sources (
          id TEXT PRIMARY KEY,
          received_at INTEGER NOT NULL,
          source TEXT NOT NULL CHECK (source IN ('pdf','image','text')),
          body TEXT NOT NULL UNIQUE CHECK (length(body) <= 20000),
          parsed_json TEXT NOT NULL,
          outcome TEXT NOT NULL CHECK (outcome IN ('review','unreadable','saved','merged','duplicate')),
          transaction_id TEXT REFERENCES transactions(id)
        );
        INSERT INTO receipt_sources SELECT * FROM receipt_sources_v14;
        DROP TABLE receipt_sources_v14;
      `);
    },
  },
  {
    version: 16,
    name: 'savings_goals',
    async up(tx) {
      // Money put aside stays in the user's accounts: these tables only keep
      // count, and nothing in the ledger or the spending engine reads them.
      await tx.exec(`
        CREATE TABLE goals (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          target_minor INTEGER NOT NULL CHECK (target_minor > 0),
          due_at INTEGER,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE goal_entries (
          id TEXT PRIMARY KEY,
          goal_id TEXT NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
          amount_minor INTEGER NOT NULL CHECK (amount_minor <> 0),
          at INTEGER NOT NULL
        );
        CREATE INDEX idx_goal_entries_goal ON goal_entries(goal_id, at);
      `);
    },
  },
];

export class MigrationError extends Error {
  override name = 'MigrationError';
}

/** Applies pending migrations. Returns the versions applied in this call. */
export async function migrate(
  db: SqlDriver,
  migrations: readonly Migration[] = MIGRATIONS,
  now: () => number = Date.now,
): Promise<number[]> {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) throw new MigrationError(`Migration versions must be contiguous from 1 (at ${m.name})`);
  });

  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at INTEGER NOT NULL
  )`);
  const rows = await db.all<{ version: number }>('SELECT version FROM schema_migrations ORDER BY version');
  const current = rows.length === 0 ? 0 : (rows[rows.length - 1]?.version ?? 0);
  if (current > migrations.length) {
    throw new MigrationError(
      `Database schema v${current} is newer than this app (v${migrations.length}). Refusing to open.`,
    );
  }

  const applied: number[] = [];
  for (const m of migrations.slice(current)) {
    await db.transaction(async (tx) => {
      await m.up(tx);
      await tx.run('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)', [
        m.version,
        m.name,
        now(),
      ]);
    });
    applied.push(m.version);
  }
  if (migrations === MIGRATIONS) await syncInstitutions(db);
  return applied;
}

/**
 * Brings built-in institutions up to date with this build. Migration 2 seeds
 * them only once, so without this a bank added in a later version would never
 * appear on a phone that already has Kharcha.
 */
async function syncInstitutions(db: SqlDriver) {
  await db.transaction(async (tx) => {
    for (const p of ALL_PROFILES) {
      await tx.run(
        `INSERT INTO institutions (id, name, kind, aliases, is_builtin) VALUES (?, ?, ?, ?, 1)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, kind = excluded.kind, aliases = excluded.aliases
         WHERE is_builtin = 1`,
        [p.id, p.name, p.kind, JSON.stringify(p.aliases)],
      );
    }
  });
}
