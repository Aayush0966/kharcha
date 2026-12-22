package np.kharcha.smsparser

import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.service.notification.NotificationListenerService
import java.security.MessageDigest

/**
 * Native-side notification-tracking settings, readable when JavaScript is not
 * running: the switch, the apps the user selected, the signer pinned for each
 * selected app, a short-lived set of keyed source fingerprints for repeat
 * detection, and outcome counters. Never any notification text.
 */
internal class NotificationSettingsStore(context: Context) {
  private val app = context.applicationContext
  private val prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

  val trackingEnabled: Boolean
    get() = prefs.getBoolean(KEY_TRACKING, false)

  /**
   * Packages whose notifications may be inspected: derived by [syncProviders]
   * from the providers of the user's accounts, never chosen per app.
   */
  val selectedPackages: Set<String>
    get() = prefs.getStringSet(KEY_SELECTED, emptySet())?.toSet() ?: emptySet()

  /** Provider ids of the user's accounts, as last synced from the app. */
  val allowedProviders: Set<String>
    get() = prefs.getStringSet(KEY_ALLOWED_PROVIDERS, emptySet())?.toSet() ?: emptySet()

  /**
   * Re-derives [selectedPackages]: every registry app of an allowed provider
   * that is installed with a qualifying signer is selected (pinning its signer
   * on first selection); every other app is deselected and unpinned. An app
   * already selected keeps its original pin, so a signer change stays rejected.
   */
  fun syncProviders(providerIds: Set<String>) {
    check(prefs.edit().putStringSet(KEY_ALLOWED_PROVIDERS, providerIds).commit()) { "Could not save account providers" }
    val selected = selectedPackages
    for ((provider, entry) in ProviderApps.all()) {
      val want = provider.id in providerIds
      if (want && entry.packageName !in selected) setSelected(entry.packageName, true)
      if (!want && entry.packageName in selected) setSelected(entry.packageName, false)
    }
  }

  /**
   * Turns the listener component on or off with the switch. Android only binds
   * it after the user also grants notification access in system settings;
   * while the component is disabled Android does not bind it at all.
   */
  fun setTrackingEnabled(enabled: Boolean) {
    check(prefs.edit().putBoolean(KEY_TRACKING, enabled).commit()) { "Could not save notification tracking state" }
    val component = ComponentName(app, KharchaNotificationListener::class.java)
    app.packageManager.setComponentEnabledSetting(
      component,
      if (enabled) PackageManager.COMPONENT_ENABLED_STATE_ENABLED else PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
      PackageManager.DONT_KILL_APP,
    )
    if (enabled && isAccessGranted(app) && !KharchaNotificationListener.connected) {
      reconnectListener()
    }
  }

  /**
   * Forces Android to bind the listener again when access is granted and
   * tracking is on but the listener is not connected.
   *
   * A plain requestRebind is silently ignored when the listener was never
   * bound in this boot, or after an app update / OEM battery kill unbound
   * it (seen on HyperOS: switch on, access granted, "Listener not
   * connected", Reconnect did nothing). Cycling the component disabled ->
   * enabled makes the system re-evaluate its enabled listeners, the same
   * thing toggling Kharcha in Notification access settings does, without
   * revoking the user's access grant. No-op while already connected, so a
   * working listener is never disturbed.
   */
  fun reconnectListener() {
    if (!trackingEnabled || KharchaNotificationListener.connected || !isAccessGranted(app)) return
    val component = ComponentName(app, KharchaNotificationListener::class.java)
    runCatching {
      app.packageManager.setComponentEnabledSetting(
        component, PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP,
      )
      app.packageManager.setComponentEnabledSetting(
        component, PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP,
      )
      NotificationListenerService.requestRebind(component)
    }
  }

  /**
   * Selects or deselects one allowlisted app (only through [syncProviders]). Selecting pins the signing
   * certificate seen now (and, for SIGNATURE_PINNED apps, requires it to be a
   * published one). Returns false if the app is not installed or its signer
   * does not qualify.
   */
  private fun setSelected(packageName: String, selected: Boolean): Boolean {
    val entry = ProviderApps.entry(packageName) ?: throw IllegalArgumentException("Not a supported app")
    val edit = prefs.edit()
    val next = selectedPackages.toMutableSet()
    if (selected) {
      val signers = ProviderApps.signerDigests(app, packageName) ?: return false
      if (!ProviderApps.matchesPublished(entry.second, signers)) return false
      next += packageName
      edit.putStringSet(pinKey(packageName), signers)
    } else {
      next -= packageName
      edit.remove(pinKey(packageName))
    }
    check(edit.putStringSet(KEY_SELECTED, next).commit()) { "Could not save app selection" }
    return true
  }

  fun pinnedSigners(packageName: String): Set<String> = prefs.getStringSet(pinKey(packageName), emptySet())?.toSet() ?: emptySet()

  /**
   * The provider id for a package whose notifications may be parsed right
   * now: tracking on, allowlisted, the provider of one of the user's accounts, installed, and signed
   * by the pinned certificate. Anything else returns null.
   */
  fun approvedProviderFor(packageName: String): String? {
    if (!trackingEnabled || packageName !in selectedPackages) return null
    val entry = ProviderApps.entry(packageName) ?: return null
    if (entry.first.id !in allowedProviders) return null
    val current = ProviderApps.signerDigests(app, packageName) ?: return null
    val pinned = pinnedSigners(packageName)
    if (pinned.isEmpty() || current.none { it in pinned }) return null
    if (!ProviderApps.matchesPublished(entry.second, current)) return null
    return entry.first.id
  }

  // -- Repeat detection ------------------------------------------------------

  /** True if this keyed source fingerprint was queued within [SEEN_TTL_MS]. */
  fun wasSeen(fingerprint: String): Boolean = seen().containsKey(fingerprint)

