package np.kharcha.smsparser.core

import java.text.Normalizer

object TextNormalizer {
    private const val DEVANAGARI_ZERO = '०'
    private val WHITESPACE = Regex("\\s+")
    // Devanagari rupee abbreviations. \b does not work next to Devanagari, so
    // these are matched on their own.
    private val NEPALI_RUPEE = Regex("(रु|रू)\\.?\\s*")
    private val LATIN_RUPEE = Regex("(?i)\\b(NPR|NRs|Rs)\\b\\.?\\s*")
    private val SLASH_DASH = Regex("(\\d)\\s*/-")

    /** Devanagari digits (०-९) to ASCII; everything else unchanged. */
    fun asciiDigits(input: String): String {
        val sb = StringBuilder(input.length)
        for (ch in input) {
            if (ch in DEVANAGARI_ZERO..(DEVANAGARI_ZERO + 9)) sb.append('0' + (ch - DEVANAGARI_ZERO)) else sb.append(ch)
        }
        return sb.toString()
    }

    /**
     * Canonical text for matching: NFKC, ASCII digits, single spaces, and every
     * NPR spelling (Rs, Rs., NRs, रु, रू) rewritten as "NPR ".
     */
    fun normalize(body: String): String {
        var s = Normalizer.normalize(body, Normalizer.Form.NFKC)
        s = asciiDigits(s)
        s = s.replace(WHITESPACE, " ").trim()
        s = s.replace(NEPALI_RUPEE, "NPR ")
        s = s.replace(LATIN_RUPEE, "NPR ")
        s = s.replace(SLASH_DASH, "$1")
        return s
    }

    /** Upper-case sender with only [A-Z0-9 _.-], at most 32 characters. */
    fun normalizeSender(sender: String): String =
        sender.trim().uppercase().filter { it.isLetterOrDigit() && it.code < 128 || it in " _.-" }.take(32)
}
