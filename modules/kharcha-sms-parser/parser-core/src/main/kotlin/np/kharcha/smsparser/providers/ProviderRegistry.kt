package np.kharcha.smsparser.providers

import np.kharcha.smsparser.core.GenericTemplates
import np.kharcha.smsparser.core.SmsTemplate
import np.kharcha.smsparser.core.TemplateRegistry
import np.kharcha.smsparser.core.TextNormalizer
import np.kharcha.smsparser.core.notificationSender

class ProviderRegistryException(message: String) : IllegalArgumentException(message)

/**
 * Validates provider profiles and builds the parser's template registry from
 * the generic templates plus every VERIFIED provider's templates.
 *
 * Rules enforced at construction (the app fails fast on a bad provider):
 * - provider ids are unique, lower-case slugs;
 * - a sender alias belongs to at most one provider;
 * - only VERIFIED providers may list templates, and a VERIFIED provider must
 *   list senders and templates; a PROVISIONAL bank may list the sender IDs it
 *   is known to use (read by the generic templates only);
 * - wallets list no SMS senders: they are read from app notifications only;
 * - every template belongs to its provider, lists only that provider's
 *   senders, and carries evidence with at least one fixture and a reviewer;
 * - a notification package belongs to at most one provider, is a valid
 *   Android package name, and a SIGNATURE_PINNED app lists its certificate;
 * - notification templates follow the template rules above, need at least
 *   one notification app, and are keyed only by the provider's synthetic
 *   notification sender, so they can never read an SMS (and vice versa).
 */
class ProviderRegistry(val providers: List<ProviderProfile>) {
    private val bySender: Map<String, ProviderProfile>
    private val byPackage: Map<String, Pair<ProviderProfile, NotificationApp>>
    val templateRegistry: TemplateRegistry

    init {
        val ids = HashSet<String>()
        val senders = HashMap<String, String>()
        val institutionTemplates = mutableListOf<SmsTemplate>()
        val packages = HashMap<String, Pair<ProviderProfile, NotificationApp>>()
        for (p in providers) {
            if (!ID.matches(p.id)) throw ProviderRegistryException("Bad provider id '${p.id}'")
            if (!ids.add(p.id)) throw ProviderRegistryException("Duplicate provider ${p.id}")
            if (p.parserVersion < 1) throw ProviderRegistryException("${p.id}: parserVersion must be >= 1")
            val verified = p.verification == VerificationStatus.VERIFIED
            if (!verified && p.templates.isNotEmpty()) {
                throw ProviderRegistryException("${p.id}: only VERIFIED providers may list templates")
            }
            if (verified && (p.senderAliases.isEmpty() || p.templates.isEmpty())) {
                throw ProviderRegistryException("${p.id}: VERIFIED needs senders and templates")
            }
            // Wallets report payments by app notification only; an SMS claiming to be a wallet is never read.
            if (p.type == ProviderType.WALLET && p.senderAliases.isNotEmpty()) {
                throw ProviderRegistryException("${p.id}: wallets may not list SMS senders")
            }
            val normalized = p.senderAliases.map { TextNormalizer.normalizeSender(it) }.toSet()
            for (s in normalized) {
                val owner = senders.put(s, p.id)
                if (owner != null) throw ProviderRegistryException("Sender $s claimed by $owner and ${p.id}")
            }
            for (pt in p.templates) {
                val t = pt.template
                if (t.institutionId != p.id) throw ProviderRegistryException("${t.key} belongs to ${t.institutionId}, not ${p.id}")
                if (!t.verified) throw ProviderRegistryException("${t.key} is not marked verified")
                val ts = t.senders.map { TextNormalizer.normalizeSender(it) }.toSet()
                if (ts.isEmpty() || !normalized.containsAll(ts)) {
                    throw ProviderRegistryException("${t.key} lists senders outside ${p.id}'s verified aliases")
                }
                if (pt.evidence.fixtureIds.isEmpty() || pt.evidence.reviewedBy.isBlank()) {
                    throw ProviderRegistryException("${t.key} needs fixtures and a reviewer")
                }
                institutionTemplates += t
            }
            for (app in p.notificationApps) {
                if (!PACKAGE.matches(app.packageName)) throw ProviderRegistryException("${p.id}: bad package '${app.packageName}'")
                val owner = packages.put(app.packageName, p to app)
                if (owner != null) throw ProviderRegistryException("Package ${app.packageName} claimed by ${owner.first.id} and ${p.id}")
                if (app.evidence.isBlank()) throw ProviderRegistryException("${app.packageName}: package evidence is required")
                if (app.signingCertSha256.any { !CERT.matches(it) }) throw ProviderRegistryException("${app.packageName}: bad certificate digest")
                if (app.identity == PackageIdentity.SIGNATURE_PINNED && app.signingCertSha256.isEmpty()) {
                    throw ProviderRegistryException("${app.packageName}: SIGNATURE_PINNED needs a certificate digest")
                }
            }
            if (p.notificationApps.isNotEmpty() && notificationSender(p.id).length > 32) {
                throw ProviderRegistryException("${p.id}: id too long for notification intake")
            }
            if (p.notificationTemplates.isNotEmpty() && p.notificationApps.isEmpty()) {
                throw ProviderRegistryException("${p.id}: notification templates need a notification app")
            }
            val appSender = setOf(TextNormalizer.normalizeSender(notificationSender(p.id)))
            for (pt in p.notificationTemplates) {
                val t = pt.template
                if (t.institutionId != p.id) throw ProviderRegistryException("${t.key} belongs to ${t.institutionId}, not ${p.id}")
                if (!t.verified) throw ProviderRegistryException("${t.key} is not marked verified")
                if (t.senders.map { TextNormalizer.normalizeSender(it) }.toSet() != appSender) {
                    throw ProviderRegistryException("${t.key} must be keyed by ${notificationSender(p.id)} only")
                }
                if (pt.evidence.fixtureIds.isEmpty() || pt.evidence.reviewedBy.isBlank()) {
                    throw ProviderRegistryException("${t.key} needs fixtures and a reviewer")
                }
                institutionTemplates += t
            }
        }
        // An SMS alias may not impersonate a notification sender.
        for (s in senders.keys) {
            if (s.startsWith("APP.")) throw ProviderRegistryException("Sender alias $s uses the reserved APP. prefix")
        }
        bySender = senders.mapValues { (_, id) -> providers.first { it.id == id } }
        byPackage = packages
        templateRegistry = TemplateRegistry(GenericTemplates.V1 + institutionTemplates) { sender, text ->
            bySender[sender]?.normalizeSms(text) ?: text
        }
    }

