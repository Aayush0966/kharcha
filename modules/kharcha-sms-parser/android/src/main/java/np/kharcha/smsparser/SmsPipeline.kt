package np.kharcha.smsparser

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.util.Log
import np.kharcha.smsparser.core.Gates
import np.kharcha.smsparser.core.IgnoreReason
import np.kharcha.smsparser.core.SmsIntake
import np.kharcha.smsparser.core.SmsParser
import np.kharcha.smsparser.core.SmsRejectStage
import np.kharcha.smsparser.core.TextNormalizer
import np.kharcha.smsparser.providers.Providers
import org.json.JSONObject
import java.util.concurrent.CopyOnWriteArraySet

/**
 * The one native path from a raw message to the ledger queue:
 * raw message -> sender allowlist (the user's accounts) -> SmsIntake (privacy gates + parser) -> sanitized map ->
 * encrypted queue -> JavaScript. Used by the live receiver and the inbox
 * importer alike. Only the encrypted source archive retains payment text.
 */
internal object SmsPipeline {
  const val TAG = "KharchaSms"

  private val intakeLock = Any()

  fun setTracking(context: Context, enabled: Boolean) = synchronized(intakeLock) {
    if (enabled && context.checkSelfPermission(Manifest.permission.RECEIVE_SMS) != PackageManager.PERMISSION_GRANTED) {
      throw SecurityException("RECEIVE_SMS is not granted")
    }
    SmsSettingsStore(context).setTrackingEnabled(enabled)
  }

  fun reset(context: Context) = synchronized(intakeLock) {
    SmsSettingsStore(context).clearAll()
    Recovery.reset(context)
    CaptureArchive.erase(context)
    PendingEventQueue.clear(context)
  }

  /** Shared with [NotificationPipeline]: one parser, one keyed fingerprinter for both sources. */
  internal val fingerprinter: KeystoreFingerprinter by lazy { KeystoreFingerprinter() }

  internal val parser: SmsParser by lazy {
    SmsParser(fingerprinter, Providers.REGISTRY::formatsFor)
  }

  private val pendingListeners = CopyOnWriteArraySet<() -> Unit>()
  private val progressListeners = CopyOnWriteArraySet<(Map<String, Any?>) -> Unit>()
  private val listenerStateListeners = CopyOnWriteArraySet<() -> Unit>()

  fun addPendingListener(l: () -> Unit) = pendingListeners.add(l)
  fun removePendingListener(l: () -> Unit) = pendingListeners.remove(l)
  fun addProgressListener(l: (Map<String, Any?>) -> Unit) = progressListeners.add(l)
  fun removeProgressListener(l: (Map<String, Any?>) -> Unit) = progressListeners.remove(l)

  fun addListenerStateListener(l: () -> Unit) = listenerStateListeners.add(l)
  fun removeListenerStateListener(l: () -> Unit) = listenerStateListeners.remove(l)

  fun notifyPending() = pendingListeners.forEach { runCatching(it) }

  /** Tells the home screen widgets how many alerts wait for the app. A count, sent inside this app only. */
  fun tellWidgets(context: Context) {
    runCatching {
      context.sendBroadcast(
        Intent("np.kharcha.widgets.PENDING").setPackage(context.packageName).putExtra("count", CaptureArchive.count(context, "pending")),
      )
    }
  }

  fun notifyListenerState() = listenerStateListeners.forEach { runCatching(it) }
  fun notifyProgress(p: Map<String, Any?>) = progressListeners.forEach { l -> runCatching { l(p) } }

