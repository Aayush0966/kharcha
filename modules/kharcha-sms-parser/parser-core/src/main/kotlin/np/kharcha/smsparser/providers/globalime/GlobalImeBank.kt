package np.kharcha.smsparser.providers.globalime

import np.kharcha.smsparser.providers.AccountIdentifier
import np.kharcha.smsparser.providers.ProviderProfile
import np.kharcha.smsparser.providers.ProviderTemplate
import np.kharcha.smsparser.providers.ProviderType
import np.kharcha.smsparser.providers.Rail
import np.kharcha.smsparser.providers.VerificationStatus

/**
 * Global IME Bank. PROVISIONAL.
 *
 * No real Global IME Bank message has been contributed to this repository, so
 * no sender ID or template is listed. Its alerts are read by the generic
 * keyword templates; the user confirms the sender once from the Review tab,
 * after which messages from it attach to their Global IME account(s), told
 * apart by the last digits of the account number.
 *
 * To verify: follow docs/ADDING_A_BANK.md with sanitized, consented samples.
 */
object GlobalImeBank : ProviderProfile {
    override val id = "gibl"
    override val displayName = "Global IME Bank"
    override val type = ProviderType.BANK
    override val parserVersion = 1
    override val verification = VerificationStatus.PROVISIONAL
    override val senderAliases: Set<String> = emptySet()
    override val templates: List<ProviderTemplate> = emptyList()
    override val accountIdentifier = AccountIdentifier.ACCOUNT_NUMBER
    override val rails = setOf(Rail.FONEPAY, Rail.CONNECT_IPS, Rail.NCHL_IPS, Rail.WALLET)
    override val supportNote =
        "Read by the generic parser. Confirm the sender once; no Global IME message format is verified yet."
}
