package np.kharcha.smsparser

import android.Manifest
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.database.Cursor
import android.provider.Telephony
import android.util.Log
import np.kharcha.smsparser.core.IgnoreReason
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * User-started import of past messages from the inbox.
 *
 * - Runs on its own thread; the app stays usable.
 * - Walks the inbox in (date, _id) order and checkpoints the cursor every
 *   [BATCH] rows, so an interrupted import resumes where it stopped.
 * - Each message goes through [SmsPipeline]; only sanitized events are queued.
 * - Cancelling stops at the next row; events already queued are kept.
 * - Re-importing the same range is safe: the ledger skips exact replays.
 */
internal object InboxImporter {
  private const val BATCH = 50
  private const val DIAGNOSTIC_TAG = "KharchaSmsScan"

  private fun diagnosticsEnabled(context: Context): Boolean =
    (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
  private val executor = Executors.newSingleThreadExecutor { r -> Thread(r, "kharcha-sms-import") }
  private val running = AtomicBoolean(false)
  private val cancelRequested = AtomicBoolean(false)

  val isRunning: Boolean get() = running.get()

  fun state(context: Context): Map<String, Any?>? = SmsSettingsStore(context).readJob()?.toMap(running.get())

  /** Starts a new import over [fromMs, toMs]. Returns false if one is already running. */
  @Synchronized
  fun start(context: Context, fromMs: Long, toMs: Long): Boolean {
    require(fromMs in 0..toMs) { "bad range" }
    val now = System.currentTimeMillis()
    val job = ImportJob(
      fromMs = fromMs, toMs = toMs, cursorDate = fromMs, cursorId = -1, total = 0, scanned = 0, accepted = 0,
      ignored = 0, state = ImportJob.STATE_RUNNING, failure = null, startedAt = now, updatedAt = now,
    )
    return launch(context, job, fresh = true)
  }

  /** Continues an interrupted or cancelled import from its checkpoint. */
  @Synchronized
  fun resume(context: Context): Boolean {
    val job = SmsSettingsStore(context).readJob() ?: return false
    if (job.state == ImportJob.STATE_DONE) return false
    return launch(context, job.copy(state = ImportJob.STATE_RUNNING, failure = null), fresh = false)
  }

  fun cancel() = cancelRequested.set(true)

  /** Wait for the worker to stop before clearing its durable checkpoint. */
  @Synchronized
  fun reset(context: Context) {
    cancel()
    executor.submit {}.get()
    SmsPipeline.reset(context)
  }

  private fun launch(context: Context, job: ImportJob, fresh: Boolean): Boolean {
    if (context.checkSelfPermission(Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) {
      if (diagnosticsEnabled(context)) Log.i(DIAGNOSTIC_TAG, "start refused: read_sms_not_granted")
      throw IllegalStateException("READ_SMS is not granted")
    }
    if (!running.compareAndSet(false, true)) return false
    cancelRequested.set(false)
    val app = context.applicationContext
    val store = SmsSettingsStore(app)
    try {
      store.writeJob(job)
    } catch (e: Exception) {
      running.set(false)
      throw e
    }
    executor.execute {
      try {
        run(app, store, job, fresh)
      } finally {
        running.set(false)
        store.readJob()?.let { SmsPipeline.notifyProgress(it.toMap(false)) }
      }
    }
    return true
  }

  private fun run(context: Context, store: SmsSettingsStore, start: ImportJob, fresh: Boolean) {
    var job = start
    // Debug builds only. Record totals and enum reasons, never SMS content,
    // sender, amounts, account details, or per-message identifiers.
    val reasons = if (diagnosticsEnabled(context)) IntArray(IgnoreReason.entries.size) else null
    if (reasons != null) {
      Log.i(DIAGNOSTIC_TAG, "started fromMs=${job.fromMs} toMs=${job.toMs} resumed=${!fresh}")
    }
    try {
      val selection = "date <= ? AND (date > ? OR (date = ? AND _id > ?))"
      val args = arrayOf(job.toMs.toString(), job.cursorDate.toString(), job.cursorDate.toString(), job.cursorId.toString())
      if (fresh) {
        val total = query(context, arrayOf(Telephony.Sms._ID), selection, args)?.use { it.count }
        if (reasons != null) Log.i(DIAGNOSTIC_TAG, "inbox matches=${total ?: "count_unavailable"}")
        job = job.copy(total = total ?: 0)
        store.writeJob(job)
      }
      val cursor = query(context, PROJECTION_WITH_SIM, selection, args)
        ?: query(context, PROJECTION, selection, args)
        ?: query(context, REQUIRED_PROJECTION, selection, args)
        ?: throw IllegalStateException("inbox unavailable")
      cursor.use { c ->
        val iId = c.getColumnIndexOrThrow(Telephony.Sms._ID)
        val iAddress = c.getColumnIndexOrThrow(Telephony.Sms.ADDRESS)
        val iBody = c.getColumnIndexOrThrow(Telephony.Sms.BODY)
        val iDate = c.getColumnIndexOrThrow(Telephony.Sms.DATE)
        val iSent = c.getColumnIndex(Telephony.Sms.DATE_SENT)
        val iSub = c.getColumnIndex(SUB_ID)
        var sinceCheckpoint = 0
        while (c.moveToNext()) {
          if (cancelRequested.get()) {
            job = job.copy(state = ImportJob.STATE_CANCELLED, updatedAt = System.currentTimeMillis())
            store.writeJob(job)
            return
          }
          if (context.checkSelfPermission(Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) {
            throw SecurityException("READ_SMS is not granted")
          }
          val id = c.getLong(iId)
          val date = c.getLong(iDate)
          val sent = if (iSent >= 0) c.getLong(iSent) else 0L
          val sub = if (iSub >= 0 && !c.isNull(iSub)) c.getInt(iSub).takeIf { it >= 0 } else null
          // A failure here (e.g. the queue cannot be written) aborts the import
          // with the cursor still on the previous row, so resume retries this one.
          val result: IgnoreReason? = SmsPipeline.process(
            context,
            c.getString(iAddress) ?: "",
            c.getString(iBody) ?: "",
            if (sent > 0) sent else date,
            sub,
            "import",
          )
          if (result != null && reasons != null) reasons[result.ordinal]++
          job = job.copy(
            cursorDate = date,
            cursorId = id,
            scanned = job.scanned + 1,
            accepted = job.accepted + if (result == null) 1 else 0,
            ignored = job.ignored + if (result == null) 0 else 1,
          )
          if (++sinceCheckpoint >= BATCH) {
            sinceCheckpoint = 0
            job = job.copy(updatedAt = System.currentTimeMillis())
            store.writeJob(job)
            SmsPipeline.notifyProgress(job.toMap(true))
            SmsPipeline.notifyPending()
          }
        }
      }
      job = job.copy(state = ImportJob.STATE_DONE, updatedAt = System.currentTimeMillis())
      store.writeJob(job)
    } catch (e: SecurityException) {
      // Permission revoked mid-import: stop, keep the checkpoint for a later resume.
      job = job.copy(state = ImportJob.STATE_FAILED, failure = "permission", updatedAt = System.currentTimeMillis())
      store.writeJob(job)
    } catch (t: Throwable) {
      SmsPipeline.logFailure("import", t)
      job = job.copy(state = ImportJob.STATE_FAILED, failure = "error", updatedAt = System.currentTimeMillis())
      store.writeJob(job)
    } finally {
      if (reasons != null) {
        val skipped = IgnoreReason.entries.filter { reasons[it.ordinal] > 0 }
          .joinToString(",") { "${it.wire}:${reasons[it.ordinal]}" }
        Log.i(
          DIAGNOSTIC_TAG,
          "finished state=${job.state} failure=${job.failure ?: "none"} total=${job.total} " +
            "checked=${job.scanned} queued=${job.accepted} skipped=${job.ignored} " +
            "skipReasonsThisRun=${skipped.ifEmpty { "none" }}",
        )
      }
      SmsPipeline.notifyPending()
    }
  }

  private fun query(context: Context, projection: Array<String>, selection: String, args: Array<String>): Cursor? =
    try {
      context.contentResolver.query(
        Telephony.Sms.Inbox.CONTENT_URI,
        projection,
        selection,
        args,
        "${Telephony.Sms.DATE} ASC, ${Telephony.Sms._ID} ASC",
      )
    } catch (e: IllegalArgumentException) {
      // Some OEM providers lack optional columns (sub_id); the caller retries without them.
      null
    }

  private const val SUB_ID = "sub_id"
  private val REQUIRED_PROJECTION = arrayOf(
    Telephony.Sms._ID, Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE,
  )
  private val PROJECTION = REQUIRED_PROJECTION + Telephony.Sms.DATE_SENT
  private val PROJECTION_WITH_SIM = PROJECTION + SUB_ID
}
