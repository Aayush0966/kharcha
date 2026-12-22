# Privacy decisions

## 1. On-device source history

Kharcha saves eligible payment SMS and notification text in a separate local archive.
A Keystore AES-GCM key protects each payload. Only opaque keyed IDs and delivery
states are indexed outside the ciphertext. The automatic ledger bridge receives
sanitized fields. Review can request one unmatched alert when the user taps to read it.
Deleting individual transactions leaves source history intact. Erase all data
removes the archive and its key. See [SMS privacy rules](SMS_PRIVACY_RULES.md).

- Only senders of the user's own accounts are read: a sender is allowed only
  if it is a sender ID of a bank the user added as an account (for example
  GBIME_ALERT for Global IME Bank, LAXMI for Laxmi Sunrise Bank) or one the
  user explicitly mapped to one of their banks. Wallets (eSewa, Khalti) have
  no SMS senders. A message from any other sender is dropped before parsing
  and leaves no event, review item or record.
- The one exception is a switch that is off by default, "Save alerts from
  every bank and app". It keeps payment messages from any sender or app as
  encrypted samples on the phone, never in the ledger. Rules:
  [SMS_PRIVACY_RULES.md](SMS_PRIVACY_RULES.md) §3.
- Ignored messages (OTP, promotions, failed or pending transactions, personal
  senders) produce a reason code and nothing else.
- TypeScript's `parseSanitizedEvent` rejects unknown keys, so if native code
  ever added a field such as the message body, the event would be dropped.
- Ledger observations contain no message body. Review messages and
  correction values are written by the app, never copied from an SMS.
- Tests enforce this: fixtures list private tokens such as account numbers
  and OTPs that must never reach the payload. Validated references and wallet
  destinations are separate fields in the encrypted queue and ledger.

## 2. What is kept from a financial message

| Field | Kept as |
| --- | --- |
| Amount, fee, balance | integers (paisa) |
| User's account | last 2-4 digits only |
| Transaction reference | full ID up to 64 characters plus a keyed HMAC for matching |
| Wallet recipient | explicit Nepal mobile number or last four digits if masked |
| Saved SIM | last digits and, when available, a keyed HMAC of the full number |
| Whole message | keyed HMAC for duplicates, encrypted text in the native archive |
| Merchant / counterparty | label, max 40 characters; the remarks of a transfer, max 120. Phone and account numbers masked |
| Sender ID | as sent (an institution's alphanumeric ID) |

Fingerprints use HMAC-SHA256 with a **non-exportable key generated in the
Android Keystore**. They cannot be reversed, cannot be confirmed by guessing a
message without the key, and mean nothing on another device.

Counterparty labels can be a person's name (for example the sender of a
transfer). They stay on the device, inside the encrypted database.

## 3. Personal messages are not parsed

Senders that look like phone numbers (7+ digits) are dropped before any
parsing, so messages from people are never read for amounts.

## 4. Encryption at rest

- SQLCipher via `expo-sqlite` (`useSQLCipher: true`).
- Key: 32 bytes from `expo-crypto`'s CSPRNG, stored with `expo-secure-store`,
  which encrypts it with an Android Keystore key. Passed as a raw key
  (`PRAGMA key = "x'…'"`).
- Fails closed: if SQLCipher is not in the build, or the key does not open the
  file, the app shows an error and does not fall back to plaintext. The only
  recovery offered is an explicit "Erase local data".
- `PRAGMA secure_delete = ON` overwrites deleted rows.

## 5. No backup, no network

- `android.allowBackup = false` disables Android cloud backup. Some Android
  12+ devices can still transfer app files directly between devices, so
  Kharcha explicitly excludes app data from both cloud backup and device
  transfer. The queue also uses no-backup storage.
- Production builds (`APP_VARIANT=production`) block `android.permission.INTERNET`.
  Development builds keep it for Metro.
