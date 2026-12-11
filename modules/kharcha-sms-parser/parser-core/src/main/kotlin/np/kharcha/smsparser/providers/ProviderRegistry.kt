package np.kharcha.smsparser.providers

import np.kharcha.smsparser.core.GenericTemplates
import np.kharcha.smsparser.core.SmsTemplate
import np.kharcha.smsparser.core.TemplateRegistry
import np.kharcha.smsparser.core.TextNormalizer

class ProviderRegistryException(message: String) : IllegalArgumentException(message)

/**
 * Validates provider profiles and builds the parser's template registry from
 * the generic templates plus every VERIFIED provider's templates.
 *
 * Rules enforced at construction (the app fails fast on a bad provider):
 * - provider ids are unique, lower-case slugs;
 * - a sender alias belongs to at most one provider;
 * - only VERIFIED providers may list senders or templates, and a VERIFIED
 *   provider must list both;
 * - every template belongs to its provider, lists only that provider's
 *   senders, and carries evidence with at least one fixture and a reviewer.
 */
class ProviderRegistry(val providers: List<ProviderProfile>) {
    private val bySender: Map<String, ProviderProfile>
    val templateRegistry: TemplateRegistry

    init {
        val ids = HashSet<String>()
        val senders = HashMap<String, String>()
        val institutionTemplates = mutableListOf<SmsTemplate>()
        for (p in providers) {
            if (!ID.matches(p.id)) throw ProviderRegistryException("Bad provider id '${p.id}'")
            if (!ids.add(p.id)) throw ProviderRegistryException("Duplicate provider ${p.id}")
            if (p.parserVersion < 1) throw ProviderRegistryException("${p.id}: parserVersion must be >= 1")
            val verified = p.verification == VerificationStatus.VERIFIED
            if (!verified && (p.senderAliases.isNotEmpty() || p.templates.isNotEmpty())) {
                throw ProviderRegistryException("${p.id}: only VERIFIED providers may list senders or templates")
            }
            if (verified && (p.senderAliases.isEmpty() || p.templates.isEmpty())) {
                throw ProviderRegistryException("${p.id}: VERIFIED needs senders and templates")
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
        }
        bySender = senders.mapValues { (_, id) -> providers.first { it.id == id } }
        templateRegistry = TemplateRegistry(GenericTemplates.V1 + institutionTemplates)
    }

    /** The provider whose VERIFIED sender alias this is, or null. Never guesses from text. */
    fun providerForSender(rawSender: String): ProviderProfile? = bySender[TextNormalizer.normalizeSender(rawSender)]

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
        )
    }

    private companion object {
        val ID = Regex("^[a-z0-9][a-z0-9-]{1,31}$")
    }
}
