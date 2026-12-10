# Remaining risks and gaps (end of Phase 2)

## Verification gaps — read first

| Area | Status |
| --- | --- |
| Kotlin parser core | **Tested**: 24 JVM tests, including all 34 synthetic fixtures and the golden contract file. |
| TypeScript | Strict typecheck and lint pass. |
| TypeScript engine | The Bank → eSewa → merchant reconciliation has a test (`src/engine/__tests__/bank-to-wallet.test.ts`). Other engine paths have no tests. |
| Phase 2 services, geometry, theme | Some unit tests were written early in Phase 2: `src/services/__tests__`, `src/visual/__tests__`, `src/theme/__tests__` and `src/ui/__tests__`. Test writing then stopped at the user's request, and the final versions of these were not run. |
| Phase 2 screens and interactions | **No tests by decision.** No screen, navigation or gesture test exists. |
| Money stacks on device | Projection benchmarked in Node only. Hermes speed, SVG drawing cost and gesture feel are unmeasured. |
| Fonts and Devanagari | Font files are bundled through deep imports. Real rendering, including Devanagari shaping in Noto Sans Devanagari, has not been seen on a screen. |
| Android module (`KharchaSmsParserModule.kt`, `KeystoreFingerprinter.kt`) | **Not compiled.** No `expo prebuild` or Gradle Android build has run. |
| SQLCipher open path, SecureStore key, migrations on device | **Not run on a device.** Includes the raw-key `PRAGMA key = "x'…'"` form. |
| App UI (Phase 2) | **Never launched.** No device or emulator, by constraint. |
| Production `INTERNET` block | Not checked against a release build. |

Before Phase 3, at minimum: one development build on a device, a pass over both themes
with TalkBack on, and a check of money-stack performance on a low-end Android phone.

## Parser

- **No real SMS format is verified.** Generic keyword templates will miss or
  misread real messages whose wording differs. Expect low recall at first.
- No institution sender IDs are shipped. Until users confirm senders,
  messages resolve to no account and land in Needs review.
- Amounts without a currency marker are ignored on purpose; some real messages
  may write amounts that way.
- Direction comes from verbs ("debited", "from your", "जम्मा"…). Unusual wording
  can flip it.
- Counterparty extraction is pattern-based and may capture extra words.
- Only NPR is supported; foreign-currency card spends are dropped.
- The bank list in `profiles.ts` must be checked against Nepal Rastra Bank's
  current list before release; mergers change it.

## Engine

- **Inferred transfers can be wrong.** A bank debit naming eSewa is treated as
  a load into the user's own eSewa wallet when they own exactly one. Paying
  someone else's eSewa ID would be misread. Mitigation: the transfer is
  `probable` and opens a review item; "No, count it as spending" undoes it.
- Manual/SMS merging matches on account + amount + direction within 36 h. Two
  separate same-amount payments can be merged.
- Duplicate detection on identical text without a balance or reference may
  merge two real payments; these cases open a review item.
- ATM withdrawals count as spending unless the user has a Cash account.
- Unlinked refunds reduce their category in the refund's period only.
- Periods are Gregorian months in Nepal time. Bikram Sambat months are not supported yet.
- All DB work is serialized through one mutex. Code running inside
  `db.transaction` must use the `tx` executor; calling the outer driver from
  inside a transaction would deadlock. All current code follows this.

## Platform and security

- SecureStore-wrapped key: if Android Keystore keys are lost (some OEM
  firmware bugs, factory reset), the database cannot be opened. Data is
  unrecoverable by design; there is no export yet.
- No app lock (biometric/PIN) yet. Anyone with an unlocked phone can open the app.
- `expo-dev-client` must be confirmed absent from release builds.
- Google Play restricts SMS permissions. The "SMS-based money management"
  exception needs a Permissions Declaration and Play review. Nothing has been
  filed or approved; without approval the Play build must drop the permissions.

## Phase 3 (SMS intake) — device verification required

- Host tests do not exercise Android SMS delivery, the native encrypted queue
  or SQLCipher on a device.
- No institution format is verified. Global IME, eSewa and Khalti are
  provisional: generic templates only, sender confirmed once by the user.
- `sub_id` in the SMS inbox and the subscription extras on
  `SMS_RECEIVED` vary by OEM and Android version; both are optional.
- Multipart grouping in the receiver groups by originating address within one
  broadcast; split delivery across broadcasts is not reassembled.
- Pending files are drained by sequence number, independent of clock changes.
  An unreadable entry blocks draining rather than deleting financial data.
- Only an explicit `wallet_load` can infer a counterpart; other wallet
  mentions remain subject to review. The `SettingsData.sms` field was removed.
- No license: the template's MIT LICENSE (Expo's copyright) was deleted. The
  owner must choose one.