  /**
   * Parses one message and queues the sanitized event. Returns null when an
   * event was queued, otherwise the ignore reason (never any message text).
   *
   * @param sentAt the sender's timestamp. The live receiver and the inbox
   *   (`date_sent`) report the same value for one message, which lets the
   *   ledger recognise a re-imported message as a replay.
   */
  fun process(
    context: Context,
    sender: String,
    body: String,
    sentAt: Long,
    subscriptionId: Int?,
    source: String,
  ): IgnoreReason? = synchronized(intakeLock) {
    if ((source == "live" || source == "recovery") && (
      !SmsSettingsStore(context).trackingEnabled ||
        context.checkSelfPermission(Manifest.permission.RECEIVE_SMS) != PackageManager.PERMISSION_GRANTED
      )) return@synchronized IgnoreReason.NOT_ELIGIBLE
    if (source != "live" &&
      context.checkSelfPermission(Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED
    ) throw SecurityException("READ_SMS is not granted")
    // Only senders of the user's own accounts: anything else is dropped unparsed and
    // leaves no trace, unless the user chose to keep samples.
    if (TextNormalizer.normalizeSender(sender) !in SmsSettingsStore(context).allowedSenders) {
      sample(context, source, sender, body, sentAt, IgnoreReason.SOURCE_NOT_APPROVED)
      return@synchronized IgnoreReason.SOURCE_NOT_APPROVED
    }
    var queued: Map<String, Any?>? = null
    val debugScan = source == "import" && (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
    val providerId = Providers.REGISTRY.providerForSender(sender)?.id
    var stage: SmsRejectStage? = null
    val diagnose: ((SmsRejectStage) -> Unit)? = if (debugScan) ({ stage = it }) else null
    val reason = SmsIntake(parser) { queued = it }.onMessage(sender, body, sentAt, diagnose)
    if (debugScan && stage != null) {
      Log.i("KharchaSmsScan", "parser provider=${providerId ?: "unknown"} outcome=${reason?.wire} stage=${stage?.name}")
    }
    if (!CaptureArchive.eligible(sender, body)) {
      sample(context, source, sender, body, sentAt, reason)
      return@synchronized reason ?: IgnoreReason.NOT_ELIGIBLE
    }
    val id = CaptureArchive.id("sms", TextNormalizer.normalizeSender(sender), sentAt, body)
    val original = JSONObject().put("source", source).put("sender", sender).put("body", body)
      .put("at", sentAt).put("subscriptionId", subscriptionId).put("provider", providerId)
    val event = queued
    if (event == null) {
      CaptureArchive.save(context, id, original.put("reason", reason?.wire), null)
      return@synchronized reason
    }
    CaptureArchive.save(context, id, original, envelope(source, subscriptionId, providerId, event), manual = source == "import")
    null
  }

  private fun sample(context: Context, source: String, sender: String, body: String, sentAt: Long, reason: IgnoreReason?) {
    if (!SmsSettingsStore(context).collectSamples || !Gates.isSample(sender, body)) return
    val id = CaptureArchive.id("sms", TextNormalizer.normalizeSender(sender), sentAt, body)
    CaptureArchive.saveSample(context, id, JSONObject().put("source", source).put("sender", sender).put("body", body)
      .put("at", sentAt).put("reason", reason?.wire))
  }

  private fun envelope(source: String, subscriptionId: Int?, providerId: String?, event: Map<String, Any?>) = JSONObject()
    .put("source", if (source == "recovery") "import" else source)
    .put("subscriptionId", subscriptionId ?: JSONObject.NULL)
    .put("providerId", providerId ?: JSONObject.NULL)
    .put("event", JSONObject().apply { for ((k, v) in event) put(k, v ?: JSONObject.NULL) })

  /** Reads an archived SMS again with this build's layouts. Null if it still cannot be read or its account is gone. */
  fun reread(context: Context, record: JSONObject): JSONObject? {
    val sender = record.getString("sender")
    if (TextNormalizer.normalizeSender(sender) !in SmsSettingsStore(context).allowedSenders) return null
    var event: Map<String, Any?>? = null
    SmsIntake(parser) { event = it }.onMessage(sender, record.getString("body"), record.getLong("at"))
    val subscriptionId = if (record.has("subscriptionId")) record.getInt("subscriptionId") else null
    return event?.let { envelope(record.getString("source"), subscriptionId, Providers.REGISTRY.providerForSender(sender)?.id, it) }
  }

  /** Logs a failure class only; message content and fields never reach logcat. */
  fun logFailure(where: String, t: Throwable) {
    Log.w(TAG, "$where failed: ${t.javaClass.simpleName}")
  }
}
