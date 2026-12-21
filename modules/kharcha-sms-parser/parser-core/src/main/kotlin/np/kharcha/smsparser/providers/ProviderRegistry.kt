package np.kharcha.smsparser.providers

import np.kharcha.smsparser.core.MessageFormat
import np.kharcha.smsparser.core.TextNormalizer
import np.kharcha.smsparser.core.notificationSender

class ProviderRegistryException(message: String) : IllegalArgumentException(message)

/**
 * Looks providers up by SMS sender or Android package.
 *
 * scripts/banks.mjs explains mistakes to contributors. The rules that protect
 * the user are enforced again here, so the app cannot start without them:
 * a sender or package belongs to exactly one provider, a wallet never claims
 * an SMS sender, and no SMS sender can pose as an app notification.
 */
class ProviderRegistry(val providers: List<Provider>) {
    private val bySender = HashMap<String, Provider>()
    private val byPackage = HashMap<String, Pair<Provider, ProviderApp>>()
    private val formats = HashMap<String, List<MessageFormat>>()

    init {
        val ids = HashSet<String>()
        for (p in providers) {
            if (!ids.add(p.id)) throw ProviderRegistryException("Duplicate provider ${p.id}")
            if (p.type == ProviderType.WALLET && p.smsSenders.isNotEmpty()) {
                throw ProviderRegistryException("${p.id}: wallets may not list SMS senders")
            }
            for (sender in p.smsSenders.map(TextNormalizer::normalizeSender)) {
                if (sender.startsWith(APP_PREFIX)) throw ProviderRegistryException("Sender $sender uses the reserved $APP_PREFIX prefix")
                bySender.put(sender, p)?.let { throw ProviderRegistryException("Sender $sender claimed by ${it.id} and ${p.id}") }
                formats[sender] = p.formats
            }
            for (app in p.apps) {
                byPackage.put(app.packageName, p to app)?.let { (other) ->
                    throw ProviderRegistryException("Package ${app.packageName} claimed by ${other.id} and ${p.id}")
                }
            }
            formats[TextNormalizer.normalizeSender(notificationSender(p.id))] = p.formats
        }
    }

    /** The provider whose sender ID this is, or null. Never guesses from text. */
    fun providerForSender(rawSender: String): Provider? = bySender[TextNormalizer.normalizeSender(rawSender)]

    /** Layouts for an SMS sender or a provider's app notifications. */
    fun formatsFor(normalizedSender: String): List<MessageFormat> = formats[normalizedSender] ?: emptyList()

    /**
     * SMS senders that may be read while the user has an account with one of
     * [providerIds]: those providers' senders plus [userSenders], the ones the
     * user explicitly mapped to one of those accounts. Every other sender is
     * dropped before parsing. Normalized.
     */
    fun allowedSmsSenders(providerIds: Set<String>, userSenders: Collection<String>): Set<String> =
        (providers.filter { it.id in providerIds }.flatMap { it.smsSenders } + userSenders)
            .map(TextNormalizer::normalizeSender)
            .filter { it.isNotEmpty() && !it.startsWith(APP_PREFIX) }
            .toSet()

    /** The provider and app entry for an Android package, or null. Matches the exact package name only. */
    fun appFor(packageName: String): Pair<Provider, ProviderApp>? = byPackage[packageName]

    private companion object {
        const val APP_PREFIX = "APP."
    }
}
