# Contributing to Kharcha

Kharcha is an offline, privacy-first expense tracker for Nepal. Contributions
are welcome, especially support for more banks and wallets.

## Before you start

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the app fits together.
- [docs/PROVIDER_ARCHITECTURE.md](docs/PROVIDER_ARCHITECTURE.md): the SMS
  parser and provider registry.
- [docs/ADDING_A_BANK.md](docs/ADDING_A_BANK.md): step-by-step guide.
- [docs/SMS_PRIVACY_RULES.md](docs/SMS_PRIVACY_RULES.md): rules no change
  may break.

## Ground rules

1. **No real personal data in git.** Use synthetic examples, or fully redacted
   ones. No OTPs, account numbers, phone numbers, names or private messages.
2. **No invented formats.** Sender IDs, app package names and message or
   notification templates come only from consented, redacted evidence or the
   provider's official listing. Without it, a provider stays provisional.
   Recognising an app's package never makes its notification format verified
   (docs/ADDING_A_BANK.md, "Adding app notifications").
3. **No network.** No analytics, crash reporting, remote config, AI APIs or
   downloaded parser rules.
4. **Integer money.** Amounts are paisa (`Minor`). No floating point.
5. **Engine and providers stay apart.** A new provider never needs a change
   in `src/engine/`.
6. **Migrations are append-only.** Never edit a released migration.
7. **Generated native folders.** `android/` and `ios/` are generated; change
   `app.config.ts` or a config plugin instead.

## Development

See the README's "Develop" section for commands. Expo Go cannot run Kharcha
(no SQLCipher, no native parser); use a development build.

Add packages with `npx expo install <package>`.

## Pull requests

- Keep one concern per pull request.
- For a provider: list the verified formats, the number of examples for each,
  and who reviewed the redaction.
- Describe how you checked the change. Say plainly what you did not check.

## License

**A license decision is required before outside contributions can be
accepted.** The repository was started from Expo's template, whose MIT
`LICENSE` named Expo's copyright holder. That file has been removed and no
replacement has been chosen. The project owner must pick a license and name
the copyright holder; contributors should not assume one.
