# Kharcha

A private, offline expense tracker for Android, made for Nepal. It reads
payment alerts from your bank and wallet, takes receipts you share from
eSewa and Khalti, and keeps everything encrypted on your phone. The release
build does not even ask for internet access.

## Download

Android (arm64): **[Download the latest APK](https://github.com/Aayush0966/kharcha/releases/latest/download/Kharcha-Android-arm64.apk)**
(v0.1.15, also at [dl.lowkeybuilds.dev/kharcha-v0.1.15.apk](https://dl.lowkeybuilds.dev/kharcha-v0.1.15.apk)).
All versions are on the [Releases page](https://github.com/Aayush0966/kharcha/releases/latest).
Install over the existing app to keep your data; do not uninstall first.

## What it does

- **Records payments for you** from bank SMS and from bank and wallet
  notifications. The same payment seen twice is counted once.
- **Takes shared receipts.** Share a PDF from eSewa or Khalti and it is saved,
  or matched to the alert already recorded. A screenshot is read on the phone
  and shown to you to check first.
- **Knows transfers from spending.** Loading your wallet from your bank is not
  an expense.
- **Keeps savings goals.** Set an amount and a date, and see what to put aside
  each month. The money stays in your account.
- **Home screen widgets:** what is left of your budget, the last 7 days, a
  savings goal, and quick add.
- **Imports statements** from PDF or CSV and exports to CSV.
- **Shows where money goes:** categories, monthly budget, trends, balances.
- **Asks when unsure.** Unclear payments wait in Review.

## Supported sources

| Source | SMS | Notifications | Shared receipt |
| --- | --- | --- | --- |
| Global IME Bank | Yes | Yes | |
| Laxmi Sunrise Bank | Yes | Yes | |
| eSewa | | Yes | Yes |
| Khalti | | Yes | Yes |

**Is your bank missing?** Adding one takes a single JSON file and no app code:
see [Adding a bank](docs/ADDING_A_BANK.md).

## Develop

Needs Node 22.5 or newer, pnpm, JDK 17 and the Android SDK. Expo Go cannot run
Kharcha: it has no SQLCipher and no native parser.

```sh
pnpm install --frozen-lockfile
pnpm run android     # development build on a device or emulator
pnpm start           # Metro for that build
pnpm run banks       # check banks/*.json and update the generated files
pnpm run verify      # types, lint, app tests and Kotlin parser tests
```

Built with Expo SDK 58, React Native, TypeScript, SQLCipher and Kotlin.

## Documentation

- [Architecture](docs/ARCHITECTURE.md) and [provider architecture](docs/PROVIDER_ARCHITECTURE.md)
- [Privacy decisions](docs/PRIVACY.md) and [SMS privacy rules](docs/SMS_PRIVACY_RULES.md)
- [Known limits](docs/RISKS.md)
- [Android releases](docs/ANDROID_RELEASES.md)
- [Contributing](CONTRIBUTING.md)

## License

[MIT](LICENSE)
