package np.kharcha.smsparser.core

import org.json.JSONObject
import java.io.File

data class FixtureCase(
    val id: String,
    val sender: String,
    val receivedAt: Long,
    val body: String,
    val sensitive: List<String>,
    val expect: JSONObject,
)

object Fixtures {
    val dir: File = File(System.getProperty("kharcha.fixturesDir") ?: "../../../fixtures/sms")
    val file: File get() = File(dir, "synthetic-v1.json")
    val golden: File get() = File(dir, "synthetic-v1.golden.json")

    private val root by lazy { JSONObject(file.readText()) }

    val key: ByteArray by lazy {
        root.getString("fingerprintKeyHex").chunked(2).map { it.toInt(16).toByte() }.toByteArray()
    }

    val cases: List<FixtureCase> by lazy {
        val arr = root.getJSONArray("cases")
        (0 until arr.length()).map { i ->
            val c = arr.getJSONObject(i)
            val sens = c.getJSONArray("sensitive")
            FixtureCase(
                id = c.getString("id"),
                sender = c.getString("sender"),
                receivedAt = c.getLong("receivedAt"),
                body = c.getString("body"),
                sensitive = (0 until sens.length()).map { sens.getString(it) },
                expect = c.getJSONObject("expect"),
            )
        }
    }

    fun parser() = SmsParser(fingerprinter = SoftwareHmacFingerprinter(key))
}

/** Deterministic JSON (insertion-ordered keys) so the golden file diffs cleanly. */
object CanonicalJson {
    fun write(value: Any?, indent: String = ""): String = when (value) {
        null -> "null"
        is String -> quote(value)
        is Number, is Boolean -> value.toString()
        is Map<*, *> -> if (value.isEmpty()) "{}" else value.entries.joinToString(
            ",\n", "{\n", "\n$indent}"
        ) { (k, v) -> "$indent  ${quote(k.toString())}: ${write(v, "$indent  ")}" }
        is List<*> -> if (value.isEmpty()) "[]" else value.joinToString(
            ",\n", "[\n", "\n$indent]"
        ) { "$indent  ${write(it, "$indent  ")}" }
        else -> error("unsupported ${value::class}")
    }

    private fun quote(s: String): String {
        val sb = StringBuilder("\"")
        for (ch in s) {
            when {
                ch == '"' -> sb.append("\\\"")
                ch == '\\' -> sb.append("\\\\")
                ch == '\n' -> sb.append("\\n")
                ch < ' ' -> sb.append("\\u%04x".format(ch.code))
                else -> sb.append(ch)
            }
        }
        return sb.append('"').toString()
    }
}
