# Provider architecture

How Kharcha turns a bank or wallet SMS into a ledger entry, and where a
contributor plugs in a new bank. The parser runs on Kotlin, on the device.
The financial engine is TypeScript. The two meet only through a strict,
sanitized contract.

To add a bank, read [ADDING_A_BANK.md](ADDING_A_BANK.md) instead. This page
explains what happens behind it.

## 1. Pipeline

```
SMS_RECEIVED broadcast          Inbox import / recovery
  SmsReceiver (goAsync)           InboxImporter (own thread, batched, checkpointed)
        │                                │
        └──────────────┬─────────────────┘
                       ▼
              SmsPipeline.process            ← approved senders only
                SmsIntake → SmsParser
                  TextNormalizer
                  Gates: personal sender, OTP/PIN, failed, pending, promo
                  AmountExtractor
                  Layouts from banks/*.json, then the generic templates
                  Extractors (direction, reference, account hint, counterparty, channel)
                  SanitizedEvent  → BridgeMapper
                       │  envelope {source, subscriptionId, providerId, event}
                       ▼
              CaptureArchive  (AES-GCM payloads, noBackupFilesDir, Keystore key)
                       │  "onPendingSmsEvents" (no payload)
                       ▼
JS: src/sms/drain.ts → parseQueuedEnvelope (strict) → engine/ingest.ts
      replay check → dedup → account → merge → classify → transfers/refunds
                       ▼
              SQLCipher ledger
```

- Eligible payment text is encrypted in the archive. Only sanitized events
  enter the ledger. See [SMS_PRIVACY_RULES.md](SMS_PRIVACY_RULES.md).
- One path serves live alerts and imports. Order is the queue order (oldest
  first). Idempotency comes from the keyed content fingerprint plus the sender
  timestamp: the engine returns `replay` for an exact repeat and writes
  nothing.

## 2. Where a bank is defined

`banks/<id>.json` is the only source. `scripts/banks.mjs` (`npm run banks`)
checks it and generates:

| File | Used by |
| --- | --- |
| `parser-core/.../providers/GeneratedProviders.kt` | The parser: senders, apps and compiled layouts. |
| `src/institutions/supported.generated.ts` | The engine and the account picker: name, aliases, senders. |
| `<queries>` in the module's `AndroidManifest.xml` | Android, to let Kharcha see whether the bank's app is installed. |

CI fails if a generated file does not match (`npm run banks:check`).

`ProviderRegistry` repeats the rules that protect the user when the app
starts: a sender or app belongs to one provider, a wallet claims no SMS
sender, and no SMS sender can use the reserved `APP.` prefix.

## 3. Layouts first, then general rules

After the privacy gates, `SmsParser` tries the sender's own layouts
(`MessageFormat`) in order. A match reads only the parts the layout names. If
none matches, the generic keyword templates (`GenericTemplates`) read the
message.

| Read by | `templateId` | From an SMS | From an app notification |
| --- | --- | --- | --- |
| A bank's layout | `laxmi-sunrise.qr-payment` | `confirmed` | `confirmed` |
| General rules | `generic.payment` | `confirmed` at 80% parse confidence or more | At most `probable` until another source or the user confirms |

`BankSamplesTest` runs every sample in `banks/` through the same parser the
app uses.

## 4. Matching is separate from the engine

The Kotlin side decides only *what a message says*. The TypeScript engine
decides *what it means for the user's money*:

1. **Institution:** a sender the user confirmed (`institution_senders`) wins.
   Otherwise the provider whose `smsSenders` lists the sender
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
- Money that reaches a wallet **from the bank itself** ("received Rs 1,000 from
  GLOBAL IME BANK LTD.") is a wallet load too: a person's transfer carries
  their name. If the user has exactly one account there, the bank's side is
  inferred (`probable`) and Review asks to confirm. If that bank already
  reported the same amount going elsewhere, Kharcha asks instead.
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
| Wallet side only, sender is the bank itself | Inferred bank debit (`probable`), Review asks to confirm. Its own message completes it later, with a small fee if there was one. |
| Wallet side only, sender merely mentions the bank | Held for review (`unmatched_transfer`). |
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
| Bank file setting | `smsSenders` | `apps` |
| Layouts | Same `formats` for both | Same `formats` for both |
| Unknown source | Dropped before parsing | Never read |
| Allowed when | The user has an account with the provider (or mapped the sender to one of their banks) | The user has an account with the app's provider |
| Account resolution | Institution from sender, then last digits / SIM | Institution from the app's provider, then last digits |
| Generic parse result | `confirmed` at ≥80% parse confidence | At most `probable` until another source or the user confirms |

### Package identity is not format verification

Recognising `com.f1soft.esewa` proves, at best, that the notification came
from eSewa's app. It says nothing about whether Kharcha understands what the
notification says. The two are tracked separately:

- **The app:** `apps[].certificates` lists the signing certificates to accept.
  If it is empty, Kharcha remembers the signer it sees when the app is first
  linked, and ignores the app if that signer later changes.
- **The wording:** a layout in `formats`, tested by a sample with
  `"via": "app"`. No bank has one yet, so the general rules read all
  notifications.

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
| eSewa app "NPR 800 paid to <restaurant>" | Expense 800, category from the merchant if known; `probable` (read by general rules). |
| Load 5,000 then pay 800 from eSewa | Spending 800. |
| eSewa app "Your payment was successful" (no amount) | Nothing recorded (no currency amount). |
| Two 800 payments a minute apart, each with SMS + notification | Two expenses; each channel attaches once per transaction; Review asks because the amount repeated. |

