package np.kharcha.smsparser.core

/** Field extractors. Each returns already-sanitized values, never raw spans. */
object Extractors {

    // -- Direction ------------------------------------------------------------

    private val STRONG_DEBIT = Regex(
        "(?i)(\\bdebited\\b|\\bdeducted\\b|\\bwithdrawn\\b|\\bspent\\b|डेबिट|निकासी|झिकिएको|कट्टा)"
    )
    private val STRONG_CREDIT = Regex(
        "(?i)(\\bcredited\\b|\\bdeposited\\b|क्रेडिट|जम्मा)"
    )
    /** Which of the user's accounts the money left or entered. */
    private val OWN_DEBIT = Regex("(?i)(\\bfrom your\\b|बाट)")
    private val OWN_CREDIT = Regex("(?i)(\\bto your\\b|\\bin your\\b|\\binto your\\b)")
    private val WEAK_DEBIT = Regex(
        "(?i)(\\bsent\\b|\\bpaid\\b|\\bpurchase\\b|\\bpayment of\\b|भुक्तानी)"
    )
    private val WEAK_CREDIT = Regex(
        "(?i)(\\breceived\\b|\\bloaded\\b|\\badded to\\b|\\brefunded\\b|\\breversed\\b|प्राप्त)"
    )

    data class DirectionSignal(val direction: Direction, val strong: Boolean)

    /**
     * Earliest strong verb wins; then "from your"/"to your" ownership cues;
     * then the earliest weak cue; otherwise null.
     */
    fun direction(text: String): DirectionSignal? {
        fun earliest(debit: Regex, credit: Regex): Direction? {
            val d = debit.find(text)?.range?.first
            val c = credit.find(text)?.range?.first
            return when {
                d == null && c == null -> null
                c == null -> Direction.DEBIT
                d == null -> Direction.CREDIT
                d <= c -> Direction.DEBIT
                else -> Direction.CREDIT
            }
        }
        earliest(STRONG_DEBIT, STRONG_CREDIT)?.let { return DirectionSignal(it, true) }
        earliest(OWN_DEBIT, OWN_CREDIT)?.let { return DirectionSignal(it, false) }
        earliest(WEAK_DEBIT, WEAK_CREDIT)?.let { return DirectionSignal(it, false) }
        return null
    }

    // -- Reference ------------------------------------------------------------

    private val REFERENCE = Regex(
        """(?i)\b(?:ref(?:erence)?|txn|tx|transaction|trace|rrn|stan)(?:\s*(?:id|no\.?|number))?(?:\s*[:#-]\s*|\s+)([A-Z0-9][A-Z0-9_/-]{2,62}[A-Z0-9])(?![A-Z0-9_/-])"""
    )

    private val IBFT_REFERENCE = Regex("""(?i)\bIBFT\s*[:/]\s*([0-9]{6,})""")

    /** Preserve the bank's casing and separators for display. */
    fun reference(text: String): String? = REFERENCE.findAll(text)
        .map { it.groupValues[1] }
        .firstOrNull { it.any(Char::isDigit) }
        ?: IBFT_REFERENCE.find(text)?.groupValues?.get(1)

    // -- Remarks -------------------------------------------------------------
    // Banks put the useful narration after "Remarks:" (IBFT reference, bank
    // code, purpose). Keep it, masking phone/account-length digit runs but
    // preserving IBFT references so the two legs of a transfer can match.

    private val REMARKS = Regex(
        """(?i)\b(?:remarks?|narration|purpose)\s*[:\-]\s*(.+)$"""
    )
    private val REMARKS_STOP = Regex(
        """(?i)\s+(?:avail(?:able)?\.?\s*bal|balance|bal\.?)\s*[:\-]?\s*(?:NPR|Rs\.?)?\s*[0-9]|\s+-\s*[A-Za-z][A-Za-z ]{2,30}$"""
    )
    private val PHONE_RUN = Regex("""\b9[678]\d{8}\b""")
    private val LONG_DIGITS = Regex("""\b\d{13,}\b""")

    /** Must equal MAX_COUNTERPARTY in src/parser/contract.ts, which rejects anything longer. */
    const val MAX_LABEL = 120

    fun remarks(text: String): String? {
        val raw = REMARKS.find(text)?.groupValues?.get(1) ?: return null
        var s = REMARKS_STOP.split(raw).first()
        s = PHONE_RUN.replace(s) { "••" + it.value.takeLast(4) }
        s = LONG_DIGITS.replace(s) { "••" + it.value.takeLast(4) }
        s = s.replace(Regex("""\s+"""), " ").trim().trim('.', ';', ',').trim()
        if (s.length < 2 || s.none { it.isLetterOrDigit() }) return null
        return s.take(MAX_LABEL).trim()
    }

    // -- Account hint ---------------------------------------------------------

    private val ACCOUNT = Regex(
        "(?i)(?:\\ba/?c\\b|\\bacct\\b|\\baccount\\b|\\bcard\\b|खाता)\\s*(?:no\\.?|number|ending(?: with| in)?|#)?\\s*[:.]?\\s*([X*#•\\d][X*#•\\d-]{1,24})"
    )
    private val YOUR = Regex("(?i)(\\byour\\b|तपाईंको)\\s*$")

    /**
     * Last 2-4 digits of the user's own account or card. Prefers a mention
     * preceded by "your"; never returns more than four digits.
     */
    fun accountHint(text: String): String? {
        val hits = ACCOUNT.findAll(text).mapNotNull { m -> lastDigits(m.groupValues[1])?.let { m.range.first to it } }.toList()
        if (hits.isEmpty()) return null
        val preferred = hits.firstOrNull { (start, _) ->
            YOUR.containsMatchIn(text.substring(maxOf(0, start - 12), start))
        }
        return (preferred ?: hits.first()).second
    }

