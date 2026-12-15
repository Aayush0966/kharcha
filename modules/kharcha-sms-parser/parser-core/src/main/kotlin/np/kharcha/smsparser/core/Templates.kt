package np.kharcha.smsparser.core

/**
 * Versioned, data-only message templates.
 *
 * A template decides the event kind (and, if fixed, the direction) of a
 * message that passed the gates. Field extraction is shared. Templates are
 * plain data so that institution templates can later be loaded from a signed
 * asset without code changes.
 *
 * Only GENERIC templates ship in Phase 1. They are keyword rules written for
 * this project and do not claim to describe any institution's real format.
 * Institution templates require `verified = true` and at least one verified
 * sender ID; the registry rejects anything else.
 */
data class SmsTemplate(
    val id: String,
    val version: Int,
    /** Null for generic templates. */
    val institutionId: String? = null,
    /** Normalized sender IDs this template applies to (institution templates only). */
    val senders: Set<String> = emptySet(),
    val priority: Int,
    /** Every pattern must match. */
    val all: List<Regex> = emptyList(),
    /** At least one must match (ignored if empty). */
    val any: List<Regex> = emptyList(),
    /** None may match. */
    val none: List<Regex> = emptyList(),
    /** If set, the first currency amount in the message must have this role. */
    val firstAmountRole: AmountRole? = null,
    /** Fixed direction, or null to read it from the text. */
    val fixedDirection: Direction? = null,
    /** Direction to assume when the text has no direction cue. */
    val defaultDirection: Direction? = null,
    /** Kind emitted for each direction; a null entry means "does not apply". */
    val debitKind: EventKind? = null,
    val creditKind: EventKind? = null,
    val baseConfidence: Int,
    val verified: Boolean = false,
) {
    val key: String get() = "$id@$version"

    fun matches(text: String, amounts: List<FoundAmount>): Boolean {
        if (all.any { !it.containsMatchIn(text) }) return false
        if (any.isNotEmpty() && any.none { it.containsMatchIn(text) }) return false
        if (none.any { it.containsMatchIn(text) }) return false
        if (firstAmountRole != null && amounts.firstOrNull()?.role != firstAmountRole) return false
        return true
    }

    fun kindFor(direction: Direction): EventKind? = if (direction == Direction.DEBIT) debitKind else creditKind
}

class TemplateRegistryException(message: String) : IllegalArgumentException(message)

class TemplateRegistry(
    templates: List<SmsTemplate>,
    val normalizeSms: (sender: String, text: String) -> String = { _, text -> text },
) {
    private val generic: List<SmsTemplate>
    private val bySender: Map<String, List<SmsTemplate>>
    val all: List<SmsTemplate>

    init {
        val keys = HashSet<String>()
        for (t in templates) {
            if (!keys.add(t.key)) throw TemplateRegistryException("Duplicate template ${t.key}")
            if (t.institutionId != null) {
                if (!t.verified) throw TemplateRegistryException("Institution template ${t.key} is not verified")
                if (t.senders.isEmpty()) throw TemplateRegistryException("Institution template ${t.key} has no senders")
            } else if (t.senders.isNotEmpty()) {
                throw TemplateRegistryException("Generic template ${t.key} must not list senders")
            }
            if (t.debitKind == null && t.creditKind == null) throw TemplateRegistryException("${t.key} emits nothing")
        }
        // Keep only the newest version of each template id.
        val latest = templates.groupBy { it.id }.map { (_, v) -> v.maxBy { it.version } }
        all = latest.sortedWith(compareByDescending<SmsTemplate> { it.priority }.thenBy { it.id })
        generic = all.filter { it.institutionId == null }
        bySender = all.filter { it.institutionId != null }
            .flatMap { t -> t.senders.map { TextNormalizer.normalizeSender(it) to t } }
            .groupBy({ it.first }, { it.second })
    }

    /** Institution templates for this sender first, then generic templates. */
    fun candidatesFor(normalizedSender: String): List<SmsTemplate> =
        (bySender[normalizedSender] ?: emptyList()) + generic
}

private fun rx(pattern: String) = Regex("(?i)$pattern")

