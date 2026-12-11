package np.kharcha.smsparser.providers.esewa

import np.kharcha.smsparser.providers.AccountIdentifier
import np.kharcha.smsparser.providers.ProviderProfile
import np.kharcha.smsparser.providers.ProviderTemplate
import np.kharcha.smsparser.providers.ProviderType
import np.kharcha.smsparser.providers.Rail
import np.kharcha.smsparser.providers.VerificationStatus

/**
 * eSewa wallet. PROVISIONAL.
 *
 * No real eSewa message has been contributed, so no sender ID or template is
 * listed. A wallet is identified by its eSewa ID rather than a bank account
 * number. Bank messages that merely mention eSewa are NOT treated as proof the
 * money reached the user's own wallet; see docs/PROVIDER_ARCHITECTURE.md.
 */
object Esewa : ProviderProfile {
    override val id = "esewa"
    override val displayName = "eSewa"
    override val type = ProviderType.WALLET
    override val parserVersion = 1
    override val verification = VerificationStatus.PROVISIONAL
    override val senderAliases: Set<String> = emptySet()
    override val templates: List<ProviderTemplate> = emptyList()
    override val accountIdentifier = AccountIdentifier.WALLET_ID
    override val rails = setOf(Rail.FONEPAY, Rail.WALLET)
    override val supportNote =
        "Read by the generic parser. Confirm the sender once; no eSewa message format is verified yet."
}
