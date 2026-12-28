package np.kharcha.smsparser.core

/**
 * Filters that run before any field extraction. A message stopped here is
 * dropped with only a reason code; no field from it is kept.
 */
object Gates {
    /** Long numeric senders are people, not institutions. */
    private val PERSONAL_NUMBER = Regex("^\\+?\\d{7,}$")

    private val OTP = Regex(
        "(?i)(\\botp\\b|one[- ]time (?:pass(?:word|code)?|pin|code)|verification code|security code|" +
            "\\bpasscode\\b|auth(?:entication)? code|\\bt-?pin\\b|\\bm-?pin\\b|\\bpin\\b|\\bcvv\\b|password|" +
            "do not share|don't share|never share|ओटीपी|ओटिपी|गोप्य|पासवर्ड)"
    )
    private val CODE_NUMBER = Regex("(?i)\\bcode\\b\\D{0,15}\\d{4,8}\\b")

    private val OFFSET_WORDS = Regex("(?i)(\\brevers(?:ed|al)\\b|\\brefund(?:ed)?\\b|फिर्ता)")
    private val FAILED = Regex(
        "(?i)(\\bfailed\\b|\\bunsuccessful\\b|\\bdeclined\\b|\\brejected\\b|could not be|\\binsufficient\\b|असफल)"
    )
    private val NOT_COMPLETED = Regex(
        "(?i)(will be (?:debited|deducted|charged|credited)|\\bis due\\b|\\bdue (?:date|on)\\b|payment request|" +
            "\\brequested\\b|\\breminder\\b|\\bpending\\b|\\bscheduled\\b|\\bauthori[sz]ation hold\\b)"
    )
    private val PROMO = Regex(
        "(?i)(\\boffer\\b|\\bwin\\b|\\bwon\\b|congratulations|\\bdiscount\\b|apply now|\\bclick\\b|\\bdownload\\b|" +
            "limited time|\\bhurry\\b|get up ?to|\\bupto\\b|\\blucky\\b|\\bprize\\b)"
    )
    val URL = Regex("(?i)(https?://|www\\.|\\bbit\\.ly\\b)")
    private val COMPLETED_VERB = Regex(
        "(?i)(\\bdebited\\b|\\bcredited\\b|\\bdeposited\\b|\\bwithdrawn\\b|\\bdeducted\\b|\\bpaid\\b|\\breceived\\b|" +
            "\\btransferred\\b|\\bloaded\\b|\\bsent\\b|\\bspent\\b|\\bpurchase\\b|\\bsuccessful(?:ly)?\\b|\\brefunded\\b|\\breversed\\b|जम्मा|डेबिट|क्रेडिट|भुक्तानी|निकासी)"
    )

    private val MONEY = Regex(
        """(?i)(?:\b(?:rs|npr|inr|usd)\.?\s*\d|रु\.?\s*\d|\d[\d,.]*\s*(?:NPR|रु)|""" +
            """\b(?:txn|transaction|debit|credit|payment|transfer)\b.*\d)""",
    )

    fun mentionsMoney(normalizedText: String): Boolean = MONEY.containsMatchIn(normalizedText)

    /**
     * Whether an alert from outside the user's accounts may be kept as a
     * sample, once the user has switched that on. Never a message from a
     * person, a one-time code, an advertisement, or text without money in it.
     */
    fun isSample(sender: String, body: String): Boolean {
        if (isPersonalSender(TextNormalizer.normalizeSender(sender))) return false
        val text = TextNormalizer.normalize(body)
        return when (check(text)) {
            IgnoreReason.EMPTY, IgnoreReason.OTP_OR_CREDENTIAL, IgnoreReason.PROMOTIONAL -> false
            else -> mentionsMoney(text)
        }
    }

    fun isPersonalSender(normalizedSender: String): Boolean =
        PERSONAL_NUMBER.matches(normalizedSender.replace(" ", "").replace("-", ""))

    /** Returns the reason to ignore the message, or null if it may be parsed. */
    fun check(normalizedText: String): IgnoreReason? {
        if (normalizedText.isBlank()) return IgnoreReason.EMPTY
        if (OTP.containsMatchIn(normalizedText) || CODE_NUMBER.containsMatchIn(normalizedText)) {
            return IgnoreReason.OTP_OR_CREDENTIAL
        }
        val isOffset = OFFSET_WORDS.containsMatchIn(normalizedText)
        if (!isOffset && FAILED.containsMatchIn(normalizedText)) return IgnoreReason.FAILED_TRANSACTION
        if (NOT_COMPLETED.containsMatchIn(normalizedText)) return IgnoreReason.NOT_COMPLETED
        val completed = COMPLETED_VERB.containsMatchIn(normalizedText)
        if (!completed && (PROMO.containsMatchIn(normalizedText) || URL.containsMatchIn(normalizedText))) {
            return IgnoreReason.PROMOTIONAL
        }
        if (!completed) return IgnoreReason.NOT_FINANCIAL
        return null
    }
}
