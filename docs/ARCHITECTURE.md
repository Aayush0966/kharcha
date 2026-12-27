# Architecture (Phases 1–3.5)

Kharcha is an offline-only Android expense tracker. Phase 1 delivers the
financial engine, encrypted storage, manual entry, and a tested SMS parser.
Phase 3 wires on-device SMS intake: see
[PROVIDER_ARCHITECTURE.md](PROVIDER_ARCHITECTURE.md) for the pipeline,
provider registry, multi-SIM and reconciliation rules. Phase 3.5 adds app
notifications as a second source into the same queue and engine
(PROVIDER_ARCHITECTURE.md, section 10).

```
┌──────────────────────── Android (Kotlin) ────────────────────────┐
│ modules/kharcha-sms-parser                                       │
│  parser-core/  pure Kotlin, no Android imports, JVM-tested       │
│    TextNormalizer → Gates → bank layouts (banks/*.json), then    │
│    generic templates → SanitizedEvent → BridgeMapper             │
│    SmsIntake: the only raw→sanitized path                        │
│  android/  receiver, importer, encrypted queue, Expo module      │
└───────────────────────────────┬──────────────────────────────────┘
          sanitized envelopes only (queue drain, src/sms/drain.ts)
┌───────────────────────────────▼──────────────── TypeScript ──────┐
│ src/parser/contract.ts   strict validator (unknown keys rejected)│
│ src/engine/ingest.ts     dedup → account → merge → classify      │
│ src/engine/links.ts      transfers, inferred legs, refunds       │
│ src/engine/spending.ts   pure integer spending calculation       │
│ src/services/ledger.ts   manual entry, corrections, accounts     │
│ src/storage/             driver, migrations, repositories        │
│ src/services/manage.ts   accounts, phones, corrections, settings │
│ src/features/loaders.ts  read-only view data (no money arithmetic)│
│ src/app/                 Expo Router screens                     │
└───────────────────────────────┬──────────────────────────────────┘
                     SQLCipher database (key in Android Keystore)
```

## Layers

| Path | Responsibility |
| --- | --- |
| `src/domain/` | Types, categories, integer money (`Minor`), Nepal-time periods. No I/O. |
| `src/institutions/profiles.ts` | Every bank, wallet and network the user can pick. Supported ones come from `banks/*.json`. |
| `src/storage/driver.ts` | `SqlDriver` interface plus a FIFO mutex that serializes all statements. |
| `src/storage/expoDriver.ts` | expo-sqlite with SQLCipher. Fails closed if SQLCipher is missing or the key is wrong. |
| `src/storage/keyStore.ts` | 256-bit DB key from `expo-crypto`, stored with `expo-secure-store` (Android Keystore-wrapped). |
| `src/storage/migrations.ts` | Append-only, versioned migrations recorded in `schema_migrations`. Refuses a DB newer than the app. |
| `src/storage/repositories.ts` | Repositories bound to an executor, so they work inside or outside a transaction. |
| `src/engine/` | Transaction intelligence. Every ingest runs in one DB transaction. |
| `src/services/ledger.ts` | Manual expense/income/transfer entry, accounts, user corrections, review actions. |
| `src/permissions/smsAccess.ts` | SMS access state (disclosure, permission, partial grant) and the runtime request. |
| `plugins/withSmsIntake.js` | Declares `READ_SMS` and `RECEIVE_SMS`. Enabled in Phase 3. |
| `src/sms/drain.ts`, `src/state/SmsProvider.tsx` | Native queue → engine; permission, tracking and import state. |
| `src/engine/certainty.ts` | Splits a period's spending into confirmed and unconfirmed parts, using `spendingForPeriod`. |
| `src/services/manage.ts` | Phase 2: account editing and archiving, phones/SIMs and links, amount correction (both transfer legs), merchant category, refund linking, duplicate separation, confirming a transaction, settings. |
| `src/features/loaders.ts` | Screen data. Every total comes from the engine; the UI only formats. |
| `src/theme/` | Tokens (Editorial Ivory / Graphite Night), type scale, fonts with Devanagari fallback, motion presets tied to reduced motion. |
| `src/ui/` | Components: text, buttons, fields, chips, rules, transaction row, pickers, states, snackbar, icons, tab bar. |
| `src/state/` | Ledger provider (injectable backend), app settings (including the app-wide hide-amounts choice, `amountVisibility.tsx`), onboarding gate, query hooks, launch hand-off (`launch.tsx`). |
| `src/engine/cashflow.ts` | Activity's per-day money in and out: refunds count as in, transfer fees as out, transfers between own accounts and excluded rows never. |
| `src/services/goals.ts` | Savings goals. A count of money put aside; the ledger, balances and spending never read it. |
| `src/services/widgets.ts`, `src/state/WidgetSync.tsx` | Works out what the home screen widgets say for each of the next 35 days, and hands it over after every change. |
| `modules/kharcha-widgets` | Draws the widgets. `WidgetArt.kt` has no Android types; `AndroidPen.kt` puts it on a bitmap. It never opens the ledger: it shows today's ready-made words, and asks the user to open the app when they run out. |
| `modules/kharcha-appearance` | Stores the app's own night mode (Android 12+) so the system launch screen matches the theme chosen in Kharcha. |

