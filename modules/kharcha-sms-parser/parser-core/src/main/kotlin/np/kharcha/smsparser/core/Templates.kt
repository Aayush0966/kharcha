package np.kharcha.smsparser.core

/**
 * Generic keyword rules for messages no bank layout matched
 * ([MessageFormat]). A template decides the event kind (and, if fixed, the
 * direction) of a message that passed the gates; field extraction is shared.
 * They were written for this project and describe no institution's format.
 */
data class SmsTemplate(
    val id: String,
    val version: Int,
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
) {
    fun matches(text: String, amounts: List<FoundAmount>): Boolean {
        if (all.any { !it.containsMatchIn(text) }) return false
        if (any.isNotEmpty() && any.none { it.containsMatchIn(text) }) return false
        if (none.any { it.containsMatchIn(text) }) return false
        if (firstAmountRole != null && amounts.firstOrNull()?.role != firstAmountRole) return false
        return true
    }

    fun kindFor(direction: Direction): EventKind? = if (direction == Direction.DEBIT) debitKind else creditKind
}

private fun rx(pattern: String) = Regex("(?i)$pattern")

object GenericTemplates {
    private val WALLET_WORD = rx("(\\bwallet\\b|\\besewa\\b|\\be-sewa\\b|\\bkhalti\\b|\\bime ?pay\\b)")
    // Nepali mobile numbers are 10 digits starting 97/98 (optionally +977).
    private val MOBILE_TOPUP = rx(
        "(\\brecharge\\b|\\bntc\\b|\\bncell\\b|\\bairtime\\b|\\bdata pack\\b|" +
            "top[- ]?up\\b.{0,40}\\bto\\s+(?:\\+?977[- ]?)?9[78][\\dX*]{8}\\b)"
    )

    /** Highest priority first. */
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
    ).sortedWith(compareByDescending<SmsTemplate> { it.priority }.thenBy { it.id })
}
