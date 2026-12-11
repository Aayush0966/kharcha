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
}
