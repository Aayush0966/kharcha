# Kharcha

A Nepal-first, privacy-first Android expense tracker. Offline only; data is
encrypted on the device. Eligible payment alerts and imported statement text stay encrypted locally.

**Phase 1:** financial engine, encrypted storage, manual entry, and a tested
on-device SMS parser.

**Phase 2:** the full interface:
- Editorial Ivory and Graphite Night themes;
- onboarding, Overview, Activity, Accounts, Review Center and Settings/Privacy;
- 3D money stacks with an accessible 2D view.

**Phase 3:** on-device SMS intake for Global IME Bank, eSewa and Khalti
(provisional: generic parsing plus a one-time sender confirmation), with
live alerts, a resumable history import, multi-SIM routing hints and the
conservative transfer rules in the provider docs. Host checks cover the
financial engine and parser; Android device verification is still required.

- [Architecture](docs/ARCHITECTURE.md)
- [Privacy decisions](docs/PRIVACY.md)
- [Supported parser fixtures](docs/PARSER_FIXTURES.md) (all synthetic)
- [Money stacks: geometry, rendering benchmark, specimen note](docs/MONEY_STACKS.md)
- [Remaining risks and gaps](docs/RISKS.md)
- [Provider architecture](docs/PROVIDER_ARCHITECTURE.md) · [Adding a bank](docs/ADDING_A_BANK.md) · [SMS privacy rules](docs/SMS_PRIVACY_RULES.md)
- [Contributing](CONTRIBUTING.md) (license decision pending)

## Stack

Expo SDK 58 (development builds, not Expo Go) · React Native 0.88 · TypeScript
(strict) · expo-sqlite with SQLCipher · expo-secure-store (Android Keystore) ·
Kotlin Expo module for parsing.

## Develop

```sh
pnpm install --frozen-lockfile
pnpm run typecheck && pnpm run lint
pnpm run test:kotlin          # needs JDK 17
pnpm exec expo prebuild --platform android --no-install  # refresh generated Android config
pnpm run android              # dev build on a device or emulator
pnpm start                    # Metro for the dev client
```

Expo Go cannot run Kharcha: it has no SQLCipher, and the app refuses to store
data unencrypted.
