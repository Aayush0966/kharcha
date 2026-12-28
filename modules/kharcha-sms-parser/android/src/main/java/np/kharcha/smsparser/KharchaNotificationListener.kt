package np.kharcha.smsparser

import android.content.ComponentName
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Android's notification listener (official NotificationListenerService API).
 *
 * Android gives a listener every notification on the device; it cannot be
 * limited to chosen apps. Kharcha narrows it itself: for any package that is
 * not an allowlisted provider app the user selected, the callback returns
 * before reading a single field of the notification, unless the user switched
 * on keeping samples from other apps (off by default). Approved notifications
 * are copied (supported text fields only) and parsed on a background thread
 * by [NotificationPipeline]; JavaScript need not be running.
 *
 * The component starts disabled and is enabled only while notification
 * tracking is on (see [NotificationSettingsStore.setTrackingEnabled]); the
 * manifest requires the binder to hold BIND_NOTIFICATION_LISTENER_SERVICE.
 * Kharcha never cancels, snoozes or changes another app's notifications.
 */
class KharchaNotificationListener : NotificationListenerService() {
  override fun onListenerConnected() {
    instance = java.lang.ref.WeakReference(this)
    connected = true
    val store = NotificationSettingsStore(this)
    store.markConnection(true, System.currentTimeMillis())
    SmsPipeline.notifyListenerState()
    if (!store.trackingEnabled) return
    replay()
  }

  private fun replay(background: Boolean = false) {
    // Notifications posted while unbound (app update, process restart) that are
    // still showing. Repeats are recognised by their keyed source fingerprint.
    val active = try {
      activeNotifications
    } catch (t: Throwable) {
      SmsPipeline.logFailure("notification-active", t)
      Recovery.failure(this)
      null
    }
    active?.forEach {
      if (NotificationPipeline.shouldInspect(this, it)) {
        NotificationPipeline.submit(this, it, background)
      }
    }
  }

  override fun onListenerDisconnected() {
    instance = null
    connected = false
    val store = NotificationSettingsStore(this)
    store.markConnection(false, System.currentTimeMillis())
    SmsPipeline.notifyListenerState()
    // Ask to be bound again after an unexpected disconnect. Android ignores
    // this when the user revoked access; when tracking was switched off the
    // component is disabled and nothing is requested.
    if (store.trackingEnabled && NotificationSettingsStore.isAccessGranted(this)) {
      runCatching { NotificationListenerService.requestRebind(ComponentName(this, KharchaNotificationListener::class.java)) }
    }
  }

  override fun onNotificationPosted(sbn: StatusBarNotification?) {
    if (sbn == null) return
    // Package check first; nothing else about other apps' notifications is read.
    if (!NotificationPipeline.shouldInspect(this, sbn)) return
    NotificationPipeline.submit(this, sbn)
  }

  // Android may still include usable text on removal. Use the original post
  // identity so a swipe cannot create a second record for a captured alert.
  override fun onNotificationRemoved(sbn: StatusBarNotification?) {
    if (sbn == null || !NotificationPipeline.shouldInspect(this, sbn)) return
    NotificationPipeline.submit(this, sbn, removed = true)
  }

  override fun onDestroy() {
    if (instance?.get() === this) {
      instance = null
      connected = false
      SmsPipeline.notifyListenerState()
    }
    super.onDestroy()
  }

  companion object {
    @Volatile private var instance: java.lang.ref.WeakReference<KharchaNotificationListener>? = null

    fun refresh(ctx: android.content.Context) {
      if (!NotificationSettingsStore(ctx).trackingEnabled || !NotificationSettingsStore.isAccessGranted(ctx)) return
      val listener = instance?.get()
      if (listener != null && connected) listener.replay(background = true)
      else NotificationSettingsStore(ctx).reconnectListener()
    }


    /** True while Android has this listener bound in this process. */
    @Volatile
    var connected: Boolean = false
      internal set
  }
}
