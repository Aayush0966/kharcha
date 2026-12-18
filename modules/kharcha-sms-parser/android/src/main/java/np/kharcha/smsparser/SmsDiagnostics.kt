package np.kharcha.smsparser

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager

/** A fixed-size snapshot, not a message history. Never accepts message data or errors. */
internal object SmsDiagnostics {
  enum class Live(val code: String) {
    CHECKING("checking"), QUEUED("queued"), NOT_APPROVED("source_not_approved"),
    FILTERED("filtered"), UNRECOGNIZED("unrecognized"), FAILED("failed"),
  }

  private fun prefs(context: Context) = context.getSharedPreferences("sms_diagnostics", Context.MODE_PRIVATE)

  fun live(context: Context, result: Live) {
    prefs(context).edit().putString("live", result.code)
      .putLong("liveAt", System.currentTimeMillis()).apply()
  }

  fun drain(context: Context, stored: Int, duplicate: Int, rejected: Int, failed: Boolean) {
    prefs(context).edit().putLong("drainAt", System.currentTimeMillis())
      .putInt("stored", stored.coerceAtLeast(0)).putInt("duplicate", duplicate.coerceAtLeast(0))
      .putInt("rejected", rejected.coerceAtLeast(0)).putBoolean("failed", failed).apply()
  }

  fun read(context: Context): Map<String, Any?> {
    val values = prefs(context).all
    val receiver = context.packageManager.getComponentEnabledSetting(ComponentName(context, SmsReceiver::class.java))
    return values + mapOf(
      "receiverEnabled" to (receiver == PackageManager.COMPONENT_ENABLED_STATE_ENABLED),
      "pending" to runCatching { PendingEventQueue.size(context) + CaptureArchive.count(context, "pending") }.getOrNull(),
    )
  }

  fun clear(context: Context) {
    prefs(context).edit().clear().apply()
  }
}
