# Provider architecture

How Kharcha turns a bank or wallet SMS into a ledger entry, and where a
contributor plugs in a new bank. The parser runs on Kotlin, on the device.
The financial engine is TypeScript. The two meet only through a strict,
sanitized contract.

> Status (Phase 3): Global IME Bank, eSewa and Khalti are registered as
> **provisional** providers. No message format from any institution has been
> verified with consented real messages yet. See "Verification status" below.

## 1. Pipeline

```
SMS_RECEIVED broadcast          Inbox import (user-started)
  SmsReceiver (goAsync)           InboxImporter (own thread, batched, checkpointed)
        │                                │
        └──────────────┬─────────────────┘
                       ▼
              SmsPipeline.process            ← raw text exists only here, in memory
                SmsIntake → SmsParser
                  TextNormalizer
                  Gates: personal sender, OTP/PIN, failed, pending, promo
                  AmountExtractor
                  TemplateRegistry  (generic templates + VERIFIED provider templates)
                  Extractors (direction, reference, account hint, counterparty, channel)
                  SanitizedEvent  → BridgeMapper
                       │  envelope {source, subscriptionId, providerId, event}
                       ▼
              PendingEventQueue  (AES-GCM files, noBackupFilesDir, Keystore key)
                       │  "onPendingSmsEvents" (no payload)
                       ▼
JS: src/sms/drain.ts → parseQueuedEnvelope (strict) → engine/ingest.ts
      replay check → dedup → account → merge → classify → transfers/refunds
                       ▼
              SQLCipher ledger
```

- Raw text never leaves `SmsPipeline.process`. The queue holds sanitized
  envelopes only, so a crash or a closed app loses nothing and retains no raw
  text. See [SMS_PRIVACY_RULES.md](SMS_PRIVACY_RULES.md).
- One path serves live alerts and imports. Order is the queue order (oldest
  first). Idempotency comes from the keyed content fingerprint plus the sender
  timestamp: the engine returns `replay` for an exact repeat and writes
  nothing.

## 2. Provider contract (Kotlin)

`parser-core/src/main/kotlin/np/kharcha/smsparser/providers/ProviderContract.kt`

| Field | Meaning |
| --- | --- |
| `id` | Stable slug, `^[a-z0-9][a-z0-9-]{1,31}$`. Equals the institution id in `src/institutions/profiles.ts`. |
| `displayName` | Human name. |
| `type` | `BANK` or `WALLET`. |
| `parserVersion` | Integer ≥ 1. Bump it when this provider's templates change. |
| `verification` | `VERIFIED`, `PROVISIONAL` or `UNSUPPORTED`. |
| `senderAliases` | Sender IDs, **only** from verified evidence. Empty unless `VERIFIED`. |
| `templates` | `ProviderTemplate(template, evidence)`. Empty unless `VERIFIED`. |
| `accountIdentifier` | `ACCOUNT_NUMBER`, `WALLET_ID` or `CARD_NUMBER`: what the account hint means. |
| `rails` | Payment rails this provider uses: `FONEPAY`, `CONNECT_IPS`, `NCHL_IPS`, `WALLET`. |
| `supportNote` | One sentence for the Sources screen. |

Each `SmsTemplate` already declares direction and status (`kind`, `direction`),
amount, reference, account-hint and counterparty patterns, the channel, and
`institutionId`.

`ProviderRegistry` validates every provider when it is built and refuses to
start on any violation:

- ids unique and well-formed; `parserVersion ≥ 1`;
- a non-`VERIFIED` provider lists no senders and no templates;
- a `VERIFIED` provider lists at least one sender and one template;
- a sender belongs to one provider only;
- every template has `institutionId == id`, `verified = true`, senders that
  are a subset of the provider's aliases, and evidence with fixture ids and a
  reviewer.

`Providers.ALL` is the single list of registered providers.
`Providers.REGISTRY.templateRegistry` is the only `TemplateRegistry` used on
the device. There is no second parser implementation.

## 3. Verification status

| Status | Sender matching | Templates | What the user sees |
| --- | --- | --- | --- |
| `VERIFIED` | Automatic, by verified alias. | Provider-specific, from consented, sanitized examples. | Messages land on the account directly, when it is unambiguous. |
| `PROVISIONAL` | None. The user confirms the sender once in Review. | Generic only. | "Provisional" on the Sources screen; first messages wait in Review. |
| `UNSUPPORTED` | None. | Generic only. | Same as provisional, but not listed as supported. |

