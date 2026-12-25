package np.kharcha.widgets

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.widget.RemoteViews
import org.json.JSONObject

/** One widget: how it is drawn and where a tap leads. */
abstract class KharchaWidget : AppWidgetProvider() {
  internal abstract fun views(context: Context, content: Content, width: Float, height: Float): RemoteViews

  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val content = Content(context)
    for (id in ids) update(context, manager, id, content)
    Refresh.scheduleMidnight(context)
  }

  override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
    update(context, manager, id, Content(context))

  private fun update(context: Context, manager: AppWidgetManager, id: Int, content: Content) {
    val (width, height) = sizeOf(context, manager, id)
    manager.updateAppWidget(id, views(context, content, width, height))
  }

  /** The launcher's size in dp for the way the phone is held, or the size the widget is added at. */
  private fun sizeOf(context: Context, manager: AppWidgetManager, id: Int): Pair<Float, Float> {
    val options = manager.getAppWidgetOptions(id)
    val upright = context.resources.configuration.orientation != Configuration.ORIENTATION_LANDSCAPE
    val width = options.getInt(if (upright) AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH else AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH)
    val height = options.getInt(if (upright) AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT else AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)
    if (width > 0 && height > 0) return width.toFloat() to height.toFloat()
    val info = manager.getAppWidgetInfo(id) ?: return 160f to 160f
    val density = context.resources.displayMetrics.density
    return info.minWidth / density to info.minHeight / density
  }

  /** A single picture that opens [link]. */
  internal fun picture(context: Context, content: Content, w: Float, h: Float, spoken: String, link: String, draw: (WidgetArt, Boolean) -> Unit): RemoteViews =
    RemoteViews(context.packageName, R.layout.kharcha_widget_picture).apply {
      show(this, R.id.kharcha_picture, content) { night -> AndroidPen.picture(context, w, h, rounded = true) { draw(WidgetArt(it, night), night) } }
      setContentDescription(R.id.kharcha_picture, spoken)
      setOnClickPendingIntent(R.id.kharcha_picture, open(context, link))
    }

  /** Follows the app's Light or Dark choice, or else the phone. From Android 12 the launcher switches by itself. */
  internal fun show(views: RemoteViews, id: Int, content: Content, draw: (night: Boolean) -> Bitmap) {
    if (content.mode == "system" && Build.VERSION.SDK_INT >= 31) {
      views.setIcon(id, "setImageIcon", Icon.createWithBitmap(draw(false)), Icon.createWithBitmap(draw(true)))
    } else {
      views.setImageViewBitmap(id, draw(content.night))
    }
  }

  internal fun open(context: Context, link: String): PendingIntent = PendingIntent.getActivity(
    context, link.hashCode(),
    Intent(Intent.ACTION_VIEW, Uri.parse("kharcha://$link")).setPackage(context.packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
  )
}

/** Today's words, or a request to open the app when there are none for today. */
internal class Content(private val context: Context) {
  private val snapshot = WidgetStore.read(context)
  private val today: JSONObject? = snapshot?.optJSONArray("days")?.let { days ->
    val now = System.currentTimeMillis()
    (0 until days.length()).map(days::getJSONObject).firstOrNull { now >= it.getLong("at") && now < it.getLong("at") + DAY }
  }
  private val waiting = WidgetStore.pending(context).takeIf { it > 0 }?.let { if (it == 1) "1 new alert" else "$it new alerts" }

  val mode: String = snapshot?.optString("mode") ?: "system"
  val night: Boolean = when (mode) {
    "dark" -> true
    "light" -> false
    else -> context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
  }

  fun accent(night: Boolean): Int = runCatching {
    Color.parseColor(snapshot!!.getJSONObject("accent").getString(if (night) "dark" else "light"))
  }.getOrDefault(if (night) 0xFF8FE6CF.toInt() else 0xFF075C56.toInt())

  val budget: BudgetView
    get() = today?.let {
      BudgetView(
        it.getString("label"), it.getString("amount"),
        waiting?.let { w -> "$w. Open to add" } ?: it.getString("detail"),
        waiting ?: it.getString("short"), it.getDouble("sun").toFloat(), it.getBoolean("over"),
      )
    } ?: BudgetView("Kharcha", "Open Kharcha", "to bring this up to date", "to update this", 0.4f, false)

  val week: WeekView
    get() = today?.getJSONObject("week")?.let { week ->
      val bars = week.getJSONArray("bars")
      WeekView(week.getString("amount"), (0 until bars.length()).map(bars::getJSONObject).map { WeekView.Bar(it.getString("letter"), it.getDouble("height").toFloat()) })
    } ?: WeekView("Open Kharcha", emptyList())

