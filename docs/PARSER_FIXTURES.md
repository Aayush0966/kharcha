# Supported parser fixtures

**Every message in `fixtures/sms/synthetic-v1.json` is synthetic.** The Kharcha
project wrote them to exercise the generic keyword parser. None is copied from,
or claimed to match, the SMS format of any real bank, wallet or payment
network. Senders use the fictional `SYN-` prefix; names, account numbers and
references are invented.

## What "supported" means in Phase 1

- The parser ships **only generic templates** (`generic.*@1`), keyword rules
  written for this project. They match on wording such as *debited*,
  *credited*, *payment … successful*, *loaded*, *refund*, *reversed*, and
  Nepali words such as *डेबिट*, *जम्मा*, *भुक्तानी*, *फिर्ता*.
- **No institution template ships.** `TemplateRegistry` refuses an institution
  template unless it is marked `verified` and lists at least one sender ID.
  Institution profiles in `src/institutions/profiles.ts` all have empty
  `senderIds` and `senderIdStatus: 'unverified'`.
- An amount is money only with a currency marker (`NPR`, `Rs`, `Rs.`, `NRs`,
  `रु`, `रू`, or a trailing `NPR`). Bare numbers are ignored.

## How to add an institution template (later phases)

1. Get the format from a primary source: the institution's own documentation,
   or a message the user owns and explicitly confirms in the app. Do not use
   screenshots from forums or guesses.
2. Record the evidence (source, date) in the template's PR.
3. Add the template with `institutionId`, `senders`, `verified = true`, and a
   new `version`; never edit a shipped version.
4. Add fixtures for it. Fixtures based on a real message must be rewritten with
   invented names, numbers and references before they enter the repo.

## Contract between Kotlin and TypeScript

`SyntheticFixtureTest` parses every case, checks its `expect` block, checks
that no `sensitive` token and no 16-character window of the message reaches
the bridge payload (the masked counterparty label is the only exception), and
pins the full bridge output in `synthetic-v1.golden.json`. That golden file is
the exact shape TypeScript's `parseSanitizedEvent` accepts.

After an intended parser change: `npm run golden:update`, then review the diff.

## Cases (from the golden file)

Amounts in NPR. "acct …1234" is the only account information kept.

| Fixture | Outcome | Template | Kind / direction | Amount | Fields found | Confidence |
| --- | --- | --- | --- | --- | --- | --- |
| `en-debit-basic` | accepted | generic.debit | debit / debit | 1500.00 | bal, acct …1234, ref | 95 |
| `en-debit-basic-redelivered` | accepted | generic.debit | debit / debit | 1500.00 | bal, acct …1234, ref | 95 |
| `en-credit-salary` | accepted | generic.credit | credit / credit | 45000.00 | bal, acct …5678, party | 85 |
| `en-card-pos-purchase` | accepted | generic.payment | payment / debit | 2350.00 | bal, acct …4321, party, pos | 85 |
| `scenario-bank-to-esewa-load` | accepted | generic.wallet_load | wallet_load / debit | 5000.00 | bal, acct …1234, ref, party, wallet | 95 |
| `scenario-esewa-wallet-credit` | accepted | generic.wallet_load | wallet_load / credit | 5000.00 | bal, ref, party, wallet | 80 |
| `scenario-esewa-merchant-payment` | accepted | generic.payment | payment / debit | 800.00 | bal, ref, party, qr | 80 |
| `en-transfer-out-interbank` | accepted | generic.transfer | transfer_out / debit | 10000.00 | acct …1234, ref, interbank | 80 |
| `en-transfer-in-person` | accepted | generic.credit | credit / credit | 3000.00 | acct …1234, ref, party, online | 80 |
| `en-transfer-with-inline-fee` | accepted | generic.transfer | transfer_out / debit | 2000.00 | fee, acct …1234, ref, party | 80 |
| `en-atm-withdrawal` | accepted | generic.debit | debit / debit | 10000.00 | bal, acct …1234, party, atm | 85 |
| `en-sms-alert-fee` | accepted | generic.fee | fee / debit | 115.00 | bal, acct …1234 | 85 |
| `en-wallet-refund` | accepted | generic.refund | refund / credit | 800.00 | bal, ref, party, wallet | 95 |
| `en-reversal-failed-txn` | accepted | generic.reversal | reversal / credit | 1500.00 | bal, acct …1234, ref | 90 |
| `en-wallet-bill-payment` | accepted | generic.payment | payment / debit | 1200.00 | ref, party, wallet | 75 |
| `en-wallet-mobile-topup` | accepted | generic.payment | payment / debit | 100.00 | wallet | 65 |
| `np-debit-devanagari-digits` | accepted | generic.debit | debit / debit | 1250.00 | bal, acct …1234 | 85 |
| `np-credit-devanagari` | accepted | generic.credit | credit / credit | 5000.00 | acct …5678 | 80 |
| `mixed-devanagari-amount-in-english` | accepted | generic.debit | debit / debit | 3500.00 | acct …1234 | 80 |
| `en-lakh-grouping` | accepted | generic.credit | credit / credit | 125000.00 | acct …5678 | 80 |
| `en-rs-slash-dash` | accepted | generic.debit | debit / debit | 500.00 | acct …1234, ref | 90 |
| `en-phishing-credit-with-link` | accepted | generic.credit | credit / credit | 50000.00 |  | 45 |
| `ignore-otp-with-amount` | ignored: otp_or_credential | | | | | |
| `ignore-otp-nepali` | ignored: otp_or_credential | | | | | |
| `ignore-verification-code` | ignored: otp_or_credential | | | | | |
| `ignore-pin-notice` | ignored: otp_or_credential | | | | | |
| `ignore-promotional` | ignored: promotional | | | | | |
| `ignore-failed` | ignored: failed_transaction | | | | | |
| `ignore-due-reminder` | ignored: not_completed | | | | | |
| `ignore-personal-sender` | ignored: personal_sender | | | | | |
| `ignore-foreign-currency` | ignored: unsupported_currency | | | | | |
| `ignore-branch-notice` | ignored: not_financial | | | | | |
| `ignore-balance-enquiry` | ignored: not_financial | | | | | |
| `ignore-empty` | ignored: empty | | | | | |
