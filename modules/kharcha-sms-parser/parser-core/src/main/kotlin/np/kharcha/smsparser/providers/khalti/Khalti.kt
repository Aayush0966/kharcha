package np.kharcha.smsparser.providers.khalti

import np.kharcha.smsparser.providers.AccountIdentifier
import np.kharcha.smsparser.providers.ProviderProfile
import np.kharcha.smsparser.providers.ProviderTemplate
import np.kharcha.smsparser.providers.ProviderType
import np.kharcha.smsparser.providers.Rail
import np.kharcha.smsparser.providers.VerificationStatus

/**
 * Khalti wallet. PROVISIONAL.
 *
 * No real Khalti message has been contributed, so no sender ID or template is
 * listed. Same rules as eSewa: a bank message naming Khalti is not, by itself,
 * evidence of a transfer to the user's own wallet.
 */
object Khalti : ProviderProfile {
    override val id = "khalti"
    override val displayName = "Khalti"
    override val type = ProviderType.WALLET
    override val parserVersion = 1
    override val verification = VerificationStatus.PROVISIONAL
    override val senderAliases: Set<String> = emptySet()
    override val templates: List<ProviderTemplate> = emptyList()
    override val accountIdentifier = AccountIdentifier.WALLET_ID
    override val rails = setOf(Rail.FONEPAY, Rail.WALLET)
    override val supportNote =
        "Read by the generic parser. Confirm the sender once; no Khalti message format is verified yet."
}