  private val goalJson: JSONObject? = snapshot?.optJSONObject("goal")
  val goalLink: String = goalJson?.let { "goals/${it.getString("id")}" } ?: "goals"
  val goal: GoalView
    get() = goalJson?.let { GoalView(it.getString("name"), it.getString("detail"), it.getString("short"), it.getString("percent"), it.getDouble("progress").toFloat()) }
      ?: GoalView("Savings goal", "Add one in Kharcha", "Add one in Kharcha", "", 0f)

  private companion object { const val DAY = 86_400_000L }
}

class BudgetWidget : KharchaWidget() {
  override fun views(context: Context, content: Content, width: Float, height: Float): RemoteViews {
    val view = content.budget
    return picture(context, content, width, height, "${view.label}: ${view.amount}. ${view.detail}", "analytics") { art, _ -> art.budget(view, width, height) }
  }
}

class WeekWidget : KharchaWidget() {
  override fun views(context: Context, content: Content, width: Float, height: Float): RemoteViews {
    val view = content.week
    return picture(context, content, width, height, "Spent in the last 7 days: ${view.amount}", "activity") { art, night -> art.week(view, content.accent(night), width, height) }
  }
}

class GoalWidget : KharchaWidget() {
  override fun views(context: Context, content: Content, width: Float, height: Float): RemoteViews {
    val view = content.goal
    return picture(context, content, width, height, "${view.name}: ${view.percent} ${view.detail}", content.goalLink) { art, _ -> art.goal(view, width, height) }
  }
}

class QuickAddWidget : KharchaWidget() {
  override fun views(context: Context, content: Content, width: Float, height: Float): RemoteViews =
    RemoteViews(context.packageName, R.layout.kharcha_widget_quick).apply {
      show(this, R.id.kharcha_tray, content) { night -> AndroidPen.picture(context, width, height, rounded = true) { WidgetArt(it, night).tray(width, height) } }
      // The layout keeps 10 dp around the row and 8 dp between the buttons.
      val w = (width - 36) / 3
      val h = height - 20
      for ((id, type, label) in listOf(Triple(R.id.kharcha_spent, "expense", "Spent"), Triple(R.id.kharcha_received, "income", "Received"), Triple(R.id.kharcha_moved, "transfer", "Moved"))) {
        show(this, id, content) { night -> AndroidPen.picture(context, w, h, rounded = false) { WidgetArt(it, night).button(type, label, w, h) } }
        setContentDescription(id, "Add money ${label.lowercase()}")
        setOnClickPendingIntent(id, open(context, "add?type=$type"))
      }
    }
}

/** Redraws every widget: at midnight, when alerts arrive, and when the app has news. */
class Refresh : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == ACTION_PENDING) {
      WidgetStore.setPending(context, intent.getIntExtra("count", 0))
      redraw(context, listOf(ALL.getValue("budget")))
    } else {
      redraw(context)
    }
  }

  companion object {
    /** Sent inside the app by modules/kharcha-sms-parser with the number of alerts waiting. */
    const val ACTION_PENDING = "np.kharcha.widgets.PENDING"
    private const val ACTION_MIDNIGHT = "np.kharcha.widgets.MIDNIGHT"
    private const val DAY = 86_400_000L
    /** Nepal time is UTC+05:45 all year. */
    private const val NEPAL = 20_700_000L
    internal val ALL: Map<String, KharchaWidget> =
      mapOf("budget" to BudgetWidget(), "week" to WeekWidget(), "goal" to GoalWidget(), "quick" to QuickAddWidget())

    fun redraw(context: Context, widgets: Collection<KharchaWidget> = ALL.values) {
      val manager = AppWidgetManager.getInstance(context)
      for (widget in widgets) {
        val ids = manager.getAppWidgetIds(ComponentName(context, widget.javaClass))
        if (ids.isNotEmpty()) widget.onUpdate(context, manager, ids)
      }
    }

    /** Inexact and without waking the phone: the new day shows the next time the screen is on. */
    fun scheduleMidnight(context: Context) {
      val midnight = (Math.floorDiv(System.currentTimeMillis() + NEPAL, DAY) + 1) * DAY - NEPAL
      val again = PendingIntent.getBroadcast(
        context, 0, Intent(context, Refresh::class.java).setAction(ACTION_MIDNIGHT), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
      )
      context.getSystemService(AlarmManager::class.java).set(AlarmManager.RTC, midnight + 1000, again)
    }
  }
}
