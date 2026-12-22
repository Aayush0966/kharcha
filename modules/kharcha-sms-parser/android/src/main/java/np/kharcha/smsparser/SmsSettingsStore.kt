package np.kharcha.smsparser

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager

/**
 * Native-side SMS settings that must be readable when JavaScript is not
 * running: whether tracking is on, and the history-import checkpoint.
 * Holds flags, dates and counts only; never message content.
 */
internal class SmsSettingsStore(context: Context) {
  private val app = context.applicationContext
  private val prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  val trackingEnabled: Boolean
    get() = prefs.getBoolean(KEY_TRACKING, false)

  /**
   * Turns live tracking on or off. The receiver component is enabled or
   * disabled with it, so a disabled app is not even woken for new messages.
   */
  fun setTrackingEnabled(enabled: Boolean) {
    check(prefs.edit().putBoolean(KEY_TRACKING, enabled).commit()) { "Could not save tracking state" }
    app.packageManager.setComponentEnabledSetting(
      ComponentName(app, SmsReceiver::class.java),
      if (enabled) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
      PackageManager.DONT_KILL_APP,
    )
  }

  /** The user agreed to keep payment messages from any sender or app as samples. Off by default. */
  val collectSamples: Boolean
    get() = prefs.getBoolean(KEY_SAMPLES, false)

  fun setCollectSamples(enabled: Boolean) {
    check(prefs.edit().putBoolean(KEY_SAMPLES, enabled).commit()) { "Could not save sample setting" }
  }

  /**
   * Normalized SMS sender IDs that belong to the user's own accounts (see
   * ProviderRegistry.allowedSmsSenders). A message from any other sender is
   * dropped before parsing. Empty until the app has synced its accounts.
   */
  val allowedSenders: Set<String>
    get() = prefs.getStringSet(KEY_ALLOWED_SENDERS, emptySet())?.toSet() ?: emptySet()

  fun setAllowedSenders(senders: Set<String>) {
    check(prefs.edit().putStringSet(KEY_ALLOWED_SENDERS, senders).commit()) { "Could not save allowed senders" }
  }

  fun readJob(): ImportJob? {
    if (!prefs.contains(JOB_STATE)) return null
    return ImportJob(
      fromMs = prefs.getLong(JOB_FROM, 0),
      toMs = prefs.getLong(JOB_TO, 0),
      cursorDate = prefs.getLong(JOB_CURSOR_DATE, 0),
      cursorId = prefs.getLong(JOB_CURSOR_ID, -1),
      total = prefs.getInt(JOB_TOTAL, 0),
      scanned = prefs.getInt(JOB_SCANNED, 0),
      accepted = prefs.getInt(JOB_ACCEPTED, 0),
      ignored = prefs.getInt(JOB_IGNORED, 0),
      state = prefs.getString(JOB_STATE, ImportJob.STATE_DONE) ?: ImportJob.STATE_DONE,
      failure = prefs.getString(JOB_FAILURE, null),
      startedAt = prefs.getLong(JOB_STARTED, 0),
      updatedAt = prefs.getLong(JOB_UPDATED, 0),
    )
  }

  /** `commit` (not `apply`): a checkpoint must be on disk before the next batch starts. */
  fun writeJob(j: ImportJob) {
    val saved = prefs.edit()
      .putLong(JOB_FROM, j.fromMs)
      .putLong(JOB_TO, j.toMs)
      .putLong(JOB_CURSOR_DATE, j.cursorDate)
      .putLong(JOB_CURSOR_ID, j.cursorId)
      .putInt(JOB_TOTAL, j.total)
      .putInt(JOB_SCANNED, j.scanned)
      .putInt(JOB_ACCEPTED, j.accepted)
      .putInt(JOB_IGNORED, j.ignored)
      .putString(JOB_STATE, j.state)
      .putString(JOB_FAILURE, j.failure)
      .putLong(JOB_STARTED, j.startedAt)
      .putLong(JOB_UPDATED, j.updatedAt)
      .commit()
    check(saved) { "Could not save import checkpoint" }
  }

  fun clearAll() {
    setTrackingEnabled(false)
    check(prefs.edit().clear().commit()) { "Could not clear import checkpoint" }
  }

  private companion object {
    const val PREFS = "kharcha.sms.v1"
    const val KEY_TRACKING = "tracking_enabled"
    const val KEY_SAMPLES = "collect_samples"
    const val KEY_ALLOWED_SENDERS = "allowed_senders"
    const val JOB_FROM = "job_from"
    const val JOB_TO = "job_to"
    const val JOB_CURSOR_DATE = "job_cursor_date"
    const val JOB_CURSOR_ID = "job_cursor_id"
    const val JOB_TOTAL = "job_total"
    const val JOB_SCANNED = "job_scanned"
    const val JOB_ACCEPTED = "job_accepted"
    const val JOB_IGNORED = "job_ignored"
    const val JOB_STATE = "job_state"
    const val JOB_FAILURE = "job_failure"
    const val JOB_STARTED = "job_started"
    const val JOB_UPDATED = "job_updated"
  }
}

/** History import checkpoint. The cursor is the last processed (date, _id) pair. */
internal data class ImportJob(
  val fromMs: Long,
  val toMs: Long,
  val cursorDate: Long,
  val cursorId: Long,
  val total: Int,
  val scanned: Int,
  val accepted: Int,
  val ignored: Int,
  val state: String,
  val failure: String?,
  val startedAt: Long,
  val updatedAt: Long,
) {
  fun toMap(running: Boolean): Map<String, Any?> = mapOf(
    // A job left "running" by a killed process is reported as interrupted.
    "state" to if (state == STATE_RUNNING && !running) STATE_INTERRUPTED else state,
    "fromMs" to fromMs.toDouble(),
    "toMs" to toMs.toDouble(),
    "total" to total,
    "scanned" to scanned,
    "accepted" to accepted,
    "ignored" to ignored,
    "failure" to failure,
    "startedAt" to startedAt.toDouble(),
    "updatedAt" to updatedAt.toDouble(),
  )

  companion object {
    const val STATE_RUNNING = "running"
    const val STATE_INTERRUPTED = "interrupted"
    const val STATE_CANCELLED = "cancelled"
    const val STATE_DONE = "done"
    const val STATE_FAILED = "failed"
  }
}
