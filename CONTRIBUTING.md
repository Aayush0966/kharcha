# Contributing to Kharcha

Kharcha is an offline, privacy-first expense tracker for Nepal. Contributions
are welcome, especially support for more banks and wallets.

## Before you start

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the app fits together.
- [docs/ADDING_A_BANK.md](docs/ADDING_A_BANK.md): add a bank with one JSON
  file. Start here if your bank is missing or a message is read wrongly.
- [docs/PROVIDER_ARCHITECTURE.md](docs/PROVIDER_ARCHITECTURE.md): how a
  message becomes a transaction.
- [docs/SMS_PRIVACY_RULES.md](docs/SMS_PRIVACY_RULES.md): rules no change
  may break.

## Ground rules

1. **No real personal data in git.** Use synthetic examples, or fully redacted
   ones. No OTPs, account numbers, phone numbers, names or private messages.
2. **No invented formats.** Sender names, app package names and message
   layouts come only from messages you have really received or the bank's
   official listing. Rewrite the details before they reach git.
3. **No network.** No analytics, crash reporting, remote config, AI APIs or
   downloaded parser rules.
4. **Integer money.** Amounts are paisa (`Minor`). No floating point.
5. **Engine and banks stay apart.** A new bank never needs a change in
   `src/engine/`, or any app code at all.
6. **Migrations are append-only.** Never edit a released migration.
7. **Generated native folders.** `android/` and `ios/` are generated; change
   `app.config.ts` or a config plugin instead.

## Development

See the README's "Develop" section for commands. Expo Go cannot run Kharcha
(no SQLCipher, no native parser); use a development build.

Add packages with `npx expo install <package>`.

## Pull requests

- Keep one concern per pull request.
- For a bank: say which layouts you have seen in real messages, and confirm
  that every sample uses made-up details.
- Describe how you checked the change. Say plainly what you did not check.

## License

Kharcha is released under the [MIT License](LICENSE). By contributing, you
agree that your contribution is released under it too.
