# Adding a bank or wallet

This guide adds a provider to Kharcha's on-device SMS parser. Read
[PROVIDER_ARCHITECTURE.md](PROVIDER_ARCHITECTURE.md) and
[SMS_PRIVACY_RULES.md](SMS_PRIVACY_RULES.md) first.

**Never invent anything.** Do not guess sender IDs, message templates,
reference formats or how an institution behaves. A provider without evidence
stays `PROVISIONAL`: the generic parser reads messages from the sender IDs
you list (taken from real messages only), and only while the user has an
account with the provider. Wallets list no sender IDs: they are read from app
notifications only. That is a fine, useful state.

## Workflow

1. **Create the provider.** Add
   `parser-core/src/main/kotlin/np/kharcha/smsparser/providers/<slug>/<Name>.kt`:

   ```kotlin
   package np.kharcha.smsparser.providers.samplebank

   import np.kharcha.smsparser.providers.*

   object SampleBank : ProviderProfile {
       override val id = "sample-bank"           // equals the institution id in profiles.ts
       override val displayName = "Sample Bank"
       override val type = ProviderType.BANK
       override val parserVersion = 1
       override val verification = VerificationStatus.PROVISIONAL
       override val senderAliases = setOf("SAMPLEBANK") // from a real message; empty for a wallet
       override val templates = emptyList<ProviderTemplate>()
       override val accountIdentifier = AccountIdentifier.ACCOUNT_NUMBER
       override val rails = setOf(Rail.FONEPAY, Rail.CONNECT_IPS)
       override val supportNote = "SMS from SAMPLEBANK, read by the generic parser. No Sample Bank message format is verified yet."
   }
   ```

2. **Add metadata.** If the institution is new, add it to
   `src/institutions/profiles.ts` with its name and brand aliases (words that
   appear in other banks' messages, such as "samplebank"). No sender IDs go
   there.

3. **Collect verified templates.** Only from messages that:
   - the owner gave with explicit consent for this purpose;
   - are **redacted before they reach git**: every digit of account numbers,
     references, balances, phone numbers and names replaced (see
     [PARSER_FIXTURES.md](PARSER_FIXTURES.md));
   - contain no OTP, PIN or verification code, even redacted.

   Record where the format came from: `TemplateEvidence(source, observedOn,
   fixtureIds, reviewedBy)`. At least one fixture id and one reviewer are
   required; the registry refuses the provider otherwise.

4. **Write the extraction.** Build an `SmsTemplate` with `institutionId = id`,
   `verified = true`, `senders` (a subset of `senderAliases`), the kind and
   direction, and the amount/reference/account/counterparty patterns. Reuse
   the shared extractors; do not copy another parser.

5. **Register it.** Add the object to `Providers.ALL` in `Providers.kt`. Set
   `verification = VERIFIED` once the templates are in. Optionally add it to `src/institutions/smsProviders.ts`
   so it shows on the Sources screen without the native module.

6. **Document it.** Add the synthetic or redacted fixtures to
   `fixtures/sms/` and a row to `docs/PARSER_FIXTURES.md`. Note any behaviour
   the evidence shows (for example, "sends separate fee messages").

7. **Open a pull request.** Say which formats are verified, how many examples
   back each one, and who reviewed them. A maintainer checks the redaction
   before merging.

## Adding app notifications

Notifications are optional and separate from SMS. A provider can have
verified SMS formats and no notification support, or the reverse.

1. **Establish the package name** from the provider's official store listing
   or website. If you can get the signing certificate's SHA-256 from the
   provider or a verified APK, use `PackageIdentity.SIGNATURE_PINNED` and list
   it in `signingCertSha256` (upper-case hex, no colons). Otherwise use
   `STORE_LISTED` and say where the package name came from in `evidence`.
   Never guess a package from the app's display name.
2. **Add it to the profile** as `notificationApps = listOf(NotificationApp(...))`.
3. **Add a `<queries><package android:name="..."/></queries>` entry** in
   `modules/kharcha-sms-parser/android/src/main/AndroidManifest.xml`, so the
   app can see whether it is installed and who signed it.
4. **Templates only from real, consented, sanitized notifications.** Put them
   in `notificationTemplates`, `institutionId = <provider id>`,
   `senders = setOf(notificationSender(<provider id>))`, `verified = true`,
   with evidence and fixtures, exactly like SMS templates. Without them the
   generic parser reads the notification and results stay provisional.
5. Recognising the package is not verifying the format: say which one your
   PR does.

## Rules the registry enforces

- `PROVISIONAL`/`UNSUPPORTED` providers have no senders and no templates.
- `VERIFIED` providers have both.
- A sender belongs to exactly one provider.
- Templates belong to their provider and carry evidence.
- A notification package is a valid Android package name, belongs to one
  provider, and carries evidence; `SIGNATURE_PINNED` needs a certificate.
- Notification templates need a notification app and are keyed only by
  `APP.<PROVIDER>`. SMS sender aliases may not start with `APP.`.

## What you must not change

- `src/engine/`: a provider never needs engine changes. If it seems to, open
  an issue instead.
- `SanitizedEvent`, `BridgeMapper` and the TS contract: changing them breaks
  the golden fixture and the privacy boundary.
- Never add rules that are downloaded, evaluated or executed at run time.

## Bumping versions

Change a template's patterns → bump that template's `version` and the
provider's `parserVersion`. Existing records keep the version they were
parsed with.
