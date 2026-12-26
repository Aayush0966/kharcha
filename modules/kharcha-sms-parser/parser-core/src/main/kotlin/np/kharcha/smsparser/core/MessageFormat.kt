package np.kharcha.smsparser.core

/** A named part of a message layout: the {placeholder} in banks/<id>.json. */
enum class Field { AMOUNT, ACCOUNT, PAYEE, PHONE, REFERENCE, REMARKS, FEE, BALANCE }

/**
 * One bank's exact message layout, generated from banks/<id>.json. It is
 * tried only for that bank's own senders, after every privacy gate, and
 * before the generic keyword templates.
 *
 * What the layout does not name is not read, so a contributor decides exactly
 * which parts of a message reach the app.
 */
class MessageFormat(
    /** "<bank>.<format>", recorded with every transaction it reads. */
    val id: String,
    val kind: EventKind,
    val direction: Direction,
    /** Null: read from the wording. */
    val channel: Channel?,
    private val fields: List<Field>,
    pattern: String,
) {
    private val regex = Regex(pattern, RegexOption.IGNORE_CASE)

    /** The named parts of a normalized message, or null if the layout does not match. */
    fun read(normalized: String): Map<Field, String>? {
        if (normalized.length > MAX_LENGTH) return null
        val match = regex.find(normalized) ?: return null
        return fields.mapIndexed { i, field -> field to match.groupValues[i + 1].trim() }.toMap()
    }

    private companion object {
        /** Longer than any payment alert; bounds the matching work. */
        const val MAX_LENGTH = 600
    }
}
