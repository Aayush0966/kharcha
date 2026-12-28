package np.kharcha.smsparser

import android.app.Notification
import android.content.Context
import android.os.Process
import android.service.notification.StatusBarNotification
import np.kharcha.smsparser.core.BridgeMapper
import np.kharcha.smsparser.core.Gates
import np.kharcha.smsparser.core.IgnoreReason
import np.kharcha.smsparser.core.NotificationIntake
import np.kharcha.smsparser.core.NotificationObservation
import np.kharcha.smsparser.core.ParseOutcome
import np.kharcha.smsparser.core.RawNotification
import np.kharcha.smsparser.core.RawSms
import np.kharcha.smsparser.core.notificationSender
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * The one native path from an app notification to the ledger queue:
 * allowlist check -> copy of supported text fields -> NotificationIntake
 * (shared privacy gates + parser) -> sanitized map -> the same encrypted
 * queue SMS events use -> JavaScript. Eligible payment text is archived locally.
 */
internal object NotificationPipeline {
  /** One background thread keeps arrival order and keeps parsing off the main thread. */
  private val worker = Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "kharcha-notification") }
  private val lock = Any()

  /**
   * Main-thread check, before any notification content is touched: tracking
   * is on and the package is allowlisted and selected, or the user chose to
   * keep samples from other apps. Signer checks run on the worker (they ask
   * PackageManager).
   */
  fun shouldInspect(context: Context, sbn: StatusBarNotification): Boolean {
    val pkg = sbn.packageName ?: return false
    val store = NotificationSettingsStore(context)
    if (!store.trackingEnabled || pkg == context.packageName) return false
    val linked = pkg in store.selectedPackages && ProviderApps.entry(pkg) != null
    if (!linked && !SmsSettingsStore(context).collectSamples) return false
    // Only the user's own profile: a work-profile copy is a different, unpinned install.
    return sbn.user == Process.myUserHandle()
  }

  /** Copies the supported fields of an approved notification and parses them off the main thread. */
  fun submit(context: Context, sbn: StatusBarNotification, background: Boolean = false, removed: Boolean = false) {
    val raw = copy(sbn) ?: return
    if (removed && raw.text.isNullOrBlank() && raw.bigText.isNullOrBlank() && raw.textLines.isEmpty()) return
    val app = context.applicationContext
    // The recovery job already runs off-main. Finish sealing its alerts
    // before returning control to JobScheduler.
    if (background) process(app, raw, replay = true)
    else worker.execute { process(app, raw, replay = removed, removed = removed) }
  }

  /**
   * Reads only title, text, expanded text, inbox lines and sub text. Ongoing,
   * foreground-service, group-summary and conversation notifications return
   * null before any text is read. Pictures, actions, people and messages are
   * never touched.
   */
  private fun copy(sbn: StatusBarNotification): RawNotification? = try {
    val n = sbn.notification
    val flags = n?.flags ?: 0
    val skip = n == null || sbn.isOngoing ||
      flags and Notification.FLAG_GROUP_SUMMARY != 0 ||
      flags and Notification.FLAG_FOREGROUND_SERVICE != 0
    if (skip) {
      null
    } else {
      val x = n!!.extras
      val template = x?.getString(Notification.EXTRA_TEMPLATE)
      val messaging = template?.endsWith("MessagingStyle") == true || x?.containsKey(Notification.EXTRA_MESSAGES) == true
      if (x == null || messaging) {
        null
      } else {
        fun cs(key: String): String? = x.getCharSequence(key)?.toString()
        RawNotification(
          packageName = sbn.packageName,
          key = sbn.key ?: "",
          postedAt = sbn.postTime,
          whenMillis = n.`when`,
          title = cs(Notification.EXTRA_TITLE_BIG) ?: cs(Notification.EXTRA_TITLE),
          text = cs(Notification.EXTRA_TEXT),
          bigText = cs(Notification.EXTRA_BIG_TEXT),
          textLines = x.getCharSequenceArray(Notification.EXTRA_TEXT_LINES)?.mapNotNull { it?.toString() } ?: emptyList(),
          subText = cs(Notification.EXTRA_SUB_TEXT),
          category = n.category,
          ongoing = false,
          groupSummary = false,
          messagingStyle = false,
        )
      }
    }
  } catch (t: Throwable) {
    // Some apps put unparcelable extras in the bundle; never let that crash the listener.
    SmsPipeline.logFailure("notification-copy", t)
    null
  }

  fun process(context: Context, raw: RawNotification, attempt: Int = 0, replay: Boolean = false, removed: Boolean = false) {
    val now = System.currentTimeMillis()
    synchronized(lock) {
      val store = NotificationSettingsStore(context)
      try {
        // Re-checked here: tracking may have been switched off while this waited.
        if (!store.trackingEnabled) return
        if (raw.packageName !in store.selectedPackages) {
          // Removal often repeats a shortened text; one copy is enough for a sample.
          if (!removed && raw.category !in NotificationIntake.NEVER_FINANCIAL) {
            NotificationIntake.bodies(raw).forEach { sample(context, raw, it, IgnoreReason.SOURCE_NOT_APPROVED) }
          }
          return
        }
        // Removal often gives a shortened version of the same alert. Match
        // the posting first, before considering that text as a new candidate.
        val posting = SmsPipeline.fingerprinter.hmacHex("post\n${raw.packageName}\n${raw.key}\n${raw.postedAt}")
        if (removed && store.wasSeen(posting)) return
        var queued = 0
        var repeats = 0
        var unmatched = 0
        val intake = NotificationIntake(SmsPipeline.parser, SmsPipeline.fingerprinter) { pkg -> store.approvedProviderFor(pkg) }
        intake.onCandidate = candidate@{ body, obs, ignored ->
          if (!CaptureArchive.eligible("APP", body)) {
            sample(context, raw, body, ignored)
            return@candidate
          }
          val at = NotificationIntake.eventTime(raw)
          val id = CaptureArchive.id(raw.packageName, raw.key, at, body)
          val original = JSONObject().put("source", "notification").put("at", at)
            .put("sender", raw.packageName).put("postedAt", raw.postedAt)
            .put("body", body).put("reason", ignored?.wire)
          val added = CaptureArchive.save(context, id, original, obs?.let(::envelope))
          if (!added) repeats++ else if (obs != null) queued++ else unmatched++
        }
        val reason = intake.onNotification(raw) {}
        if (queued + repeats + unmatched > 0 && !store.wasSeen(posting)) store.markSeen(posting, now)
        if (replay && queued == 0 && unmatched == 0) return
        store.recordOutcome(
          when {
            queued > 0 -> NotificationSettingsStore.OUTCOME_PROCESSED
            unmatched > 0 -> NotificationSettingsStore.OUTCOME_UNSUPPORTED
            repeats > 0 -> NotificationSettingsStore.OUTCOME_DUPLICATE
            else -> outcomeFor(reason)
          },
          now,
        )
        if (queued > 0) {
          SmsPipeline.notifyPending()
          SmsPipeline.tellWidgets(context)
        }
        SmsPipeline.notifyListenerState()
      } catch (t: Throwable) {
        SmsPipeline.logFailure("notification", t)
        if (attempt < 3) {
          worker.schedule({ process(context, raw, attempt + 1, replay, removed) }, 2L shl attempt, java.util.concurrent.TimeUnit.SECONDS)
        } else {
          Recovery.failure(context)
          SmsPipeline.notifyListenerState()
        }
      }
    }
  }

  /** Kept only if the user switched samples on; never reaches the ledger. */
  private fun sample(context: Context, raw: RawNotification, body: String, reason: IgnoreReason?) {
    if (!SmsSettingsStore(context).collectSamples || !Gates.isSample("APP", body)) return
    val at = NotificationIntake.eventTime(raw)
    CaptureArchive.saveSample(context, CaptureArchive.id(raw.packageName, raw.key, at, body),
      JSONObject().put("source", "notification").put("at", at).put("sender", raw.packageName)
        .put("postedAt", raw.postedAt).put("body", body).put("reason", reason?.wire))
  }

  private fun envelope(obs: NotificationObservation) = JSONObject()
    .put("source", "notification").put("subscriptionId", JSONObject.NULL)
    .put("providerId", obs.providerId).put("packageName", obs.packageName)
    .put("sourceFingerprint", obs.sourceFingerprint)
    .put("event", JSONObject().apply { for ((k, v) in obs.event) put(k, v ?: JSONObject.NULL) })

  /**
   * Reads an archived notification again with this build's layouts. Null if it
   * still cannot be read or its app is no longer approved. The archive [id] is
   * a keyed hash of the same posting, so it stands in for the fingerprint.
   */
  fun reread(context: Context, id: String, record: JSONObject): JSONObject? {
    val pkg = record.getString("sender")
    val providerId = NotificationSettingsStore(context).approvedProviderFor(pkg) ?: return null
    val raw = RawSms(notificationSender(providerId), record.getString("body"), record.getLong("at"))
    val read = SmsPipeline.parser.parse(raw) as? ParseOutcome.Accepted ?: return null
    return envelope(NotificationObservation(providerId, pkg, id, BridgeMapper.toMap(read.event)))
  }

  private fun outcomeFor(reason: IgnoreReason?): String = when (reason) {
    IgnoreReason.SOURCE_NOT_APPROVED -> NotificationSettingsStore.OUTCOME_REJECTED
    IgnoreReason.REDACTED, IgnoreReason.EMPTY -> NotificationSettingsStore.OUTCOME_REDACTED
    IgnoreReason.AMBIGUOUS, IgnoreReason.UNSUPPORTED_CURRENCY -> NotificationSettingsStore.OUTCOME_UNSUPPORTED
    else -> NotificationSettingsStore.OUTCOME_IGNORED
  }

  /** Erase-all: switch off, unpin, forget repeats and counters. The shared queue is cleared by [SmsPipeline.reset]. */
  fun reset(context: Context) = synchronized(lock) {
    NotificationSettingsStore(context).clearAll()
  }
}
