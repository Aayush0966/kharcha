package np.kharcha.smsparser.providers.khalti

import np.kharcha.smsparser.providers.AccountIdentifier
import np.kharcha.smsparser.providers.NotificationApp
import np.kharcha.smsparser.providers.PackageIdentity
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
        "App notifications only (Khalti sends no SMS), read by the generic parser. No Khalti notification format is verified yet."

    /**
     * Khalti Android app. The package name matches its public Google Play
     * listing as reported by independent store trackers; no signing
     * certificate is pinned here, so the identity is STORE_LISTED: the user
     * must select the app explicitly and Kharcha pins the signer it sees then.
     * No notification format is verified: notifications are read by the
     * generic keyword parser and every result stays provisional.
     */
    override val notificationApps = listOf(
        NotificationApp(
            packageName = "com.khalti",
            identity = PackageIdentity.STORE_LISTED,
            evidence = "Google Play listing id=com.khalti, via store trackers, checked 2026-12-12; signer not pinned",
        ),
    )
}
