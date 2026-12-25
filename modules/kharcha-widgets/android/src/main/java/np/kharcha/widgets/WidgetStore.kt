package np.kharcha.widgets

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * What the widgets show, kept as one encrypted file outside backups. The
 * ledger itself is never opened here: the app writes the finished words, and
 * a Keystore key that cannot leave the phone protects them.
 */
internal object WidgetStore {
  private const val KEY = "kharcha.widgets.v1"
  private const val PENDING = "pending"

  private fun file(ctx: Context) = File(ctx.noBackupFilesDir, "widgets.bin")
  private fun prefs(ctx: Context) = ctx.getSharedPreferences("kharcha.widgets", Context.MODE_PRIVATE)
  private fun keys() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

  private fun newKey(): SecretKey = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
    init(
      KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build(),
    )
    generateKey()
  }

  @Synchronized
  fun save(ctx: Context, snapshot: String) {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, keys().getKey(KEY, null) as? SecretKey ?: newKey())
    val sealed = cipher.iv + cipher.doFinal(snapshot.toByteArray())
    val next = File(ctx.noBackupFilesDir, "widgets.tmp")
    next.writeBytes(sealed)
    check(next.renameTo(file(ctx))) { "Could not store the widgets" }
    setPending(ctx, 0)
  }

  /** Null when nothing was saved, or it cannot be read; the widgets then ask to open the app. */
  @Synchronized
  fun read(ctx: Context): JSONObject? = runCatching {
    val sealed = file(ctx).takeIf { it.exists() }?.readBytes() ?: return null
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, keys().getKey(KEY, null) as SecretKey, GCMParameterSpec(128, sealed, 0, 12))
    JSONObject(String(cipher.doFinal(sealed, 12, sealed.size - 12), Charsets.UTF_8))
  }.getOrNull()

  @Synchronized
  fun clear(ctx: Context) {
    file(ctx).delete()
    prefs(ctx).edit().clear().apply()
    runCatching { keys().deleteEntry(KEY) }
  }

  /** Alerts captured since the app was last open. A count only. */
  fun pending(ctx: Context): Int = prefs(ctx).getInt(PENDING, 0)
  fun setPending(ctx: Context, count: Int) = prefs(ctx).edit().putInt(PENDING, count).apply()
}
