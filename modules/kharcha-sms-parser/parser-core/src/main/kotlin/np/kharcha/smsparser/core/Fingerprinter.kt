package np.kharcha.smsparser.core

import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/**
 * Keyed one-way fingerprints used for de-duplication. With a per-install key
 * (on Android: a non-exportable HMAC key in the Android Keystore), a
 * fingerprint cannot be reversed or confirmed by guessing message text without
 * the key, and it is meaningless on any other device.
 */
fun interface Fingerprinter {
    fun hmacHex(input: String): String

    fun phoneFingerprint(number: String): String? {
        val digits = number.filter { it in '0'..'9' }
        val local = if (digits.length == 13) digits.removePrefix("977") else digits
        if (!Regex("""9[678]\d{8}""").matches(local)) return null
        return hmacHex("wallet-phone\n$local")
    }
}

/** Software HMAC. Used by JVM tests; production uses the Keystore-backed key. */
class SoftwareHmacFingerprinter(key: ByteArray) : Fingerprinter {
    private val spec = SecretKeySpec(key.copyOf(), "HmacSHA256")

    init {
        require(key.size >= 32) { "HMAC key must be at least 256 bits" }
    }

    override fun hmacHex(input: String): String {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(spec)
        return mac.doFinal(input.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
    }
}
