package np.kharcha.smsparser

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import np.kharcha.smsparser.core.Fingerprinter
import java.security.KeyStore
import javax.crypto.KeyGenerator
import javax.crypto.Mac
import javax.crypto.SecretKey

/**
 * HMAC-SHA256 with a non-exportable key generated inside the Android Keystore.
 * The key material never enters app memory or JavaScript; uninstalling the app
 * destroys it, which makes every stored fingerprint meaningless.
 */
class KeystoreFingerprinter(private val alias: String = "kharcha.fingerprint.hmac.v1") : Fingerprinter {
  private val key: SecretKey by lazy { loadOrCreate() }

  private fun loadOrCreate(): SecretKey {
    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (keyStore.getKey(alias, null) as? SecretKey)?.let { return it }
    val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_HMAC_SHA256, "AndroidKeyStore")
    generator.init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_SIGN).build())
    return generator.generateKey()
  }

  override fun hmacHex(input: String): String {
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(key)
    return mac.doFinal(input.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
  }
}
