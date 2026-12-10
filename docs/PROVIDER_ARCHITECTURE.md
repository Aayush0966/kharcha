# Provider architecture

How Kharcha turns a bank or wallet SMS into a ledger entry, and where a
contributor plugs in a new bank. The parser runs on Kotlin, on the device.
The financial engine is TypeScript. The two meet only through a strict,
sanitized contract.

> Status (Phase 3): Global IME Bank, eSewa and Khalti are registered as
> **provisional** providers. No message format from any institution has been
> verified with consented real messages yet. See "Verification status" below.
>
> Phase 3.5 adds app notifications as a second source for the same three
> providers (section 10). Their package names are `store_listed`: taken from
> public Play Store listings via store trackers, with no signing certificate
> pinned in source. No notification format is verified.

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
| `senderAliases` | SMS sender IDs the provider is known to use, from real messages only. Required when `VERIFIED`; a `PROVISIONAL` bank may list them too. Always empty for a `WALLET`. Read only while the user has an account with this provider. |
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
- a non-`VERIFIED` provider lists no templates (a `PROVISIONAL` bank may list
  sender aliases; they are read by the generic templates only);
- a `WALLET` lists no sender aliases (wallets are notification-only);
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
| `PROVISIONAL` | By listed alias, if any, or a sender the user mapped. | Generic only. | "Provisional" on the Sources screen. |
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
| `android/.../KharchaNotificationListener.kt` | `NotificationListenerService`; package check before any field is read. |
| `android/.../NotificationPipeline.kt` | Copies supported text fields, parses off the main thread, queues. |
| `android/.../NotificationSettingsStore.kt`, `ProviderApps.kt` | Switch, apps derived from the user's accounts, signer pins, repeat set, counters; package identity. |
| `parser-core/.../core/NotificationIntake.kt` | Platform-free notification intake (JVM-testable). |
| `src/state/NotificationProvider.tsx`, `src/features/notifications/` | Status, switches and the Notification tracking panel. |

## 10. App notifications (Phase 3.5)

SMS and app notifications are two sources of evidence about the same money.
Both feed the same parser, the same encrypted queue, the same contract and
the same engine. There is no second ledger.

```
NotificationListenerService.onNotificationPosted (main thread)
  KharchaNotificationListener
    1. tracking on?  package allowlisted AND selected?  own user profile?
       no → return. Nothing else about the notification is read.
    2. ongoing / foreground service / group summary / MessagingStyle → return
    3. copy title, text, big text, inbox lines, sub text (strings only)
        │  single background thread ("kharcha-notification")
        ▼
  NotificationPipeline.process
    approvedProviderFor(package): installed + signer matches the pin
    NotificationIntake → the same SmsParser (gates, templates, extractors)
        sender = "APP.<PROVIDER>"   (reserved; SMS senders may not use it)
        receivedAt = Notification.when if plausible, else post time
        sourceFingerprint = HMAC(package, key, when, normalized text)
    seen within 3 days? → drop (repeat delivery, rebind, identical update)
        │  envelope {source:"notification", providerId, packageName, sourceFingerprint, event}
        ▼
  PendingEventQueue (shared with SMS) → drain.ts → ingest.ts
```

### How SMS and notification profiles differ

| | SMS | App notification |
| --- | --- | --- |
| Identity of the source | Sender ID: a provider alias or a user-confirmed mapping | Android package + signing certificate |
| Provider field | `senderAliases` | `notificationApps` |
| Templates | `templates`, keyed by sender IDs | `notificationTemplates`, keyed only by `APP.<PROVIDER>` |
| Unknown source | Dropped before parsing | Never read |
| Allowed when | The user has an account with the provider (or mapped the sender to one of their banks) | The user has an account with the app's provider |
| Account resolution | Institution from sender, then last digits / SIM | Institution from the app's provider, then last digits |
| Generic parse result | `confirmed` at ≥80% parse confidence | At most `probable` until another source or the user confirms |

### Package identity is not format verification

Recognising `com.f1soft.esewa` proves, at best, that the notification came
from eSewa's app. It says nothing about whether Kharcha understands what the
notification says. The two are tracked separately:

- `NotificationApp.identity`: `SIGNATURE_PINNED` (package and certificate
  published in source; another signer is rejected) or `STORE_LISTED`
  (package name only; Kharcha pins the signer it sees when the user selects
  the app and ignores the app if that signer later changes).
- `notificationTemplates`: empty for every provider today, so the generic
  keyword templates read notifications and results stay provisional.

### Source deduplication vs. financial reconciliation

- **Source deduplication** (same posting seen twice): native repeat set of
  keyed source fingerprints, then `isSourceReplay` in the engine as the
  durable backstop. Notification ids are reused by apps and updates can
  change the text, so the fingerprint covers package, notification key, the
  app's event time and the normalized text. Identical text from a different
  posting is not a repeat; it goes through the ordinary 15-minute fingerprint
  rule, which counts it once and asks in Review.
- **Financial reconciliation** (two channels, one payment):
  `matchAcrossSources` in `engine/ingest.ts`, run once the owned account is
  known. It attaches the new observation to an existing transaction (status
  `duplicate`, reconciliation group `duplicate`/`cross_source:*`) when all of
  these hold:
  - same owned account, direction and amount;
  - the transaction has no observation from the new one's channel yet (a
    channel is `sms`, or `notification` + package), so two real payments of
    the same amount each keep their own transaction;
  - no conflicting reference, account digits, balance or refund/reversal
    status; the user has not split this pairing before;
  - within 30 minutes, or 7 days when both carry the same reference.
  An equal reference or balance makes the match strong. A match with neither
  is still merged (money is counted once) but goes to Review as
  `possible_duplicate` when it is not unique, is more than 10 minutes apart,
  or the same channel reported that amount more than once in the window.
  "Two payments" in Review splits it (`separateDuplicate`). A confident match
  confirms a `probable` transaction and fills a missing payee; it never
  changes amounts, accounts, flows, transfers or anything the user set.

### Worked examples

| Evidence | Result |
| --- | --- |
| GIBL SMS 800 debit + GIBL app "Payment of NPR 800 successful" | One expense, two observations (`capture = multiple`). |
| GIBL SMS 5,000 "eSewa load" + eSewa app "NPR 5,000 received" | Transfer GIBL → eSewa, spending 0 (inferred leg merged, or transfer matcher links them if the notification came first). |
| eSewa app "NPR 800 paid to <restaurant>" | Expense 800, category from the merchant if known; `probable` (format not verified). |
| Load 5,000 then pay 800 from eSewa | Spending 800. |
| eSewa app "Your payment was successful" (no amount) | Nothing recorded (no currency amount). |
| Two 800 payments a minute apart, each with SMS + notification | Two expenses; each channel attaches once per transaction; Review asks because the amount repeated. |