    /** "##0012-34" → "1234"; null with fewer than two digits. */
    fun lastDigits(account: String): String? =
        account.takeLastWhile { it.isDigit() || it == '-' }.filter(Char::isDigit).takeLast(4).takeIf { it.length >= 2 }

    // -- Counterparty ---------------------------------------------------------

    private const val STOP =
        "(?=\\s+(?:on|via|ref|reference|txn|trace|from|is|has|was|were|with|dated|using|through|by|for|at|and|ending|NPR|\\d{1,2}[-/])\\b|\\s*[.,;:()!]|\\s*$)"
    private val DEBIT_PARTY = Regex("(?i)\\b(?:at|to|towards)\\s+(.{2,48}?)$STOP")
    private val PURPOSE_PARTY = Regex("(?i)\\bfor\\s+(.{2,48}?)$STOP")
    private val CREDIT_PARTY = Regex("(?i)\\b(?:from|by)\\s+(.{2,48}?)$STOP")
    private val LEADING_FILLER = Regex("(?i)^(?:your|the|a/?c|acct|account|merchant|m/s|mr\\.?|ms\\.?)\\s+")
    private val GENERIC_ONLY = Regex("(?i)^(?:wallet|account|a/?c|acct|card|bank|you|your|self|mobile|number|npr)$")
    private val DIGIT_RUN = Regex("\\d{3,}")
    private val MASK_RUN = Regex("[X*#•]{2,}[\\dX*#•]*", RegexOption.IGNORE_CASE)
    private val DISALLOWED = Regex("[^\\p{L}\\p{N} &.'-]")
    private val ACCOUNT_WORD = Regex("(?i)(\\ba/?c\\b|\\baccount\\b|\\bacct\\b|\\bcard\\b|खाता)")

    /** Cleans a candidate label: masks long digit runs, drops filler, caps length. */
    fun sanitizeLabel(candidate: String): String? {
        var s = candidate.trim()
        repeat(3) { s = s.replace(LEADING_FILLER, "") }
        s = s.replace(MASK_RUN, " ").replace(DIGIT_RUN, " ").replace(DISALLOWED, " ")
        s = s.replace(Regex("\\s+"), " ").trim().trim('.', '-', '\'').trim()
        if (s.isEmpty() || s.none { it.isLetter() }) return null
        if (GENERIC_ONLY.matches(s)) return null
        if (ACCOUNT_WORD.containsMatchIn(s)) return null
        // A trailing generic word ("eSewa wallet") adds nothing.
        s = s.replace(Regex("(?i)\\s+(?:wallet|account|a/?c)$"), "")
        if (s.isEmpty() || GENERIC_ONLY.matches(s)) return null
        return s.take(40).trim()
    }

    fun counterparty(text: String, direction: Direction): String? {
        // Only patterns for this direction: falling back to the other direction
        // would pick up the user's own account ("from your A/C ...").
        val patterns = if (direction == Direction.DEBIT) listOf(DEBIT_PARTY, PURPOSE_PARTY) else listOf(CREDIT_PARTY)
        for (pattern in patterns) {
            for (m in pattern.findAll(text)) {
                val raw = m.groupValues[1]
                if (raw.trim().startsWith("NPR", ignoreCase = true) || raw.trim().first().isDigit()) continue
                sanitizeLabel(raw)?.let { return it }
            }
        }
        return null
    }

    // A recipient must follow a destination label. Never take an arbitrary
    // phone-shaped account number, transaction ID or support number.
    private val DESTINATION = Regex(
        """(?i)\b(?:e-?sewa|khalti|ime ?pay|wallet|to|towards)\b(?:\s+(?:load|wallet|mobile|number|no\.?|id|to))*\s*[:/#(-]?\s*(?:\+?977[- ]?)?(9[678]\d{8}|(?:9[678])?[X*#•]{2,8}-?\d{4})(?!\d)"""
    )
    private val WALLET = Regex("""(?i)\b(e-?sewa|khalti|ime ?pay|wallet)\b""")

    private val SOURCE = Regex("""(?i)\b(?:from|your|using|via|by)\s+(?:your\s+)?$""")

    fun walletRecipient(text: String, sender: String): String? {
        if (!WALLET.containsMatchIn(text) && !WALLET.containsMatchIn(sender)) return null
        return DESTINATION.findAll(text)
            .filterNot { SOURCE.containsMatchIn(text.substring(maxOf(0, it.range.first - 24), it.range.first)) }
            .map { it.groupValues[1] }.distinct().singleOrNull()
    }

    fun walletName(text: String): String? = WALLET.find(text)?.value

    // -- Channel --------------------------------------------------------------

    private val CHANNELS = listOf(
        Channel.ATM to Regex("(?i)\\batm\\b"),
        Channel.POS to Regex("(?i)\\bpos\\b"),
        Channel.QR to Regex("(?i)\\b(qr|fonepay)\\b"),
        Channel.INTERBANK to Regex("(?i)\\b(ips|connectips|nchl|interbank|ibft)\\b"),
        Channel.WALLET to Regex("(?i)\\b(esewa|e-sewa|khalti|ime ?pay|wallet)\\b"),
        Channel.ONLINE to Regex("(?i)\\b(online|e-?commerce|internet banking|e-?banking|mobile banking)\\b"),
    )

    fun channel(text: String): Channel? = CHANNELS.firstOrNull { it.second.containsMatchIn(text) }?.first
}
