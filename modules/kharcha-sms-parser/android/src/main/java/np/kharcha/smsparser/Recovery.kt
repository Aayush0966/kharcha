package np.kharcha.smsparser

import android.Manifest
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Telephony.Sms
import np.kharcha.smsparser.core.TextNormalizer
import java.util.concurrent.Executors
import java.util.concurrent.Future

/** Independent from the explicit history importer and its pause/resume cursor. */
internal object Recovery {
  private const val JOB = 0x4B4841
  private const val MIN = 60_000L
  private const val DAY = 1440 * MIN
  private val worker = Executors.newSingleThreadExecutor { r -> Thread(r, "kharcha-recovery") }
  private fun prefs(ctx: Context) = ctx.getSharedPreferences("kharcha.recovery", Context.MODE_PRIVATE)
  private fun scheduler(ctx: Context) = checkNotNull(ctx.getSystemService(JobScheduler::class.java))
  private fun enabled(ctx: Context) = SmsSettingsStore(ctx).trackingEnabled || NotificationSettingsStore(ctx).trackingEnabled
  @Volatile private var generation = 0
  @Volatile private var scanning = false

  fun configure(context: Context, force: Boolean = false) {
    val ctx = context.applicationContext
    runCatching {
      val jobs = scheduler(ctx)
      if (!enabled(ctx)) {
        jobs.cancel(JOB)
      } else if (jobs.getPendingJob(JOB) == null) {
        val info = JobInfo.Builder(JOB, ComponentName(ctx, RecoveryJob::class.java))
          .setPeriodic(15 * MIN).setPersisted(true).build()
        check(jobs.schedule(info) == JobScheduler.RESULT_SUCCESS)
      }
    }.onFailure { SmsPipeline.logFailure("schedule", it) }
    if (enabled(ctx)) run(ctx, force)
    SmsPipeline.notifyListenerState()
  }

  @Synchronized
  fun dismiss(ctx: Context, at: Long) {
    val p = prefs(ctx)
    if (p.getLong("failure", 0) == at) p.edit().remove("failure").apply()
    SmsPipeline.notifyListenerState()
  }

  @Synchronized
  fun failure(ctx: Context) {
    prefs(ctx).edit().putLong("failure", System.currentTimeMillis()).apply()
    SmsPipeline.notifyListenerState()
  }

  fun run(ctx: Context, force: Boolean = false, done: () -> Unit = {}): Future<*> {
    val epoch = generation
    return worker.submit {
      try {
        if (epoch != generation || !enabled(ctx)) return@submit
        scanning = true
        SmsPipeline.notifyListenerState()
        runCatching { KharchaNotificationListener.refresh(ctx) }.onFailure { failure(ctx) }
        runCatching { rereadSetAside(ctx, epoch) }.onFailure { SmsPipeline.logFailure("reread", it) }
        if (SmsSettingsStore(ctx).trackingEnabled) scan(ctx, epoch, force)
        if (epoch == generation && !Thread.currentThread().isInterrupted) {
          prefs(ctx).edit().putBoolean("scanFailed", false).apply()
        }
      } catch (e: Exception) {
        if (epoch == generation && !Thread.currentThread().isInterrupted) {
          prefs(ctx).edit().putBoolean("scanFailed", true).apply()
          SmsPipeline.logFailure("catch-up", e)
        }
      } finally {
        scanning = false
        SmsPipeline.notifyPending()
        SmsPipeline.tellWidgets(ctx)
        SmsPipeline.notifyListenerState()
        done()
      }
    }
  }

  /** Once after each app update: a new version may know the wording of alerts an older one set aside. */
  private fun rereadSetAside(ctx: Context, epoch: Int) {
    val build = ctx.packageManager.getPackageInfo(ctx.packageName, 0).lastUpdateTime
    if (prefs(ctx).getLong("reread", 0) == build) return
    for ((id, record) in CaptureArchive.setAside(ctx)) {
      if (epoch != generation || Thread.currentThread().isInterrupted) return
      val envelope = if (record.getString("source") == "notification") NotificationPipeline.reread(ctx, id, record)
        else SmsPipeline.reread(ctx, record)
      if (envelope != null) CaptureArchive.release(ctx, id, record, envelope)
    }
    if (epoch == generation) prefs(ctx).edit().putLong("reread", build).apply()
  }

