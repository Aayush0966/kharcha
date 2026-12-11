package np.kharcha.smsparser

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import np.kharcha.smsparser.core.PARSER_VERSION
import np.kharcha.smsparser.core.SCHEMA_VERSION
import np.kharcha.smsparser.providers.Providers

/**
 * Bridge surface (Phase 3).
 *
 * Deliberately absent: any function that accepts or returns message text.
 * Raw messages are read and parsed only natively ([SmsReceiver],
 * [InboxImporter] -> [SmsPipeline]); JavaScript receives sanitized events from
 * the encrypted queue, in batches, and acknowledges them once stored.
 *
 * Runtime permission prompts are shown from JavaScript (PermissionsAndroid);
 * this module only reports status. It never requests SEND_SMS, contacts or
 * phone-state access, and Kharcha never becomes the default SMS app.
 */
class KharchaSmsParserModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw IllegalStateException("No React context")

  private val onPending: () -> Unit = { sendEvent(EVENT_PENDING, mapOf<String, Any?>()) }
  private val onProgress: (Map<String, Any?>) -> Unit = { sendEvent(EVENT_PROGRESS, it) }

  override fun definition() = ModuleDefinition {
    Name("KharchaSmsParser")

    Events(EVENT_PENDING, EVENT_PROGRESS)

    OnCreate {
      SmsPipeline.addPendingListener(onPending)
      SmsPipeline.addProgressListener(onProgress)
    }

    OnDestroy {
      SmsPipeline.removePendingListener(onPending)
      SmsPipeline.removeProgressListener(onProgress)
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
        mapOf("readSmsDeclared" to false, "receiveSmsDeclared" to false, "readSmsGranted" to false, "receiveSmsGranted" to false)
      } else {
        val declared = declaredPermissions(ctx)
        mapOf(
          "readSmsDeclared" to declared.contains(Manifest.permission.READ_SMS),
          "receiveSmsDeclared" to declared.contains(Manifest.permission.RECEIVE_SMS),
          "readSmsGranted" to (ctx.checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED),
          "receiveSmsGranted" to (ctx.checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED),
        )
      }
    }

    Function("isTrackingEnabled") {
      SmsSettingsStore(context).trackingEnabled
    }

    /** Off stops new ingestion only; nothing already recorded is deleted. */
    AsyncFunction("setTrackingEnabled") { enabled: Boolean ->
      SmsPipeline.setTracking(context, enabled)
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
      PendingEventQueue.peek(context, limit.coerceIn(1, MAX_BATCH)).map { (id, json) -> mapOf("id" to id, "json" to json) }
    }

    AsyncFunction("ackPendingEvents") { ids: List<String> ->
      PendingEventQueue.ack(context, ids)
      true
    }

    AsyncFunction("pendingEventCount") {
      PendingEventQueue.size(context)
    }

    /** Erase-all: stops tracking and import, clears the queue and the checkpoint. */
    AsyncFunction("resetSmsState") {
      InboxImporter.reset(context)
      true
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
    const val MAX_BATCH = 100
  }
}
