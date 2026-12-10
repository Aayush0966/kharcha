# SMS privacy rules

These rules are part of Kharcha's design, not guidelines. A change that breaks
one is a bug, whatever else it fixes.

## 1. Permissions

- Declared: `READ_SMS` (user-started import of past alerts) and `RECEIVE_SMS`
  (new alerts). Nothing else from the SMS group.
- Blocked in `app.config.ts`: `SEND_SMS`, `WRITE_SMS`, `RECEIVE_MMS`,
  `RECEIVE_WAP_PUSH`, contacts, phone state, phone numbers, call log, and more.
- Kharcha is never the default SMS app and never sends a message.
- The app shows its own disclosure (`src/features/sms/SmsDisclosure.tsx`)
  before Android's prompt. It says plainly that Android's permission covers
  every SMS on the phone.
- Denying the permission is final until the user changes their mind. The app
  does not nag. Manual entry keeps working.

## 2. Raw text

- Raw message text exists only in memory, inside
  `SmsPipeline.process` on the device, for the time it takes to parse one
  message.
- It is never written to disk, a database, a queue, a log, a crash report or
  a preference.
- It is never sent to React Native. The bridge carries only the sanitized
  envelope defined in `src/parser/contract.ts`, and the validator rejects
  unknown keys.
- It is never uploaded. Kharcha has no server and production builds block
  `INTERNET`.
- No external AI or LLM API is called, for parsing or anything else.

## 3. What is discarded before parsing

- Messages from personal numbers (7+ digit senders) are not parsed at all.
- OTPs, PINs, passwords and verification codes: the whole message is dropped.
- Promotions, failed payments and pending payments: dropped.
- Anything the parser cannot read confidently as a financial alert: dropped.

## 4. What is kept from a financial alert

Amount, currency, direction, date, sender ID, the kind of transaction, fee and
balance when present, the **last digits** of the account and of the
reference, an HMAC fingerprint of the reference and of the content (keyed with
a Keystore secret), a counterparty label of at most 60 characters, the rail,
the template id and the parser version. Also the Android subscription id of
the SIM, as a routing hint.

## 5. Background work

- The receiver does not hold raw text in a retry queue. It parses at once and
  queues only the sanitized envelope, encrypted with AES-GCM under an Android
  Keystore key, in `noBackupFilesDir`.
- An unreadable queue file stops draining without deleting the queued data.
- The importer stores only a checkpoint (date and row id), never text.

## 6. Logs

Only exception class names, under the tag `KharchaSms`. No message text, no
sender, no amount, no reference.

## 7. User control

- **Tracking off:** stops ingestion immediately (the receiver component is
  disabled). Nothing already recorded is deleted.
- **Permission revoked** in Android settings: the receiver and importer check
  it on every message. The app switches tracking off on the next foreground
  and says why.
- **Forget a sender:** future messages from it ask again; past records stay.
- **Erase everything:** deletes the database and its key, the native queue,
  the import checkpoint and the tracking switch.

## 8. Fixtures and git

Only synthetic or fully redacted examples go into the repository. Never commit
a real OTP, account number, phone number, name or private financial message.

## 9. Google Play

Google Play treats `READ_SMS` and `RECEIVE_SMS` as restricted permissions.
Its policy lists "SMS-based money management" as a possible exception. That
exception needs the Permissions Declaration Form, the feature as core
functionality, and prominent disclosure and consent. Play review decides.
**Kharcha has not been approved.** Distribution through Play is a separate
decision from this code. Without approval, the Play build must remove these
permissions.
