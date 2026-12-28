# SMS privacy rules

These rules are part of Kharcha's design, not guidelines. A change that breaks
one is a bug, whatever else it fixes.

## 1. Permissions

- Declared: `READ_SMS` (manual imports and background recovery) and `RECEIVE_SMS`
  (new alerts). Nothing else from the SMS group.
- Blocked in `app.config.ts`: `SEND_SMS`, `WRITE_SMS`, `RECEIVE_MMS`,
  `RECEIVE_WAP_PUSH`, contacts, call log, and more.
- Optional SIM detection requests phone state and phone number access. Only
  the last digits and a Keystore-keyed fingerprint of the SIM are saved.
- Kharcha is never the default SMS app and never sends a message.
- The app shows its own disclosure (`src/features/sms/SmsDisclosure.tsx`)
  before Android's prompt. It says plainly that Android's permission covers
  every SMS on the phone.
- Denying the permission is final until the user changes their mind. The app
  does not nag. Manual entry keeps working.

## 2. Raw text

- Eligible payment SMS and notification text are encrypted with AES-GCM
  using an Android Keystore key in no-backup storage. Never log source text.
- The ledger receives sanitized envelopes. Only the explicit Review action
  retrieves one unmatched alert for local display.
- It is never uploaded. Kharcha has no server and production builds block
  `INTERNET`.
- No external AI or LLM API is called, for parsing or anything else.

## 3. What is discarded before parsing

- Messages from senders that do not belong to one of the user's accounts are
  not parsed at all. A sender belongs to an account when it is a sender ID of
  that account's bank in the provider registry, or the user explicitly mapped
  it to that bank ("Remember <sender>"). Mappings are never learned
  automatically. Wallets have no SMS senders: they are read from app
  notifications only. Archiving an account stops its senders.
- Messages from personal numbers (7+ digit senders) are not parsed at all.
- OTPs, PINs, passwords and verification codes: the whole message is dropped.
- Promotions, failed payments and pending payments: dropped.
- Unmatched financial candidates go to Review without changing balances.
  After an app update they are read once more on the phone, because the new
  version may know their wording.

- **Samples.** "Save alerts from every bank and app" (Automatic tracking) is
  off by default. While it is on, payment messages from any other sender or
  app, and failed or pending payments, are kept encrypted in the archive as
  samples for improving the parser. They never reach the ledger or Review.
  Messages from people, one-time codes and advertisements are still dropped.
  At most 5,000 samples are kept.

## 4. What is kept from a financial alert

Amount, currency, direction, date, sender ID, the kind of transaction, fee and
balance when present, the **last digits** of the account, the transaction reference (up to
64 validated characters), an explicitly addressed recipient wallet number
(or its visible ending if masked), an HMAC fingerprint of the reference and of the content (keyed with
a Keystore secret), a counterparty label of at most 60 characters, the rail,
the template id and the parser version. Also the Android subscription id of
the SIM, as a routing hint.

## 5. Background work

- The source and any pending envelope are sealed together before delivery.
  Acknowledgement updates delivery state and keeps the source. A rejected
  envelope goes to Review. The legacy queue remains readable during upgrades.
- Enabled sources are checked on foreground and by a persisted periodic job
  requested every 15 minutes. Android may defer it. SMS checks overlap by
  30 minutes, extend to at least 24 hours daily and on first setup, and
  preserve longer gaps. Explicit history import has its own cursor.
- Only currently active notifications can be recovered on reconnect.

## 6. Logs

Only exception class names, under the tag `KharchaSms`. No message text, no
sender, no amount, no reference.

## 7. User control

- **Tracking off:** stops ingestion immediately (the receiver component is
  disabled). Nothing already recorded is deleted.
- **Permission revoked** in Android settings: the receiver and importer check
  it on every message. The app switches tracking off on the next foreground
  and says why.
- **Forget a sender:** future messages from it are ignored unless it is a sender ID of one of your banks; past records stay.
- **Erase everything:** deletes the database and its key, the native archive and its key, the legacy queue,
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

## 10. App notifications (Phase 3.5)

The same rules apply to notifications, with these additions.

- **Access.** Reading notifications needs Android's "Notification access",
  granted by the user in system settings. It is not the `POST_NOTIFICATIONS`
  runtime permission and no `uses-permission` is added. Android grants it for
  every app's notifications; it cannot be limited to chosen apps, and Kharcha
  never claims otherwise.
- **Narrowing.** The listener returns before reading any field unless
  tracking is on, the package is allowlisted in the provider registry, the
  user has an account with that app's bank or wallet, and the notification
  belongs to the user's own profile. On the worker thread the package must
  also be installed and signed by the certificate pinned when it was first
  selected for that account.
- **Fields read.** Title, text, expanded text, inbox lines and sub text,
  copied as strings. Ongoing, foreground-service, group-summary and
  conversation (MessagingStyle) notifications are skipped without reading
  text. Pictures, actions, people, conversation messages and other extras are
  never touched. Notifications are never cancelled, snoozed or changed.
- **Same gates.** OTP/PIN, failed, pending and promotional text is dropped by
  the shared parser. Android redaction is respected.
- **Kept.** Eligible notification text and metadata use the same encrypted
  archive as SMS. Pending ledger envelopes contain only sanitized fields.
  Unrecognized payment alerts remain available for manual review.
- **Repeats.** A keyed source ID prevents re-enqueuing the same alert.
- **Control.** Switching notification tracking off disables the listener
  component; anything already recorded stays. Erase-all also clears
  selections, pins and counters. Notification access itself can only be
  removed by the user in Android settings, and the app says so.

