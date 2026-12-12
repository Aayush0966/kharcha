package np.kharcha.smsparser

import android.app.Notification
import android.content.Context
import android.os.Process
import android.service.notification.StatusBarNotification
import np.kharcha.smsparser.core.IgnoreReason
import np.kharcha.smsparser.core.NotificationIntake
import np.kharcha.smsparser.core.RawNotification
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * The one native path from an app notification to the ledger queue:
 * allowlist check -> copy of supported text fields -> NotificationIntake
 * (shared privacy gates + parser) -> sanitized map -> the same encrypted
 * queue SMS events use -> JavaScript. The text exists only inside [process].
 */
internal object NotificationPipeline {
  /** One background thread keeps arrival order and keeps parsing off the main thread. */
  private val worker = Executors.newSingleThreadExecutor { r -> Thread(r, "kharcha-notification") }
  private val lock = Any()

  /**
   * Main-thread check, before any notification content is touched: tracking
   * is on and the package is allowlisted and selected. Signer checks run on
   * the worker (they ask PackageManager).
   */
  fun shouldInspect(context: Context, sbn: StatusBarNotification): Boolean {
    val pkg = sbn.packageName ?: return false
    val store = NotificationSettingsStore(context)
    if (!store.trackingEnabled || pkg !in store.selectedPackages) return false
    if (ProviderApps.entry(pkg) == null) return false
    // Only the user's own profile: a work-profile copy is a different, unpinned install.
    return sbn.user == Process.myUserHandle()
  }

  /** Copies the supported fields of an approved notification and parses them off the main thread. */
  fun submit(context: Context, sbn: StatusBarNotification) {
    val raw = copy(sbn) ?: return
    val app = context.applicationContext
    worker.execute { process(app, raw) }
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

  fun process(context: Context, raw: RawNotification) {
    val now = System.currentTimeMillis()
    synchronized(lock) {
      val store = NotificationSettingsStore(context)
      try {
        // Re-checked here: tracking may have been switched off while this waited.
        if (!store.trackingEnabled) return
        var queued = 0
        var repeats = 0
        val intake = NotificationIntake(SmsPipeline.parser, SmsPipeline.fingerprinter) { pkg -> store.approvedProviderFor(pkg) }
        val reason = intake.onNotification(raw) { obs ->
          if (store.wasSeen(obs.sourceFingerprint)) {
            repeats++
          } else {
            val envelope = JSONObject()
              .put("source", "notification")
              .put("subscriptionId", JSONObject.NULL)
              .put("providerId", obs.providerId)
              .put("packageName", obs.packageName)
              .put("sourceFingerprint", obs.sourceFingerprint)
              .put("event", JSONObject().apply { for ((k, v) in obs.event) put(k, v ?: JSONObject.NULL) })
            PendingEventQueue.enqueue(context, envelope.toString())
            // Marked only after the write: a crash in between re-queues it, and the ledger skips the replay.
            store.markSeen(obs.sourceFingerprint, now)
            queued++
          }
        }
        store.recordOutcome(
          when {
            queued > 0 -> NotificationSettingsStore.OUTCOME_PROCESSED
            repeats > 0 -> NotificationSettingsStore.OUTCOME_DUPLICATE
            else -> outcomeFor(reason)
          },
          now,
        )
        if (queued > 0) SmsPipeline.notifyPending()
        SmsPipeline.notifyListenerState()
      } catch (t: Throwable) {
        SmsPipeline.logFailure("notification", t)
      }
    }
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
