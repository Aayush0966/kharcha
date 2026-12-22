package np.kharcha.smsparser

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import np.kharcha.smsparser.core.Gates
import np.kharcha.smsparser.core.IgnoreReason
import np.kharcha.smsparser.core.TextNormalizer
import np.kharcha.smsparser.providers.Providers
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * The sealed source and its ledger delivery state commit together. Acknowledging
 * an event never removes its evidence. Only the sanitized envelope is drained.
 * The index contains opaque ids and state, never text, amounts or sender IDs.
 */
internal object CaptureArchive {
  private const val KEY = "kharcha.capture.v1"
  private var helper: Store? = null
  private var cachedKey: SecretKey? = null
  /** Bounds the extra samples; alerts of the user's own accounts are never dropped. */
  private const val MAX_SAMPLES = 5000

  private class Store(context: Context) : SQLiteOpenHelper(
    context.applicationContext, File(context.noBackupFilesDir, "capture.db").absolutePath, null, 1
  ) {
    override fun onCreate(db: SQLiteDatabase) {
      db.execSQL("CREATE TABLE captures(id TEXT PRIMARY KEY, state TEXT NOT NULL, payload BLOB NOT NULL)")
      db.execSQL("CREATE INDEX capture_state ON captures(state)")
    }
    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = error("Unsupported archive version")
  }

  private fun db(ctx: Context) = (helper ?: Store(ctx).also { helper = it }).writableDatabase

  private fun key(): SecretKey {
    cachedKey?.let { return it }
    val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    val secret = ks.getKey(KEY, null) as? SecretKey ?: run {
      check(!ks.containsAlias(KEY))
      val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
      gen.init(KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build())
      gen.generateKey()
    }
    cachedKey = secret
    return secret
  }

