package np.kharcha.smsparser.providers

import np.kharcha.smsparser.providers.esewa.Esewa
import np.kharcha.smsparser.providers.globalime.GlobalImeBank
import np.kharcha.smsparser.providers.khalti.Khalti
import np.kharcha.smsparser.providers.laxmi.LaxmiSunriseBank

/**
 * The providers compiled into this build. To add one: create its package next
 * to these, then add it here. Nothing else in the parser or the financial
 * engine needs to change (docs/ADDING_A_BANK.md).
 */
object Providers {
    val ALL: List<ProviderProfile> = listOf(GlobalImeBank, LaxmiSunriseBank, Esewa, Khalti)

    /** Built once per process; throws at startup if a provider breaks the contract. */
    val REGISTRY: ProviderRegistry by lazy { ProviderRegistry(ALL) }
}
