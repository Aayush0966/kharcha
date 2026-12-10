# Adding a bank or wallet

This guide adds a provider to Kharcha's on-device SMS parser. Read
[PROVIDER_ARCHITECTURE.md](PROVIDER_ARCHITECTURE.md) and
[SMS_PRIVACY_RULES.md](SMS_PRIVACY_RULES.md) first.

**Never invent anything.** Do not guess sender IDs, message templates,
reference formats or how an institution behaves. A provider without evidence
stays `PROVISIONAL`: the generic parser reads it, and the user confirms the
sender once. That is a fine, useful state.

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
       override val senderAliases = emptySet<String>()
       override val templates = emptyList<ProviderTemplate>()
       override val accountIdentifier = AccountIdentifier.ACCOUNT_NUMBER
       override val rails = setOf(Rail.FONEPAY, Rail.CONNECT_IPS)
       override val supportNote = "Read by the generic parser. Confirm the sender once; no Sample Bank message format is verified yet."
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
   `verification = VERIFIED` and list the `senderAliases` only now, together
   with the templates. Optionally add it to `src/institutions/smsProviders.ts`
   so it shows on the Sources screen without the native module.

6. **Document it.** Add the synthetic or redacted fixtures to
   `fixtures/sms/` and a row to `docs/PARSER_FIXTURES.md`. Note any behaviour
   the evidence shows (for example, "sends separate fee messages").

7. **Open a pull request.** Say which formats are verified, how many examples
   back each one, and who reviewed them. A maintainer checks the redaction
   before merging.

## Rules the registry enforces

- `PROVISIONAL`/`UNSUPPORTED` providers have no senders and no templates.
- `VERIFIED` providers have both.
- A sender belongs to exactly one provider.
- Templates belong to their provider and carry evidence.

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