  private fun seal(id: String, data: JSONObject): ByteArray {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, key())
    check(cipher.iv.size == 12)
    cipher.updateAAD(id.toByteArray())
    return cipher.iv + cipher.doFinal(data.toString().toByteArray())
  }

  private fun open(id: String, bytes: ByteArray): JSONObject {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes, 0, 12))
    cipher.updateAAD(id.toByteArray())
    return JSONObject(String(cipher.doFinal(bytes, 12, bytes.size - 12), Charsets.UTF_8))
  }

  fun eligible(sender: String, body: String): Boolean {
    if (Gates.isPersonalSender(TextNormalizer.normalizeSender(sender))) return false
    val normalized = TextNormalizer.normalize(body)
    return when (Gates.check(normalized)) {
      null -> true
      IgnoreReason.NOT_FINANCIAL -> Gates.mentionsMoney(normalized)
      else -> false
    }
  }

  fun id(channel: String, sender: String, at: Long, text: String) =
    SmsPipeline.fingerprinter.hmacHex("capture-v1\n$channel\n$sender\n$at\n$text")

  @Synchronized
  fun save(ctx: Context, id: String, source: JSONObject, envelope: JSONObject?, manual: Boolean = false): Boolean {
    val db = db(ctx)
    val old = db.rawQuery("SELECT state FROM captures WHERE id=?", arrayOf(id)).use {
      if (it.moveToFirst()) it.getString(0) else null
    }
    // Automatic checks never reopen a rejected or manually reviewed record.
    // A deliberate inbox rescan can re-parse with a newer parser.
    // A sample becomes a real alert once its bank or wallet is added.
    if (old != null && old != "sample" && (!manual || envelope == null || old == "pending")) return false
    val data = source.put("version", 1).put("envelope", envelope)
    val values = ContentValues().apply {
      put("state", if (envelope == null) "review" else "pending")
      put("payload", seal(id, data))
    }
    if (old == null) {
      values.put("id", id)
      db.insertOrThrow("captures", null, values)
    } else {
      check(db.update("captures", values, "id=?", arrayOf(id)) == 1)
    }
    return true
  }

  /**
   * Keeps an alert only so the parser can be improved: it never reaches the
   * ledger or Review. Off unless the user switched it on. True if it was new.
   */
  @Synchronized
  fun saveSample(ctx: Context, id: String, source: JSONObject): Boolean {
    val db = db(ctx)
    if (db.rawQuery("SELECT 1 FROM captures WHERE id=?", arrayOf(id)).use { it.moveToFirst() }) return false
    db.insertOrThrow("captures", null, ContentValues().apply {
      put("id", id)
      put("state", "sample")
      put("payload", seal(id, source.put("version", 1)))
    })
    db.execSQL("DELETE FROM captures WHERE state='sample' AND rowid NOT IN " +
      "(SELECT rowid FROM captures WHERE state='sample' ORDER BY rowid DESC LIMIT $MAX_SAMPLES)")
    return true
  }

  @Synchronized
  fun total(ctx: Context): Int =
    db(ctx).rawQuery("SELECT COUNT(*) FROM captures", null).use { it.moveToFirst(); it.getInt(0) }

  @Synchronized
  fun peek(ctx: Context, limit: Int): List<Pair<String,String>> {
    if (limit <= 0) return emptyList()
    val db = db(ctx)
    val rows = mutableListOf<Pair<String,String>>()
    val broken = mutableListOf<String>()
    db.rawQuery("SELECT id,payload FROM captures WHERE state='pending' ORDER BY rowid", null).use { cursor ->
      while (rows.size < limit && cursor.moveToNext()) {
        val id = cursor.getString(0)
        try {
          val data = open(id, cursor.getBlob(1))
          rows.add("a$id" to data.getJSONObject("envelope").toString())
        } catch (bad: Exception) {
          // Preserve corrupt rows without blocking subsequent deliveries.
          // Other errors (e.g. unavailable Keystore) require a retry.
          if (bad !is javax.crypto.AEADBadTagException && bad !is org.json.JSONException) throw bad
          broken.add(id)
        }
      }
    }
    for (id in broken) db.execSQL("UPDATE captures SET state='damaged' WHERE id=?", arrayOf(id))
    if (broken.isNotEmpty()) SmsPipeline.notifyListenerState()
    return rows
  }

  @Synchronized
  fun ack(ctx: Context, ids: List<String>) {
    if (ids.isEmpty()) return
    val db = db(ctx)
    db.beginTransaction()
    try {
      for (id in ids) {
        val state = if (id.startsWith("!")) "review" else "saved"
        db.execSQL("UPDATE captures SET state=? WHERE id=? AND state='pending'", arrayOf(state, id.removePrefix("!").removePrefix("a")))
      }
      db.setTransactionSuccessful()
    } finally { db.endTransaction() }
  }

  @Synchronized
  fun count(ctx: Context, state: String): Int =
    db(ctx).rawQuery("SELECT COUNT(*) FROM captures WHERE state=?", arrayOf(state)).use { it.moveToFirst(); it.getInt(0) }

  /** Set-aside alerts as (id, decrypted record), oldest first. Damaged rows are skipped. */
  @Synchronized
  fun setAside(ctx: Context): List<Pair<String, JSONObject>> {
    val rows = mutableListOf<Pair<String, JSONObject>>()
    db(ctx).rawQuery("SELECT id,payload FROM captures WHERE state='review' ORDER BY rowid", null).use {
      while (it.moveToNext()) {
        val id = it.getString(0)
        try {
          rows.add(id to open(id, it.getBlob(1)))
        } catch (bad: Exception) {
          if (bad !is javax.crypto.AEADBadTagException && bad !is org.json.JSONException) throw bad
        }
      }
    }
    return rows
  }

  /** Queues a set-aside alert that can now be read. Does nothing if the user reviewed it meanwhile. */
  @Synchronized
  fun release(ctx: Context, id: String, record: JSONObject, envelope: JSONObject) {
    val values = ContentValues().apply {
      put("state", "pending")
      put("payload", seal(id, record.put("envelope", envelope)))
    }
    db(ctx).update("captures", values, "id=? AND state='review'", arrayOf(id))
  }

  @Synchronized
  fun nextReview(ctx: Context): Map<String, Any>? =
    db(ctx).rawQuery("SELECT id,payload FROM captures WHERE state='review' ORDER BY rowid LIMIT 1", null).use {
      if (!it.moveToFirst()) return@use null
      val id = it.getString(0)
      val record = open(id, it.getBlob(1))
      val sender = record.getString("sender")
      val provider = ProviderApps.entry(sender)?.first ?: Providers.REGISTRY.providerForSender(sender)
      mapOf("id" to id, "at" to record.getLong("at"), "source" to (provider?.displayName ?: sender), "body" to record.getString("body"))
    }

  @Synchronized
  fun reviewed(ctx: Context, id: String) {
    db(ctx).execSQL("UPDATE captures SET state='reviewed' WHERE id=? AND state='review'", arrayOf(id))
  }

  /**
   * Decrypts every archived capture for a user-initiated export. The caller
   * shares the result only after an explicit sensitive-data warning; nothing
   * here leaves the device on its own. Damaged rows are listed by id and
   * state without payload so the export stays complete and honest.
   */
  @Synchronized
  fun exportAll(ctx: Context): String {
    val captures = JSONArray()
    db(ctx).rawQuery("SELECT id,state,payload FROM captures ORDER BY rowid", null).use { cursor ->
      while (cursor.moveToNext()) {
        val id = cursor.getString(0)
        val entry = JSONObject().put("id", id).put("state", cursor.getString(1))
        try {
          val record = open(id, cursor.getBlob(2))
          for (key in record.keys()) entry.put(key, record.get(key))
        } catch (bad: Exception) {
          if (bad !is javax.crypto.AEADBadTagException && bad !is org.json.JSONException) throw bad
          entry.put("damaged", true)
        }
        captures.put(entry)
      }
    }
    return JSONObject()
      .put("format", "kharcha-raw-captures")
      .put("version", 1)
      .put("exportedAt", System.currentTimeMillis())
      .put("count", captures.length())
      .put("captures", captures)
      .toString()
  }

  @Synchronized
  fun erase(ctx: Context) {
    helper?.close()
    helper = null
    cachedKey = null
    val file = File(ctx.noBackupFilesDir, "capture.db")
    if (file.exists()) check(SQLiteDatabase.deleteDatabase(file))
    KeyStore.getInstance("AndroidKeyStore").apply { load(null); deleteEntry(KEY) }
  }
}