- No analytics, crash reporting, or remote config.
- Receipt screenshots are read on the phone by Google's ML Kit, with its model
  inside the APK. The library contains a usage reporter. Kharcha has no
  internet permission, so nothing can be sent, and its upload service is
  removed from the app as well (`plugins/withShareReceipt.js`).

## 6. Permissions

Background recovery uses RECEIVE_BOOT_COMPLETED for a persisted Android job. Phase 3 declares `READ_SMS` and `RECEIVE_SMS` only. Phase 3.5 adds no
permission: notification access is a system setting the user grants (§7). `SEND_SMS`, `WRITE_SMS`,
MMS, contacts, phone state, call log, location, microphone, camera and overlay
permissions stay in `blockedPermissions`. Full rules:
[SMS_PRIVACY_RULES.md](SMS_PRIVACY_RULES.md).

### Phase 3 gate (implemented in code; Play approval NOT obtained)

Items 1–3 are done in code. Item 4 is not: no declaration has been filed or
approved. The original checklist:

1. Remove `READ_SMS`/`RECEIVE_SMS` from `blockedPermissions` and enable
   `plugins/withSmsIntake.js`.
2. Add the native receiver/inbox reader that calls `SmsIntake.onMessage`.
3. Set `SMS_INTAKE_PHASE = 'enabled'` and ship a prominent in-app disclosure
   before the system permission prompt.
4. Complete Google Play's SMS permission declaration. SMS permissions are
   restricted on Play and need an approved use case.

## 7. App notifications (Phase 3.5)

- Notification tracking is off by default. The user then grants Android's
  "Notification access" in system settings. A supported app is read only
  while the user has an account with its bank or wallet; removing (archiving)
  the account stops it.
- Android's access covers all apps' notifications. Kharcha's listener ignores,
  without reading any field, every notification that is not from an
  allowlisted, signer-pinned app of a bank or wallet the user added as an
  account, unless the user switched on samples (section 1).
- From approved notifications only title, text, expanded text, inbox lines
  and sub text are read, in memory, and reduced to the same sanitized fields
  as an SMS. The archive retains eligible text, package and timing details.
  No alert text is logged or uploaded.
- No new runtime permission, accessibility service, VPN, screen capture or
  network access is involved. Rules: [SMS_PRIVACY_RULES.md](SMS_PRIVACY_RULES.md) §10.


## 8. Import and export

- **Import** reads only a file the user picks (PDF or CSV statement). The
  picked copy in the app cache is deleted as soon as it is read. PDF text is
  extracted on the phone by the `kharcha-pdf-text` module (PdfBox-Android,
  offline). Confirming an import saves extracted text, all parsed rows,
  selection and matching decisions in SQLCipher. Only selected new rows
  create payments. The PDF file and password are not archived.
- **Shared receipts.** Another app can share a receipt PDF or text to Kharcha.
  The cached copy is deleted as soon as it is read. The extracted text, the
  parsed fields and the payment it became are kept in SQLCipher
  (`receipt_sources`), including receipts that could not be read. A phone
  number on it stays inside that record and is compared with the user's saved
  numbers; it is never copied onto a payment.
- **Raw export** (Automatic tracking, Alert history) writes saved alerts, receipt
  text and the user's corrections to one JSON file, after a warning. It exists
  to improve the parser and is not encrypted.
- **Export** writes every transaction to a CSV file and opens the Android
  share sheet. That file is **not encrypted**; the screen says so before
  exporting. The cache copy is deleted after sharing. Cells that start with
  `=`, `+`, `-` or `@` are prefixed with `'` so spreadsheets do not run them
  as formulas.
- Neither needs a permission: the system file picker and share sheet grant
  access to the one file involved.

## 9. Home screen widgets

- A widget can be seen by anyone who sees the home screen. None is added unless
  the user adds it. "Hide amounts" hides every figure on them, and evens out
  the bars, so their shape gives nothing away.
- The finished words are kept in one file, encrypted with a Keystore key,
  outside backups. No payee, account or message text is in it. Erasing local
  data removes the file and the key.
- The SMS module tells the widgets how many alerts are waiting: a count, sent
  inside the app only.
