package np.kharcha.smsparser

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import np.kharcha.smsparser.providers.Provider
import np.kharcha.smsparser.providers.ProviderApp
import np.kharcha.smsparser.providers.Providers

/**
 * Package identity checks for the provider allowlist. The allowlist itself is
 * the provider registry (parser-core); this only asks Android what is
 * installed and who signed it. Seeing these packages needs the `<queries>`
 * entries in the module AndroidManifest.xml (no QUERY_ALL_PACKAGES).
 */
internal object ProviderApps {
  fun all(): List<Pair<Provider, ProviderApp>> =
    Providers.REGISTRY.providers.flatMap { p -> p.apps.map { p to it } }

  fun entry(packageName: String): Pair<Provider, ProviderApp>? =
    Providers.REGISTRY.appFor(packageName)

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

  /** If the bank file lists certificates, one must match; otherwise only the signer pinned at first use counts. */
  fun matchesPublished(app: ProviderApp, current: Set<String>): Boolean =
    app.certificates.isEmpty() || current.any { it in app.certificates }
}
