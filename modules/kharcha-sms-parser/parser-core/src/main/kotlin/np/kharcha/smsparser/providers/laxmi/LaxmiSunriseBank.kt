package np.kharcha.smsparser.providers.laxmi

import np.kharcha.smsparser.providers.AccountIdentifier
import np.kharcha.smsparser.providers.NotificationApp
import np.kharcha.smsparser.providers.PackageIdentity
import np.kharcha.smsparser.providers.ProviderProfile
import np.kharcha.smsparser.providers.ProviderTemplate
import np.kharcha.smsparser.providers.ProviderType
import np.kharcha.smsparser.providers.Rail
import np.kharcha.smsparser.providers.VerificationStatus

/**
 * Laxmi Sunrise Bank. PROVISIONAL.
 *
 * Sender ID LAXMI is the one the bank's alerts arrive from on the
 * maintainer's phone. No message format is verified, so no template is
 * listed: alerts from LAXMI are read by the generic keyword templates, and
 * only while the user has a Laxmi Sunrise account in Kharcha.
 *
 * [id] equals the institution id in src/institutions/profiles.ts.
 */
object LaxmiSunriseBank : ProviderProfile {
    override val id = "laxmi-sunrise"
    override val displayName = "Laxmi Sunrise Bank"
    override val type = ProviderType.BANK
    override val parserVersion = 2
    override val verification = VerificationStatus.PROVISIONAL
    override val senderAliases: Set<String> = setOf("LAXMI")
    override val templates: List<ProviderTemplate> = emptyList()
    override val accountIdentifier = AccountIdentifier.ACCOUNT_NUMBER
    override val rails = setOf(Rail.FONEPAY, Rail.CONNECT_IPS, Rail.NCHL_IPS, Rail.WALLET)
    override val supportNote =
        "SMS from LAXMI includes account debit and credit alerts; notification formats remain provisional."

    private val accountHeader = Regex(
        """(?i)^(Dear Customer,\s*Your\s+)#(?=[0-9]{4,20}\s+has been (?:credited|debited)\b)""",
    )
    private val interbankRail = Regex("""(?i)(\bremarks\s*:\s*(?:FON\s*:\s*)?)IBFT(?=\s*[:/])""")

    override fun normalizeSms(text: String): String {
        if (!accountHeader.containsMatchIn(text)) return text
        val identified = accountHeader.replaceFirst(text, "$1account #")
        return interbankRail.replaceFirst(identified, "$1interbank transfer")
    }

    /**
     * Laxmi Sunrise mobile banking app. The package name matches its Google
     * Play listing as reported by an independent store tracker; no signing
     * certificate is pinned here, so the identity is STORE_LISTED and Kharcha
     * pins the signer it sees when the app is first selected.
     */
    override val notificationApps = listOf(
        NotificationApp(
            packageName = "com.laxmibank.mobilemoney",
            identity = PackageIdentity.STORE_LISTED,
            evidence = "Google Play listing id=com.laxmibank.mobilemoney, via Similarweb, checked 2026-12-13; signer not pinned",
        ),
    )
}
