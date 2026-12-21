package np.kharcha.widgets

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Lets the app hand its widgets something to show. Offline; nothing leaves the phone. */
class KharchaWidgetsModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("KharchaWidgets")

    AsyncFunction("update") { snapshot: String ->
      WidgetStore.save(context, snapshot)
      Refresh.redraw(context)
    }

    AsyncFunction("clear") {
      WidgetStore.clear(context)
      Refresh.redraw(context)
    }

    AsyncFunction("pin") { kind: String ->
      val widget = Refresh.ALL[kind]
      val manager = AppWidgetManager.getInstance(context)
      Build.VERSION.SDK_INT >= 26 && widget != null && manager.isRequestPinAppWidgetSupported && manager.requestPinAppWidget(ComponentName(context, widget.javaClass), null, null)
    }
  }
}
