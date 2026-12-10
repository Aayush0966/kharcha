package np.kharcha.smsparser.core

enum class AmountRole { TRANSACTION, BALANCE, FEE }

data class FoundAmount(val minor: Long, val currency: String, val role: AmountRole, val start: Int)

/**
 * Finds currency-anchored amounts and labels each as the transaction amount,
 * a balance, or a fee, from the words just before it in the same clause.
 * A bare number without a currency is never treated as money.
 */
object AmountExtractor {
    private const val CURRENCIES = "NPR|USD|INR|EUR|GBP|AUD|IRS"
    private const val NUMBER = "(\\d[\\d,]*(?:\\.\\d+)?)"
    private val PREFIX = Regex("\\b($CURRENCIES)\\s*[:.]?\\s*$NUMBER")
    private val SUFFIX = Regex("$NUMBER\\s*($CURRENCIES)\\b")
    private val DOLLAR = Regex("\\$\\s*$NUMBER")

    private val BALANCE_WORDS = Regex(
        "(?i)(\\bbal\\b|\\bbalance\\b|\\bavl\\b|\\bavail|\\bavailable\\b|\\bclosing\\b|ब्यालेन्स|मौज्दात|बाँकी|बाकी)"
    )
    private val FEE_WORDS = Regex("(?i)(\\bfees?\\b|\\bcharges?\\b|\\bcommission\\b|शुल्क)")
    private val CLAUSE_BREAK = Regex("[.;,!?\\n।](\\s|$)")

    /** Parses "1,00,000.50" into 10000050. Null for malformed or >2 decimals. */
    fun toMinor(text: String): Long? {
        if (text.startsWith(",") || text.contains(",,") || text.endsWith(",") || text.contains(",.")) return null
        val clean = text.replace(",", "")
        val parts = clean.split('.')
        if (parts.size > 2) return null
        val whole = parts[0]
        val frac = if (parts.size == 2) parts[1] else ""
        if (whole.isEmpty() || whole.length > 13 || frac.length > 2) return null
        if (!whole.all { it.isDigit() } || !frac.all { it.isDigit() }) return null
        val value = whole.toLong() * 100 + frac.padEnd(2, '0').ifEmpty { "0" }.toLong()
        return if (value > 0) value else null
    }

    private fun roleAt(text: String, start: Int): AmountRole {
        val windowStart = maxOf(0, start - 30)
        var window = text.substring(windowStart, start)
        val lastBreak = CLAUSE_BREAK.findAll(window).lastOrNull()
        if (lastBreak != null) window = window.substring(lastBreak.range.last + 1)
        return when {
            BALANCE_WORDS.containsMatchIn(window) -> AmountRole.BALANCE
            FEE_WORDS.containsMatchIn(window) -> AmountRole.FEE
            else -> AmountRole.TRANSACTION
        }
    }

    fun extract(normalized: String): List<FoundAmount> {
        val found = mutableListOf<FoundAmount>()
        val taken = mutableListOf<IntRange>()
        fun add(range: IntRange, currency: String, number: String) {
            if (taken.any { it.first <= range.last && range.first <= it.last }) return
            val minor = toMinor(number.trimEnd(',')) ?: return
            taken += range
            found += FoundAmount(minor, currency.uppercase(), roleAt(normalized, range.first), range.first)
        }
        PREFIX.findAll(normalized).forEach { add(it.range, it.groupValues[1], it.groupValues[2]) }
        SUFFIX.findAll(normalized).forEach { add(it.range, it.groupValues[2], it.groupValues[1]) }
        DOLLAR.findAll(normalized).forEach { add(it.range, "USD", it.groupValues[1]) }
        return found.sortedBy { it.start }
    }
}
