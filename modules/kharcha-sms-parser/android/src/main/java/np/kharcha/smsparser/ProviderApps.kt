package np.kharcha.smsparser

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import np.kharcha.smsparser.providers.NotificationApp
import np.kharcha.smsparser.providers.PackageIdentity
import np.kharcha.smsparser.providers.ProviderProfile
import np.kharcha.smsparser.providers.Providers

/**
 * Package identity checks for the provider allowlist. The allowlist itself is
 * the provider registry (parser-core); this only asks Android what is
 * installed and who signed it. Seeing these packages needs the `<queries>`
 * entries in the module AndroidManifest.xml (no QUERY_ALL_PACKAGES).
 */
internal object ProviderApps {
  fun all(): List<Pair<ProviderProfile, NotificationApp>> =
    Providers.REGISTRY.providers.flatMap { p -> p.notificationApps.map { p to it } }

  fun entry(packageName: String): Pair<ProviderProfile, NotificationApp>? =
    Providers.REGISTRY.notificationAppFor(packageName)

  /**
   * Upper-case hex SHA-256 of the package's signing certificates (including
   * its rotation history on API 28+), or null if it is not installed or not
   * visible. Never reads anything else about the app.
   */
  fun signerDigests(context: Context, packageName: String): Set<String>? = try {
    val pm = context.packageManager
    if (Build.VERSION.SDK_INT >= 28) {
      val info = pm.getPackageInfo(packageName, PackageManager.GET_SIGNING_CERTIFICATES).signingInfo
      val sigs = when {
        info == null -> null
        info.hasMultipleSigners() -> info.apkContentsSigners
        else -> info.signingCertificateHistory
      }
      sigs?.map { NotificationSettingsStore.sha256Hex(it.toByteArray()) }?.toSet()?.takeIf { it.isNotEmpty() }
    } else {
      @Suppress("DEPRECATION")
      val sigs = pm.getPackageInfo(packageName, PackageManager.GET_SIGNATURES).signatures
      sigs?.map { NotificationSettingsStore.sha256Hex(it.toByteArray()) }?.toSet()?.takeIf { it.isNotEmpty() }
    }
  } catch (e: PackageManager.NameNotFoundException) {
    null
  }

  /** A SIGNATURE_PINNED app must carry a published certificate; STORE_LISTED apps rely on the user's pin. */
  fun matchesPublished(app: NotificationApp, current: Set<String>): Boolean =
    app.identity != PackageIdentity.SIGNATURE_PINNED || current.any { it in app.signingCertSha256 }
}