### Migration 3 (`phones_and_settings`)

- `phone_numbers` stores a label, carrier, SIM slot and the **last 2–4 digits**
  only.
- `account_phone_links` records which phone receives an account's alerts. It
  is informational only: the ingest engine never reads it, and a link never
  makes an account "owned".
- `app_settings` holds onboarding state, appearance, the SMS choice and
  whether amounts are hidden.

### Migration 4 (`sms_intake`)

- `sms_observations.sim_subscription_id` and `phone_numbers.subscription_id`:
  Android subscription ids, used only as a tie-break between the user's own
  accounts at one institution. Since Phase 3 the engine reads phone links for
  this tie-break; a link still never makes an account owned.
- Indexes on observation status and received time.

### Migration 5 (`notification_observations`)

`sms_observations` now holds both sources: `source_type` (`sms` |
`notification`, existing rows `sms`), `source_package`, `source_fingerprint`
(keyed, 64 hex) and `provider_id`. `transactions.capture` (`sms` |
`notification` | `multiple`) is derived by the repository from the
observations behind a transaction and is filled for existing rows. Indexes on
`transaction_id` and `source_fingerprint`. Still no text column.
`transactions.source = 'sms'` keeps meaning "created from an automatic
observation"; `capture` says which kind.

### Migrations 13 and 14 (`shared_receipts`, `receipt_sources`)

`shared_receipts` maps each code on a receipt to its payment, so a receipt is
saved once. `receipt_sources` keeps the receipt's text, what was parsed from it
and the outcome.

### Shared receipts (`import/receipt.ts`, `services/receipts.ts`)

1. Labelled fields are read into payer, payee, amount, charge, date and codes.
2. Direction comes from the user's saved number matching one side. A merchant
   scan is money out. Anything else asks.
3. A known code is a duplicate. A captured alert for the same account, amount
   and direction within 10 minutes is completed, not counted again. A less
   certain match (30 minutes, or typed by hand that day) asks.
4. A clear receipt saves without a tap and returns to the app it came from.

### Navigation

- `src/app/_layout.tsx` loads fonts, sets up the theme and gesture root, and
  runs the single launch: the native launch screen (light or dark) gives way to
  an identical overlay that moves the mark into Home's header logo.
- `src/state/AppShell.tsx` uses `Stack.Protected` to route between
  `onboarding/*` and the app.
- The app has five tabs in `(tabs)`: Overview, Activity, Accounts, Review and
  Settings.
- Pushed routes: `add`, `transaction/[id]`, `account/[id]`,
  `account/new`, `merchant/[id]`, `phones` and `privacy`.

## Data model

All money columns are `INTEGER` minor units (paisa). Times are epoch ms.

- **institutions**, **institution_senders** (user-confirmed sender → institution)
- **accounts**: only accounts the user owns; counterparty accounts are never stored.
  `number_hint` holds at most 4 digits.
