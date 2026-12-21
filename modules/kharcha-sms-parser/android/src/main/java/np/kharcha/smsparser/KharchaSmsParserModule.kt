package np.kharcha.smsparser

import android.Manifest
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.telephony.SubscriptionManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import np.kharcha.smsparser.core.PARSER_VERSION
import np.kharcha.smsparser.core.SCHEMA_VERSION
import np.kharcha.smsparser.providers.Providers

/**
 * Bridge surface (Phase 3, notifications in Phase 3.5).
 *
 * nextCaptureReview exposes one unmatched alert on explicit request, and
 * exportRawCaptures decrypts the whole archive only for the user's own
 * warned, user-initiated share. Nothing is sent anywhere by the app.
 * Raw messages and notifications are read and parsed only
 * natively ([SmsReceiver], [InboxImporter] -> [SmsPipeline];
 * [KharchaNotificationListener] -> [NotificationPipeline]); JavaScript
 * receives sanitized events from the one encrypted queue, in batches, and
 * acknowledges them once stored.
 *
 * Runtime permission prompts are shown from JavaScript (PermissionsAndroid);
 * this module does not display permission prompts and never reads contacts
 * or sends SMS. Kharcha never becomes the default SMS app.
 */
class KharchaSmsParserModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw IllegalStateException("No React context")

  private val onPending: () -> Unit = { sendEvent(EVENT_PENDING, mapOf<String, Any?>()) }
  private val onProgress: (Map<String, Any?>) -> Unit = { sendEvent(EVENT_PROGRESS, it) }
  private val onListenerState: () -> Unit = { sendEvent(EVENT_LISTENER_STATE, mapOf<String, Any?>()) }

  override fun definition() = ModuleDefinition {
    Name("KharchaSmsParser")

    Events(EVENT_PENDING, EVENT_PROGRESS, EVENT_LISTENER_STATE)

    OnCreate {
      // Self-heal after reboot, app update or Xiaomi/HyperOS killing the
      // process: reschedule recovery and ask Android to rebind the
      // notification listener instead of waiting for a manual reconnect.
      runCatching { Recovery.configure(context) }
      SmsPipeline.addPendingListener(onPending)
      SmsPipeline.addProgressListener(onProgress)
      SmsPipeline.addListenerStateListener(onListenerState)
    }

    OnDestroy {
      SmsPipeline.removePendingListener(onPending)
      SmsPipeline.removeProgressListener(onProgress)
      SmsPipeline.removeListenerStateListener(onListenerState)
    }

    Function("getParserInfo") {
      val registry = Providers.REGISTRY
      mapOf(
        "parserVersion" to PARSER_VERSION,
        "schemaVersion" to SCHEMA_VERSION,
        "smsIntakeEnabled" to true,
        "templates" to registry.templateRegistry.all.map {
          mapOf("id" to it.id, "version" to it.version, "institutionId" to it.institutionId, "verified" to it.verified)
        },
        "providers" to registry.describe(),
      )
    }

    // Reports status only. Never requests a permission and never reads SMS.
    Function("getSmsPermissionStatus") {
      val ctx = appContext.reactContext
      if (ctx == null) {
        mapOf("readSmsDeclared" to false, "receiveSmsDeclared" to false, "readSmsGranted" to false, "receiveSmsGranted" to false, "restrictedSettings" to "unknown")
      } else {
        val declared = declaredPermissions(ctx)
        mapOf(
          "readSmsDeclared" to declared.contains(Manifest.permission.READ_SMS),
          "receiveSmsDeclared" to declared.contains(Manifest.permission.RECEIVE_SMS),
          "readSmsGranted" to (ctx.checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED),
          "receiveSmsGranted" to (ctx.checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED),
          "restrictedSettings" to RestrictedSettings.state(ctx),
        )
      }
    }

    Function("isTrackingEnabled") {
      SmsSettingsStore(context).trackingEnabled
    }

    /** Off stops new ingestion only; nothing already recorded is deleted. */
    AsyncFunction("setTrackingEnabled") { enabled: Boolean ->
      SmsPipeline.setTracking(context, enabled)
      Recovery.configure(context)
      enabled
    }

    AsyncFunction("startInboxImport") { fromMs: Double, toMs: Double ->
      InboxImporter.start(context, fromMs.toLong(), toMs.toLong())
    }

    AsyncFunction("resumeInboxImport") {
      InboxImporter.resume(context)
    }

    AsyncFunction("cancelInboxImport") {
      InboxImporter.cancel()
      true
    }

    AsyncFunction("getImportState") {
      InboxImporter.state(context)
    }

    /** Up to [limit] queued events, oldest first, as { id, json }. Not removed until acknowledged. */
    AsyncFunction("drainPendingEvents") { limit: Int ->
      val batch = limit.coerceIn(1, MAX_BATCH)
      val old = runCatching { PendingEventQueue.peek(context, batch) }.getOrElse {
        // A damaged legacy file must not keep new payments out of the ledger.
        Recovery.failure(context)
        emptyList()
      }
      val current = CaptureArchive.peek(context, batch - old.size)
      (old + current).map { (id, json) -> mapOf("id" to id, "json" to json) }
    }

    AsyncFunction("ackPendingEvents") { ids: List<String> ->
      CaptureArchive.ack(context, ids.filter { it.startsWith("a") || it.startsWith("!a") })
      PendingEventQueue.ack(context, ids.filter { it.all(Char::isDigit) })
      SmsPipeline.notifyListenerState()
      true
    }

    AsyncFunction("pendingEventCount") {
      PendingEventQueue.size(context) + CaptureArchive.count(context, "pending")
    }

    AsyncFunction("captureHealth") { Recovery.health(context) }
    AsyncFunction("nextCaptureReview") { CaptureArchive.nextReview(context) }
    AsyncFunction("exportRawCaptures") { CaptureArchive.exportAll(context) }
    AsyncFunction("resolveCapture") { id: String -> CaptureArchive.reviewed(context, id); SmsPipeline.notifyListenerState() }
    AsyncFunction("dismissCaptureWarning") { at: Double -> Recovery.dismiss(context, at.toLong()) }
    AsyncFunction("recoverNow") { Recovery.configure(context, true) }

    AsyncFunction("getSmsDiagnostics") {
      SmsDiagnostics.read(context)
    }

    AsyncFunction("recordSmsDrain") { stored: Int, duplicate: Int, rejected: Int, failed: Boolean ->
      SmsDiagnostics.drain(context, stored, duplicate, rejected, failed)
    }

    AsyncFunction("clearSmsDiagnostics") {
      SmsDiagnostics.clear(context)
    }

    /** Erase-all: stops SMS and notification tracking and import, clears the queue, checkpoint, selections and pins. */
    AsyncFunction("resetSmsState") {
      NotificationPipeline.reset(context)
      InboxImporter.reset(context)
      SmsDiagnostics.clear(context)
      true
    }

    AsyncFunction("fingerprintPhone") { number: String ->
      SmsPipeline.fingerprinter.phoneFingerprint(number)
    }

    /** Active slot, carrier and optional last four digits. Full numbers never cross the bridge. */
    AsyncFunction("getSimSuggestions") {
      val ctx = context
      if (ctx.checkSelfPermission(Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED) {
        return@AsyncFunction emptyList<Map<String, Any?>>()
      }
      val manager = ctx.getSystemService(SubscriptionManager::class.java)
        ?: return@AsyncFunction emptyList<Map<String, Any?>>()
      val canReadNumber = Build.VERSION.SDK_INT >= 26 &&
        ctx.checkSelfPermission(Manifest.permission.READ_PHONE_NUMBERS) == PackageManager.PERMISSION_GRANTED
      @Suppress("DEPRECATION")
      val subscriptions = try {
        manager.activeSubscriptionInfoList.orEmpty()
      } catch (_: SecurityException) {
        emptyList()
      } catch (_: UnsupportedOperationException) {
        emptyList()
      }
      subscriptions.mapNotNull { info ->
        if (info.simSlotIndex !in 0..1 || !SubscriptionManager.isValidSubscriptionId(info.subscriptionId)) {
          return@mapNotNull null
        }
        @Suppress("DEPRECATION")
        val digits = if (!canReadNumber) null else runCatching {
          val number = if (Build.VERSION.SDK_INT >= 33) manager.getPhoneNumber(info.subscriptionId) else info.number
          number.orEmpty().filter { it in '0'..'9' }.takeIf { it.length >= 7 }
        }.getOrNull()
        val carrierName = info.carrierName?.toString().orEmpty().trim().take(40)
        val carrier = when {
          carrierName.contains("ncell", ignoreCase = true) -> "ncell"
          carrierName.contains("nepal telecom", ignoreCase = true) ||
            carrierName.equals("ntc", ignoreCase = true) ||
            carrierName.equals("namaste", ignoreCase = true) -> "ntc"
          else -> "other"
        }
        mapOf("slot" to info.simSlotIndex + 1, "carrier" to carrier, "carrierName" to carrierName,
          "numberHint" to digits?.takeLast(4),
          "numberFingerprint" to digits?.let(SmsPipeline.fingerprinter::phoneFingerprint), "subscriptionId" to info.subscriptionId)
      }
    }

    // -- App notifications (Phase 3.5) ---------------------------------------

    /** Access, listener and per-app state. Flags, dates, counts and package names only. */
    // Only the four supported providers. No arbitrary package queries or network access.
    AsyncFunction("providerIcon") { providerId: String ->
      val ctx = context
      ProviderApps.all().firstNotNullOfOrNull { (provider, entry) ->
        if (provider.id != providerId) null else runCatching {
          val drawable = ctx.packageManager.getApplicationIcon(entry.packageName)
          val bitmap = android.graphics.Bitmap.createBitmap(120, 120, android.graphics.Bitmap.Config.ARGB_8888)
          try {
            drawable.setBounds(0, 0, 120, 120)
            drawable.draw(android.graphics.Canvas(bitmap))
            val bytes = java.io.ByteArrayOutputStream()
            check(bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, bytes))
            "data:image/png;base64," + android.util.Base64.encodeToString(bytes.toByteArray(), android.util.Base64.NO_WRAP)
          } finally {
            bitmap.recycle()
          }
        }.getOrNull()
      }
    }

    AsyncFunction("getNotificationStatus") {
      NotificationSettingsStore(context).status()
    }

    /** Off stops new ingestion only; nothing already recorded is deleted. On does not require access yet. */
    AsyncFunction("setNotificationTrackingEnabled") { enabled: Boolean ->
      val store = NotificationSettingsStore(context)
      store.setTrackingEnabled(enabled)
      // Picks up provider apps installed since the last account sync.
      if (enabled) store.syncProviders(store.allowedProviders)
      Recovery.configure(context)
      SmsPipeline.notifyListenerState()
      enabled
    }

    /**
     * The sources automatic intake may read, derived by the app from the
     * user's active accounts: [providerIds] are their institutions, [smsSenders]
     * the senders the user explicitly mapped to one of their banks. SMS is
     * read only from those providers' aliases plus [smsSenders]; notifications
     * only from those providers' registry apps. Call on every account change.
     */
    AsyncFunction("setIntakeSources") { providerIds: List<String>, smsSenders: List<String> ->
      val ids = providerIds.toSet()
      SmsSettingsStore(context).setAllowedSenders(Providers.REGISTRY.allowedSmsSenders(ids, smsSenders))
      NotificationSettingsStore(context).syncProviders(ids)
      Recovery.configure(context)
      SmsPipeline.notifyListenerState()
      true
    }

    /** Opens Android's notification-access screen (the app's own page where supported). */
    AsyncFunction("openNotificationAccessSettings") {
      val component = ComponentName(context, KharchaNotificationListener::class.java)
      val detail = if (Build.VERSION.SDK_INT >= 30) {
        Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
          .putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, component.flattenToString())
      } else {
        null
      }
      val general = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
      val activity = appContext.currentActivity
      fun launch(i: Intent): Boolean = try {
        if (activity != null) activity.startActivity(i) else context.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
      } catch (e: Exception) {
        false
      }
      (detail != null && launch(detail)) || launch(general)
    }
  }

  private fun declaredPermissions(ctx: Context): Set<String> = try {
    val info = ctx.packageManager.getPackageInfo(ctx.packageName, PackageManager.GET_PERMISSIONS)
    info.requestedPermissions?.toSet() ?: emptySet()
  } catch (e: PackageManager.NameNotFoundException) {
    emptySet()
  }

  private companion object {
    const val EVENT_PENDING = "onPendingSmsEvents"
    const val EVENT_PROGRESS = "onImportProgress"
    const val EVENT_LISTENER_STATE = "onNotificationListenerState"
    const val MAX_BATCH = 100
  }
}
