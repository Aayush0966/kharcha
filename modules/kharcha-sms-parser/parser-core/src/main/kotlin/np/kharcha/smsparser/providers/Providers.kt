package np.kharcha.smsparser.providers

/** The banks and wallets compiled into this build. Add one in banks/, not here. */
object Providers {
    /** Built once per process; throws at startup if a provider breaks the rules. */
    val REGISTRY: ProviderRegistry by lazy { ProviderRegistry(GeneratedProviders.ALL) }
}
