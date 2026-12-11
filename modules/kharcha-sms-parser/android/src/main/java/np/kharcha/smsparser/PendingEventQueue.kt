package np.kharcha.smsparser

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Durable queue of SANITIZED events waiting for the JavaScript ledger.
 *
 * Only the bridge map produced by `SmsIntake` (plus source and SIM hint) is
 * written; raw messages never are. Each event is one file in no-backup
 * storage, encrypted with AES-256-GCM under a non-exportable Android Keystore
 * key. File names are a monotonically increasing sequence, so draining in name
 * order preserves arrival order. JavaScript deletes an event only after the
 * ledger has stored it (ack), and the ledger ignores exact replays, so a crash
 * between the two never loses or double-counts money.
 */
internal object PendingEventQueue {
  private const val KEY_ALIAS = "kharcha.queue.aes.v1"
  private const val DIR = "sms-queue"
  private const val SUFFIX = ".evt"
  private val lock = Any()
  private var lastSeq: Long? = null

  private fun dir(context: Context): File =
    File(context.applicationContext.noBackupFilesDir, DIR).apply { mkdirs() }

  private fun key(): SecretKey {
    val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (ks.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
    val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
    gen.init(
      KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setKeySize(256)
        .build(),
    )
    return gen.generateKey()
  }

  /** Resume after the newest pending event, even after a clock change or restart. */
  private fun nextSeq(directory: File): Long {
    val last = lastSeq ?: (directory.listFiles() ?: error("queue directory unavailable"))
      .mapNotNull { it.name.takeIf { name -> name.endsWith(SUFFIX) }?.removeSuffix(SUFFIX)?.toLongOrNull() }
      .maxOrNull() ?: 0L
    return Math.addExact(last, 1L).also { lastSeq = it }
  }

  fun enqueue(context: Context, json: String) {
    synchronized(lock) {
      val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key()) }
      val sealed = cipher.doFinal(json.toByteArray(Charsets.UTF_8))
      val iv = cipher.iv
      val directory = dir(context)
      val name = nextSeq(directory).toString().padStart(19, '0')
      val tmp = File(directory, "$name.tmp")
      tmp.outputStream().use { out ->
        out.write(iv.size)
        out.write(iv)
        out.write(sealed)
        out.fd.sync()
      }
      if (!tmp.renameTo(File(directory, name + SUFFIX))) {
        tmp.delete()
        throw IllegalStateException("queue write failed")
      }
    }
  }

  /** Oldest first. Decryption errors stop the drain without deleting money records. */
  fun peek(context: Context, limit: Int): List<Pair<String, String>> {
    synchronized(lock) {
      val files = dir(context).listFiles { f -> f.name.endsWith(SUFFIX) }?.sortedBy { it.name } ?: return emptyList()
      val out = ArrayList<Pair<String, String>>()
      for (f in files) {
        if (out.size >= limit) break
        val bytes = f.readBytes()
        val ivLen = bytes.firstOrNull()?.toInt() ?: 0
        if (ivLen != 12 || bytes.size <= 1 + ivLen + 16) error("invalid queue record")
        val iv = bytes.copyOfRange(1, 1 + ivLen)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply {
          init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, iv))
        }
        val json = String(cipher.doFinal(bytes, 1 + ivLen, bytes.size - 1 - ivLen), Charsets.UTF_8)
        out += f.name.removeSuffix(SUFFIX) to json
      }
      return out
    }
  }

  fun ack(context: Context, ids: List<String>) {
    synchronized(lock) {
      val d = dir(context)
      for (id in ids) {
        if (id.all { it.isDigit() }) File(d, id + SUFFIX).delete()
      }
    }
  }

  fun size(context: Context): Int =
    synchronized(lock) { dir(context).listFiles { f -> f.name.endsWith(SUFFIX) }?.size ?: 0 }

  fun clear(context: Context) {
    synchronized(lock) { check(dir(context).deleteRecursively()) { "Could not clear SMS queue" } }
  }
}