    /** The provider whose VERIFIED sender alias this is, or null. Never guesses from text. */
    fun providerForSender(rawSender: String): ProviderProfile? = bySender[TextNormalizer.normalizeSender(rawSender)]

    /**
     * SMS senders that may be read while the user has an account with one of
     * [providerIds]: those providers' sender aliases (never a wallet's) plus
     * [userSenders], the senders the user explicitly mapped to one of those
     * accounts. Every other sender is dropped before parsing. Normalized.
     */
    fun allowedSmsSenders(providerIds: Set<String>, userSenders: Collection<String>): Set<String> =
        (providers.filter { it.id in providerIds && it.type != ProviderType.WALLET }.flatMap { it.senderAliases } + userSenders)
            .map { TextNormalizer.normalizeSender(it) }
            .filter { it.isNotEmpty() && !it.startsWith("APP.") }
            .toSet()

    /** The provider and app entry for an Android package, or null. Matches the exact package name only. */
    fun notificationAppFor(packageName: String): Pair<ProviderProfile, NotificationApp>? = byPackage[packageName]

    /** Every package whose notifications may ever be inspected. */
    val notificationPackages: Set<String> get() = byPackage.keys

    /** Plain data for the app's Sources screen. */
    fun describe(): List<Map<String, Any?>> = providers.map { p ->
        mapOf(
            "id" to p.id,
            "displayName" to p.displayName,
            "type" to p.type.name.lowercase(),
            "parserVersion" to p.parserVersion,
            "verification" to p.verification.wire,
            "senderCount" to p.senderAliases.size,
            "templateCount" to p.templates.size,
            "accountIdentifier" to p.accountIdentifier.wire,
            "rails" to p.rails.map { it.wire },
            "supportNote" to p.supportNote,
            "notificationApps" to p.notificationApps.map {
                mapOf("packageName" to it.packageName, "identity" to it.identity.wire)
            },
            "notificationTemplateCount" to p.notificationTemplates.size,
        )
    }

    private companion object {
        val ID = Regex("^[a-z0-9][a-z0-9-]{1,31}$")
        val PACKAGE = Regex("^[A-Za-z][A-Za-z0-9_]*(\\.[A-Za-z][A-Za-z0-9_]*)+$")
        val CERT = Regex("^[0-9A-F]{64}$")
    }
}