- **sms_observations**: sanitized parse results. No column can hold message text.
- **transactions**: `direction` + `flow` + `kind`, `source` (`manual` | `sms` | `inferred`),
  `confidence` (`confirmed` | `probable` | `needs_review` | `user_verified`).
  CHECK constraints keep `flow` and `direction` consistent.
- **transfers**: debit leg, credit leg, amount, inline fee, status
  (`matched` | `inferred_counterpart` | `user_confirmed`).
- **reconciliation_groups / members**: why records were linked (transfer, refund,
  reversal, duplicate, manual/SMS merge).
- **merchants**, **merchant_aliases**: normalized aliases; user corrections teach a default category.
- **user_corrections**: audit log of every user change.
- **review_items**: things the user should look at; messages never contain SMS text.

## Ingest pipeline (`engine/ingest.ts`)

1. **Validate** the payload against the contract. Unknown keys reject the event.
2. **De-duplicate**: same keyed content fingerprint within 15 min, or same
   reference fingerprint + sender + amount + direction within 7 days. Identical
   messages without a balance or reference are deduplicated but flagged for review.
   Notifications are also checked by keyed source fingerprint first.
3. **Resolve the owned account**: notification → the approved app's provider;
   SMS → sender → institution (user-confirmed only) →
   account by last digits, or the only account at that institution. Otherwise
   store as `unresolved_account` and open a review item.
3b. **Match across sources**: the same payment already recorded from another
   channel (SMS vs. app notification) on the same account is attached as
   evidence, not counted again (`matchAcrossSources`; rules in
   PROVIDER_ARCHITECTURE.md §10).
4. **Merge with an inferred leg** created earlier (same account, direction,
   amount, within 3 h): the transfer becomes `matched`/`confirmed`.
5. **Merge with a manual entry** (same account, direction, amount, within 36 h,
   no SMS attached yet) so a hand-entered expense is not counted twice.
6. **Create the transaction**; resolve merchant and category for expenses.
7. **Relationships**: refunds/reversals link to the expense they offset;
   otherwise try to match the other leg of a transfer; otherwise, if the message
   is a wallet load from or to an institution where the user owns exactly one
   account, infer the other leg, or ask when it only mentions one; ATM withdrawals move to the Cash account if one exists.

### Transfer matching (`engine/transferMatcher.ts`)

Amount and timing alone never link two legs. A match also needs transfer
evidence: one leg names the other account's institution, or both legs are
transfer-type messages. Window: 2 h when a wallet is involved, 24 h between
banks. An inline fee up to Rs 100 (and ≤ 2%) is allowed. Ties within 5 points
open a review item instead of guessing.

## Spending rules (`engine/spending.ts`)

- Only `flow = 'expense'` counts. `internal_transfer`, `income`, `excluded` never do.
- A linked refund/reversal reduces its expense (never below zero) in the expense's period.
- An unlinked refund reduces its category in its own period, floored at zero.
- Fees charged inside a transfer between owned accounts count, under Fees & charges.
- Integer arithmetic only; every sum is checked with `Number.isSafeInteger`.

**Required example:** Bank → eSewa NPR 5,000 then eSewa → merchant NPR 800.
The bank debit names eSewa and the user owns one eSewa wallet, so it becomes an
`internal_transfer` with an inferred eSewa credit leg; the NPR 800 payment is an
`expense`. Spending = NPR 800. If the eSewa "loaded" message also arrives, it
merges into the inferred leg instead of creating a second credit.

## Corrections

Every correction writes `user_corrections` and sets `confidence = 'user_verified'`.
The engine never changes a `user_verified` transaction afterwards. Correcting a
merchant's category teaches the merchant a default for future payments.

## Commands

```
npm run typecheck     # strict TypeScript
npm run lint
npm run test:kotlin   # parser-core JVM tests (24 tests)
npm run golden:update # regenerate fixtures/sms/synthetic-v1.golden.json
npm run prebuild      # generate android/ (CNG; do not edit android/ by hand)
npm run android       # development build on a device/emulator
```
