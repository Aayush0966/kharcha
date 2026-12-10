package np.kharcha.smsparser.providers.esewa

import np.kharcha.smsparser.providers.AccountIdentifier
import np.kharcha.smsparser.providers.NotificationApp
import np.kharcha.smsparser.providers.PackageIdentity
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
        "App notifications only (eSewa sends no SMS), read by the generic parser. No eSewa notification format is verified yet."

    /**
     * eSewa Android app. The package name matches its public Google Play
     * listing as reported by independent store trackers; no signing
     * certificate is pinned here, so the identity is STORE_LISTED: the user
     * must select the app explicitly and Kharcha pins the signer it sees then.
     * No notification format is verified: notifications are read by the
     * generic keyword parser and every result stays provisional.
     */
    override val notificationApps = listOf(
        NotificationApp(
            packageName = "com.f1soft.esewa",
            identity = PackageIdentity.STORE_LISTED,
            evidence = "Google Play listing id=com.f1soft.esewa, via store trackers, checked 2026-12-12; signer not pinned",
        ),
    )
}