/** Generic keyword templates, version 1. Written for Kharcha; not institution formats. */
object GenericTemplates {
    private val WALLET_WORD = rx("(\\bwallet\\b|\\besewa\\b|\\be-sewa\\b|\\bkhalti\\b|\\bime ?pay\\b)")
    // Nepali mobile numbers are 10 digits starting 97/98 (optionally +977).
    private val MOBILE_TOPUP = rx(
        "(\\brecharge\\b|\\bntc\\b|\\bncell\\b|\\bairtime\\b|\\bdata pack\\b|" +
            "top[- ]?up\\b.{0,40}\\bto\\s+(?:\\+?977[- ]?)?9[78][\\dX*]{8}\\b)"
    )

    val V1: List<SmsTemplate> = listOf(
        SmsTemplate(
            id = "generic.reversal", version = 1, priority = 100,
            any = listOf(rx("\\brevers(?:ed|al)\\b")),
            fixedDirection = Direction.CREDIT, creditKind = EventKind.REVERSAL, baseConfidence = 65,
        ),
        SmsTemplate(
            id = "generic.refund", version = 1, priority = 95,
            any = listOf(rx("\\brefund(?:ed)?\\b"), rx("फिर्ता")),
            fixedDirection = Direction.CREDIT, creditKind = EventKind.REFUND, baseConfidence = 65,
        ),
        SmsTemplate(
            id = "generic.fee", version = 1, priority = 90,
            any = listOf(
                rx("\\b(?:service|sms|alert|annual|renewal|maintenance|card|account) (?:fees?|charges?)\\b"),
                rx("शुल्क"),
            ),
            none = listOf(rx("\\b(?:at|to)\\s+[A-Za-z]")),
            fixedDirection = Direction.DEBIT, debitKind = EventKind.FEE, baseConfidence = 60,
        ),
        SmsTemplate(
            id = "generic.fee_amount", version = 1, priority = 89,
            firstAmountRole = AmountRole.FEE,
            any = listOf(rx("\\b(?:debited|deducted|charged)\\b"), rx("डेबिट|कट्टा")),
            fixedDirection = Direction.DEBIT, debitKind = EventKind.FEE, baseConfidence = 55,
        ),
        SmsTemplate(
            id = "generic.wallet_load", version = 1, priority = 80,
            all = listOf(WALLET_WORD),
            any = listOf(
                rx("\\bload(?:ed|ing)?\\b"), rx("\\btop[- ]?up\\b"), rx("\\bfunds? added\\b"),
                rx("\\badded to (?:your )?(?:\\w+ )?wallet\\b"),
            ),
            none = listOf(MOBILE_TOPUP),
            defaultDirection = Direction.CREDIT,
            debitKind = EventKind.WALLET_LOAD, creditKind = EventKind.WALLET_LOAD, baseConfidence = 60,
        ),
        SmsTemplate(
            id = "generic.transfer", version = 1, priority = 70,
            any = listOf(
                rx("\\btransferred\\b"), rx("\\bfund transfer\\b"), rx("\\btransfer\\b"),
                rx("\\bconnectips\\b"), rx("\\bips\\b"), rx("रकमान्तर"),
            ),
            debitKind = EventKind.TRANSFER_OUT, creditKind = EventKind.TRANSFER_IN, baseConfidence = 60,
        ),
        SmsTemplate(
            id = "generic.payment", version = 1, priority = 60,
            any = listOf(
                rx("\\bpayment\\b.{0,60}\\bsuccessful(?:ly)?\\b"), rx("\\bpaid\\b"), rx("\\bpurchase\\b"),
                rx("\\bpos\\b"), rx("\\bqr\\b"), rx("\\bbill payment\\b"), rx("भुक्तानी"),
                rx("\\b(?:top[- ]?up|recharge)\\b.{0,60}\\bsuccessful(?:ly)?\\b"),
            ),
            defaultDirection = Direction.DEBIT,
            debitKind = EventKind.PAYMENT, creditKind = EventKind.CREDIT, baseConfidence = 60,
        ),
        SmsTemplate(
            id = "generic.debit", version = 1, priority = 50,
            any = listOf(rx("\\b(?:debited|deducted|withdrawn|spent|sent)\\b"), rx("डेबिट|निकासी|झिकिएको|कट्टा")),
            debitKind = EventKind.DEBIT, baseConfidence = 60,
        ),
        SmsTemplate(
            id = "generic.credit", version = 1, priority = 50,
            any = listOf(rx("\\b(?:credited|deposited|received)\\b"), rx("क्रेडिट|जम्मा|प्राप्त")),
            creditKind = EventKind.CREDIT, baseConfidence = 60,
        ),
    )
}