A provider moves to `VERIFIED` only through the process in
[ADDING_A_BANK.md](ADDING_A_BANK.md). Sender IDs, templates, reference formats
and institution behaviour are never guessed.

## 4. Matching is separate from the engine

The Kotlin side decides only *what a message says*. The TypeScript engine
decides *what it means for the user's money*:

1. **Institution:** a sender the user confirmed (`institution_senders`) wins.
   Otherwise the provider whose **verified** alias sent the message
   (`envelope.providerId`).
2. **Account:** the only account at that institution, or the one whose last
   digits match the account hint. If the user owns several, the SIM the
   message arrived on can break the tie (section 5). Otherwise Review asks.
3. **Relationships:** refunds/reversals, then transfer matching, then the
   owned-transfer rule, then ATM/cash, then unmatched transfers.

Adding a provider never touches `src/engine/`.

## 5. Multiple SIMs and accounts

- Android's subscription id travels with each envelope as a **routing hint**.
  It is not identity: it changes when a SIM is swapped, it may be missing, and
  it never proves ownership.
- When the user assigns a message to an account that is linked to exactly one
  phone, Kharcha remembers that phone's subscription id
  (`phone_numbers.subscription_id`).
- The engine uses it only to pick among **several of the user's own accounts
  at the same institution**. It never picks an account at a different
  institution and never makes an account owned.
- Kharcha requests no phone-state or phone-number permission. Phone numbers
  are labels the user types (last 2–4 digits only).
- Messages are read on this phone only. Nothing is synced across devices.

## 6. Rails versus wallets

Fonepay, connectIPS and NCHL IPS are **payment networks**
(`InstitutionKind 'payment_network'`), not places money is kept.

- "Paid Rs 800 to a shop via Fonepay" stays a merchant payment.
- Naming eSewa or Khalti does **not** make a debit an internal transfer.
  People pay other people's wallets. The engine infers the other leg only when
  the message itself is a wallet load (`kind = wallet_load`) and the user owns
  exactly one account at the named wallet.
- Any other mention of an owned institution keeps the transaction as spending
  or income, marks it `needs_review` (out of confirmed spending), and opens
  `possible_wallet_topup` or `unmatched_transfer`. A later counterpart message
  links both legs and closes the question automatically.

## 7. Reconciliation scenarios

| Scenario | Result |
| --- | --- |
| Global IME −5,000 (wallet load), owned eSewa +5,000 | One internal transfer; neither leg is spending. |
| eSewa −800 to a merchant | Confirmed spending 800. |
| Bank → owned Khalti, bank side only | Inferred Khalti credit (`probable`), Review asks to confirm. |
| Wallet side only, bank side never arrives | Transfer-in held for review (`unmatched_transfer`), not income. |
| Bank → merchant via Fonepay | Merchant payment; Fonepay is ignored as a destination. |
| Bank → another person's wallet or bank | Spending, unconfirmed, Review asks "someone else or yours?". |
| Same amount several times | Each distinct message is a distinct transaction; transfer pairing picks the closest leg in time. |
| Duplicate notification, re-import | Exact replay skipped; near duplicates flagged `possible_duplicate`. |
| Late counterpart message | Merges with the inferred leg (3 h) or links as a transfer and closes open questions. |
| Refund / reversal | Linked as an offset to the original when one matches. |
| Separate bank fee | Fee message becomes its own `fee` transaction. |

Money is integer paisa end to end (`Minor`). The engine is unchanged except
for the rules in this section.

## 8. Remote rules

None. Providers are compiled into the app. Kharcha never downloads, evaluates
or executes parser rules, patterns or code at run time.

## 9. Where the code lives

| Path | What |
| --- | --- |
| `modules/kharcha-sms-parser/parser-core/` | Pure Kotlin parser and provider registry (JVM-testable). |
| `modules/kharcha-sms-parser/android/` | Receiver, importer, queue, settings store, Expo module. |
| `modules/kharcha-sms-parser/src/` | TS types for the native module. |
| `src/parser/contract.ts` | Strict validators: `parseSanitizedEvent`, `parseQueuedEnvelope`. |
| `src/sms/drain.ts` | Queue → engine, one event per DB transaction, ack after store. |
| `src/state/SmsProvider.tsx` | Permission, tracking, import state; triggers drains. |
| `src/institutions/smsProviders.ts` | JS fallback list of supported providers (display only). |
| `src/engine/ingest.ts`, `links.ts` | Engine integration. |
