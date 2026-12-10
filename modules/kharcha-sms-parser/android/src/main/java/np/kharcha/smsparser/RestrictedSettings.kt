package np.kharcha.smsparser

import android.app.AppOpsManager
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process

/**
 * Android 13+ "restricted settings": for an app installed from a file
 * (not a store or adb), Android greys out Notification access (and, on some
 * versions, SMS permissions) until the user taps "Allow restricted settings"
 * in App info. Reported so the app can say so instead of a generic "denied".
 */
internal object RestrictedSettings {
  private const val OP = "android:access_restricted_settings"

  /** "not_applicable" below Android 13; "unknown" if the platform will not say. */
  fun state(ctx: Context): String {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return "not_applicable"
    return try {
      val ops = ctx.getSystemService(AppOpsManager::class.java)
      when (ops.unsafeCheckOpNoThrow(OP, Process.myUid(), ctx.packageName)) {
        AppOpsManager.MODE_ERRORED, AppOpsManager.MODE_IGNORED -> "restricted"
        else -> "allowed"
      }
    } catch (_: Exception) {
      "unknown"
    }
  }

  /** True when the installed APK's manifest contains the notification listener service. */
  fun listenerDeclared(ctx: Context): Boolean = try {
    @Suppress("DEPRECATION")
    ctx.packageManager.getServiceInfo(
      ComponentName(ctx, KharchaNotificationListener::class.java),
      PackageManager.MATCH_DISABLED_COMPONENTS,
    )
    true
  } catch (_: PackageManager.NameNotFoundException) {
    false
  }
}
