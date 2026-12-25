package np.kharcha.smsparser

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Telephony
import np.kharcha.smsparser.core.IgnoreReason
import np.kharcha.smsparser.providers.Providers
import java.util.concurrent.Executors

/**
 * Receives SMS_RECEIVED from the system (the manifest requires the sender to
 * hold BROADCAST_SMS). Kept light: it checks the switches, joins multipart
 * messages, then hands parsing to a single background thread with `goAsync`,
 * so the main thread never parses or writes. The single thread keeps arrival
 * order. Approved payment sources are sealed on that worker.
 *
 * Kharcha is not the default SMS app and never writes, deletes or blocks
 * messages; the system delivers every message to the SMS app as usual.
 */
class SmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
    if (!SmsSettingsStore(context).trackingEnabled) return
    if (context.checkSelfPermission(Manifest.permission.RECEIVE_SMS) != PackageManager.PERMISSION_GRANTED) return

    val parts = try {
      Telephony.Sms.Intents.getMessagesFromIntent(intent)
    } catch (t: Throwable) {
      Recovery.failure(context)
      SmsPipeline.logFailure("pdu", t)
      null
    } ?: return
    if (parts.isEmpty()) return

    // Parts of a multipart message arrive together, in order, from one address.
    val grouped = LinkedHashMap<String, MutableList<android.telephony.SmsMessage>>()
    for (p in parts) {
      if (p == null) continue
      grouped.getOrPut(p.displayOriginatingAddress ?: p.originatingAddress ?: "") { mutableListOf() }.add(p)
    }
    val subscriptionId = subscriptionOf(intent)
    val messages = grouped.map { (address, ps) ->
      Triple(address, ps.joinToString("") { it.displayMessageBody ?: it.messageBody ?: "" }, ps.first().timestampMillis)
    }

    val pending = goAsync()
    val app = context.applicationContext
    WORKER.execute {
      try {
        for ((address, body, sentAt) in messages) {
          // Only known bank/wallet senders are traced. No SMS fields are stored here.
          val trace = Providers.REGISTRY.providerForSender(address) != null
          fun mark(result: SmsDiagnostics.Live) {
            if (trace) runCatching { SmsDiagnostics.live(app, result) }
          }
          mark(SmsDiagnostics.Live.CHECKING)
          try {
            val result = SmsPipeline.process(app, address, body, sentAt, subscriptionId, "live")
            mark(when (result) {
              null -> SmsDiagnostics.Live.QUEUED
              IgnoreReason.SOURCE_NOT_APPROVED -> SmsDiagnostics.Live.NOT_APPROVED
              IgnoreReason.NOT_FINANCIAL, IgnoreReason.AMBIGUOUS -> SmsDiagnostics.Live.UNRECOGNIZED
              else -> SmsDiagnostics.Live.FILTERED
            })
          } catch (t: Throwable) {
            Recovery.failure(app)
            mark(SmsDiagnostics.Live.FAILED)
            SmsPipeline.logFailure("receiver", t)
          }
        }
        SmsPipeline.notifyPending()
        SmsPipeline.tellWidgets(app)
      } finally {
        pending.finish()
      }
    }
  }

  private fun subscriptionOf(intent: Intent): Int? {
    // Routing hint only. Read from the broadcast; no phone permission involved.
    for (key in SUBSCRIPTION_EXTRAS) {
      @Suppress("DEPRECATION")
      val value = intent.extras?.get(key)
      val id = when (value) {
        is Int -> value.toLong()
        is Long -> value
        else -> continue
      }
      if (id in 0..Int.MAX_VALUE.toLong()) return id.toInt()
    }
    return null
  }

  private companion object {
    val WORKER = Executors.newSingleThreadExecutor { r -> Thread(r, "kharcha-sms-receiver") }
    val SUBSCRIPTION_EXTRAS = listOf("android.telephony.extra.SUBSCRIPTION_INDEX", "subscription")
  }
}