  private fun scan(ctx: Context, epoch: Int, force: Boolean) {
    val store = SmsSettingsStore(ctx)
    val allowed = store.allowedSenders
    if (allowed.isEmpty()) return
    for (permission in listOf(Manifest.permission.READ_SMS, Manifest.permission.RECEIVE_SMS)) {
      if (ctx.checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) throw SecurityException()
    }
    val p = prefs(ctx)
    val now = System.currentTimeMillis()
    val daily = force || p.getLong("lastScan", 0) > now || now - p.getLong("daily", 0) >= DAY || allowed != p.getStringSet("sources", emptySet())
    // Retain the full gap even if Android deferred the job for days. The overlap
    // also catches delayed provider writes and ties at a checkpoint timestamp.
    val last = p.getLong("checkpoint", now).coerceAtMost(now)
    val from = minOf(last - 30 * MIN, if (daily) now - DAY else now)
    fun stopped() = epoch != generation || Thread.currentThread().isInterrupted ||
      !store.trackingEnabled || allowed != store.allowedSenders
    val cursor = ctx.contentResolver.query(Sms.Inbox.CONTENT_URI, null,
      "date >= ? AND date <= ?", arrayOf(from.toString(), now.toString()), "date ASC, _id ASC")
      ?: error("Inbox unavailable")
    cursor.use {
      val address = it.getColumnIndexOrThrow("address")
      val text = it.getColumnIndexOrThrow("body")
      val date = it.getColumnIndexOrThrow("date")
      val sent = it.getColumnIndex("date_sent")
      val sim = it.getColumnIndex("sub_id")
      var count = 0
      while (it.moveToNext()) {
        if (stopped()) return
        val sender = it.getString(address) ?: continue
        if (TextNormalizer.normalizeSender(sender) !in allowed && !store.collectSamples) continue
        val body = it.getString(text) ?: continue
        val received = it.getLong(date)
        val at = if (sent >= 0 && it.getLong(sent) > 0) it.getLong(sent) else received
        val sub = if (sim >= 0 && !it.isNull(sim)) it.getInt(sim).takeIf { v -> v >= 0 } else null
        SmsPipeline.process(ctx, sender, body, at, sub, "recovery")
        if (++count % 50 == 0 && !stopped()) {
          p.edit().putLong("checkpoint", received).apply()
          SmsPipeline.notifyPending()
        }
      }
    }
    if (stopped()) return
    p.edit().putLong("checkpoint", now).putLong("lastScan", now).putStringSet("sources", allowed)
      .apply { if (daily) putLong("daily", now) }.apply()
  }

  fun health(ctx: Context): Map<String, Any> {
    // Reading health also repairs it: if the job was dropped (reboot,
    // battery manager), reschedule before deciding recovery has failed.
    if (enabled(ctx)) runCatching {
      val jobs = scheduler(ctx)
      if (jobs.getPendingJob(JOB) == null) {
        val info = JobInfo.Builder(JOB, ComponentName(ctx, RecoveryJob::class.java))
          .setPeriodic(15 * MIN).setPersisted(true).build()
        jobs.schedule(info)
      }
    }
    val p = prefs(ctx)
    val scheduled = runCatching { scheduler(ctx).getPendingJob(JOB) != null }.getOrDefault(false)
    return mapOf(
      "lastScan" to p.getLong("lastScan", 0), "scanning" to scanning,
      "failed" to (enabled(ctx) && (!scheduled || p.getBoolean("scanFailed", false))),
      "lastFailure" to p.getLong("failure", 0),
      "pending" to PendingEventQueue.size(ctx) + CaptureArchive.count(ctx, "pending"),
      "review" to CaptureArchive.count(ctx, "review"), "archived" to CaptureArchive.count(ctx, "saved"),
      "total" to CaptureArchive.total(ctx), "samples" to CaptureArchive.count(ctx, "sample"),
      "collectSamples" to SmsSettingsStore(ctx).collectSamples,
      "damaged" to CaptureArchive.count(ctx, "damaged"), "scheduled" to scheduled,
      "batteryOptimized" to (ctx.getSystemService(PowerManager::class.java)?.isIgnoringBatteryOptimizations(ctx.packageName) == false)
    )
  }

  fun reset(ctx: Context) {
    generation++
    runCatching { scheduler(ctx).cancel(JOB) }
    prefs(ctx).edit().clear().apply()
  }
}

class RecoveryJob : JobService() {
  private var job: Future<*>? = null
  private var current: JobParameters? = null

  override fun onStartJob(params: JobParameters): Boolean {
    current = params
    job = Recovery.run(applicationContext) {
      Handler(Looper.getMainLooper()).post {
        if (current === params) {
          current = null
          job = null
          jobFinished(params, false)
        }
      }
    }
    return true
  }

  override fun onStopJob(params: JobParameters): Boolean {
    current = null
    job?.cancel(true)
    job = null
    return true
  }
}
