package np.kharcha.smsparser.providers

import np.kharcha.smsparser.core.Channel
import np.kharcha.smsparser.core.SmsTemplate

/** BANK or WALLET. Payment rails (Fonepay, connectIPS) are not providers: see [Rail]. */
enum class ProviderType { BANK, WALLET }

/**
 * How far Kharcha trusts its knowledge of a provider's SMS:
 *
 * - VERIFIED: sender IDs and at least one template were established from real,
 *   consented, sanitized messages and checked by a second reviewer. Only these
 *   providers may ship institution templates.
 * - PROVISIONAL: the provider is known (name, type, how accounts are
 *   identified), but no message format is verified. Its messages go through
 *   the generic keyword parser and the user must confirm the sender once.
 * - UNSUPPORTED: listed for completeness; nothing provider-specific runs.
 */
enum class VerificationStatus(val wire: String) {
    VERIFIED("verified"),
    PROVISIONAL("provisional"),
    UNSUPPORTED("unsupported"),
}

/** What the last digits in a provider's messages usually refer to. Display hint only. */
enum class AccountIdentifier(val wire: String) {
    ACCOUNT_NUMBER("account_number"),
    WALLET_ID("wallet_id"),
    CARD_NUMBER("card_number"),
}

/** Payment rails a message may mention. Naming a rail never means the user owns an account on it. */
enum class Rail(val wire: String, val channel: Channel) {
    FONEPAY("fonepay", Channel.QR),
    CONNECT_IPS("connectips", Channel.INTERBANK),
    NCHL_IPS("nchl_ips", Channel.INTERBANK),
    WALLET("wallet", Channel.WALLET),
}

/**
 * Where a verified template's format came from. Required for every template
 * a VERIFIED provider ships; reviewers check it before merging.
 */
data class TemplateEvidence(
    /** e.g. "user-consented message, sanitized" or "institution documentation". */
    val source: String,
    /** ISO date the sample was seen. */
    val observedOn: String,
    /** Fixture ids in fixtures/sms that exercise this template. */
    val fixtureIds: List<String>,
    /** GitHub handle or name of the second reviewer who verified it. */
    val reviewedBy: String,
)

data class ProviderTemplate(val template: SmsTemplate, val evidence: TemplateEvidence)

/**
 * How far Kharcha trusts that an installed Android package really is the
 * provider's app. Recognising the package says nothing about whether its
 * notification FORMAT is understood; that is [ProviderProfile.notificationTemplates].
 *
 * - SIGNATURE_PINNED: the package name AND the SHA-256 of its signing
 *   certificate were taken from the provider or a verified APK. A package with
 *   that name but another signer is rejected.
 * - STORE_LISTED: the package name matches the provider's public store
 *   listing, but no signing certificate is pinned in the source. The app pins
 *   the signer it sees when the user selects the app (trust on first use) and
 *   rejects a later signer change. Never enabled without the user's explicit
 *   choice.
 */
enum class PackageIdentity(val wire: String) {
    SIGNATURE_PINNED("signature_pinned"),
    STORE_LISTED("store_listed"),
}

/** One Android app whose notifications may be read for a provider. */
data class NotificationApp(
    val packageName: String,
    val identity: PackageIdentity,
    /** Upper-case hex SHA-256 of signing certificates. Required for SIGNATURE_PINNED. */
    val signingCertSha256: Set<String> = emptySet(),
    /** Where the package name was established, e.g. "Google Play listing, checked 2026-12-12". */
    val evidence: String,
)

/**
 * Everything Kharcha knows about one bank or wallet's messages.
 *
 * Contract for contributors (see docs/ADDING_A_BANK.md):
 * - [id] equals the institution id in src/institutions/profiles.ts, so the
 *   TypeScript engine can attach accounts to it.
 * - [senderAliases] lists only sender IDs verified from real messages. Never
 *   guess. Empty means the user confirms the sender in the app.
 * - [templates] are data, compiled into the app. Nothing is downloaded.
 * - Providers do not touch money arithmetic, transfers or spending: they only
 *   decide which template reads a message. The TypeScript engine does the rest.
 */
interface ProviderProfile {
    val id: String
    val displayName: String
    val type: ProviderType
    /** Bumped whenever [senderAliases] or [templates] change. */
    val parserVersion: Int
    val verification: VerificationStatus
    val senderAliases: Set<String>
    val templates: List<ProviderTemplate>
    val accountIdentifier: AccountIdentifier
    /** Rails this provider's messages may name. Informational. */
    val rails: Set<Rail>
    /** One line for the app's Sources screen: what is and is not supported. */
    val supportNote: String

    /** Normalize known SMS layouts after shared privacy checks. Only registered SMS aliases use this hook. */
    fun normalizeSms(text: String): String = text

    /**
     * Android apps whose notifications may be read for this provider. Empty
     * means notifications from this provider are never inspected. Adding an
     * app here also needs a `<queries>` entry in the module AndroidManifest.xml
     * so Kharcha can see whether it is installed.
     */
    val notificationApps: List<NotificationApp> get() = emptyList()

    /**
     * Notification-specific templates, from real, consented, sanitized
     * notifications only. Their `senders` must be exactly
     * `setOf(notificationSender(id))`. Empty means the generic keyword parser
     * reads the notification and every result stays provisional.
     */
    val notificationTemplates: List<ProviderTemplate> get() = emptyList()
}