  fun markSeen(fingerprint: String, now: Long) {
    val kept = seen().filterValues { now - it < SEEN_TTL_MS }.toList().sortedByDescending { it.second }.take(SEEN_MAX - 1)
    val out = (kept + (fingerprint to now)).map { "${it.first}@${it.second}" }.toSet()
    prefs.edit().putStringSet(KEY_SEEN, out).apply()
  }

  private fun seen(): Map<String, Long> =
    (prefs.getStringSet(KEY_SEEN, emptySet()) ?: emptySet()).mapNotNull { e ->
      val at = e.indexOf('@')
      if (at <= 0) null else e.substring(0, at) to (e.substring(at + 1).toLongOrNull() ?: return@mapNotNull null)
    }.toMap()

  // -- Status ----------------------------------------------------------------

  fun recordOutcome(outcome: String, now: Long) {
    val edit = prefs.edit()
      .putString(KEY_LAST_OUTCOME, outcome)
      .putLong(KEY_LAST_OUTCOME_AT, now)
      .putInt(countKey(outcome), prefs.getInt(countKey(outcome), 0) + 1)
    if (outcome == OUTCOME_PROCESSED) edit.putLong(KEY_LAST_PROCESSED_AT, now)
    edit.apply()
  }

  fun markConnection(connected: Boolean, now: Long) {
    prefs.edit().putLong(if (connected) KEY_CONNECTED_AT else KEY_DISCONNECTED_AT, now).apply()
  }

  fun status(): Map<String, Any?> {
    val selected = selectedPackages
    val allowed = allowedProviders
    return mapOf(
      "supported" to true,
      "listenerDeclared" to RestrictedSettings.listenerDeclared(app),
      "restrictedSettings" to RestrictedSettings.state(app),
      "accessGranted" to isAccessGranted(app),
      "listenerConnected" to KharchaNotificationListener.connected,
      "trackingEnabled" to trackingEnabled,
      "lastProcessedAt" to prefs.longOrNull(KEY_LAST_PROCESSED_AT),
      "lastOutcome" to prefs.getString(KEY_LAST_OUTCOME, null),
      "lastOutcomeAt" to prefs.longOrNull(KEY_LAST_OUTCOME_AT),
      "lastConnectedAt" to prefs.longOrNull(KEY_CONNECTED_AT),
      "lastDisconnectedAt" to prefs.longOrNull(KEY_DISCONNECTED_AT),
      "counts" to OUTCOMES.associateWith { prefs.getInt(countKey(it), 0) },
      "apps" to ProviderApps.all().map { (provider, entry) ->
        val signers = ProviderApps.signerDigests(app, entry.packageName)
        val pinned = pinnedSigners(entry.packageName)
        mapOf(
          "providerId" to provider.id,
          "displayName" to provider.displayName,
          "packageName" to entry.packageName,
          "identity" to entry.identity.wire,
          "installed" to (signers != null),
          "selected" to (entry.packageName in selected),
          // The user has an account with this provider.
          "allowed" to (provider.id in allowed),
          // Null when not selected (nothing pinned yet).
          "signerMatches" to if (pinned.isEmpty() || signers == null) null else signers.any { it in pinned },
          "formatVerified" to provider.notificationTemplates.isNotEmpty(),
        )
      },
    )
  }

  fun clearAll() {
    setTrackingEnabled(false)
    check(prefs.edit().clear().commit()) { "Could not clear notification settings" }
  }

  private fun android.content.SharedPreferences.longOrNull(key: String): Double? =
    if (contains(key)) getLong(key, 0).toDouble() else null

  companion object {
    private const val PREFS = "kharcha.notif.v1"
    private const val KEY_TRACKING = "tracking_enabled"
    private const val KEY_SELECTED = "selected_packages"
    private const val KEY_ALLOWED_PROVIDERS = "allowed_providers"
    private const val KEY_SEEN = "seen_sources"
    private const val KEY_LAST_OUTCOME = "last_outcome"
    private const val KEY_LAST_OUTCOME_AT = "last_outcome_at"
    private const val KEY_LAST_PROCESSED_AT = "last_processed_at"
    private const val KEY_CONNECTED_AT = "connected_at"
    private const val KEY_DISCONNECTED_AT = "disconnected_at"
    private const val SEEN_TTL_MS = 3L * 86_400_000L
    private const val SEEN_MAX = 300

    const val OUTCOME_PROCESSED = "processed"
    const val OUTCOME_DUPLICATE = "duplicate"
    const val OUTCOME_IGNORED = "ignored"
    const val OUTCOME_UNSUPPORTED = "unsupported_format"
    const val OUTCOME_REDACTED = "redacted"
    const val OUTCOME_REJECTED = "rejected_source"
    val OUTCOMES = listOf(OUTCOME_PROCESSED, OUTCOME_DUPLICATE, OUTCOME_IGNORED, OUTCOME_UNSUPPORTED, OUTCOME_REDACTED, OUTCOME_REJECTED)

    private fun pinKey(packageName: String) = "pin:$packageName"
    private fun countKey(outcome: String) = "count:$outcome"

    /** Whether the user granted Kharcha notification access in Android settings. */
    fun isAccessGranted(context: Context): Boolean {
      val component = ComponentName(context, KharchaNotificationListener::class.java)
      if (Build.VERSION.SDK_INT >= 27) {
        return context.getSystemService(NotificationManager::class.java)?.isNotificationListenerAccessGranted(component) == true
      }
      val flat = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners") ?: return false
      return flat.split(':').any { ComponentName.unflattenFromString(it) == component }
    }

    fun sha256Hex(bytes: ByteArray): String =
      MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02X".format(it) }
  }
}
