package np.kharcha.smsparser.providers

import np.kharcha.smsparser.core.MessageFormat

/** Payment rails (Fonepay, connectIPS) are not providers: no money is kept there. */
enum class ProviderType { BANK, WALLET }

/**
 * An Android app whose payment notifications may be read. If
 * [certificates] is empty, Kharcha remembers the signer it sees when the app
 * is first linked and ignores the app if that ever changes. Otherwise only an
 * app signed with one of them (upper-case hex SHA-256) is accepted.
 */
data class ProviderApp(val packageName: String, val certificates: Set<String>)

/** One bank or wallet, generated from banks/<id>.json (docs/ADDING_A_BANK.md). */
class Provider(
    /** Equals the institution id in the TypeScript engine. */
    val id: String,
    val displayName: String,
    val type: ProviderType,
    /** Always empty for a wallet: wallets are read from their app only. */
    val smsSenders: Set<String>,
    val apps: List<ProviderApp>,
    /** Tried in order. A message that matches none goes to the generic templates. */
    val formats: List<MessageFormat>,
)
