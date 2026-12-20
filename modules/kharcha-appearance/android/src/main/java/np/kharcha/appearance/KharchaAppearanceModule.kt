package np.kharcha.appearance

import android.app.UiModeManager
import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Lets the launch screen match the theme chosen in Kharcha. From Android 12
 * the system draws the launch screen before any app code runs, using the
 * app's own night mode, which Android keeps across restarts. Kharcha stores
 * the user's Light, Dark or Follows system choice there. Offline; no data
 * leaves the phone. Older Android versions follow the system setting.
 */
class KharchaAppearanceModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("KharchaAppearance")

    /** "light", "dark" or "system". Returns false where Android cannot store it. */
    Function("setAppNightMode") { mode: String ->
      val ui = appContext.reactContext?.applicationContext?.getSystemService(Context.UI_MODE_SERVICE) as? UiModeManager
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || ui == null) {
        false
      } else {
        val night = when (mode) {
          "dark" -> UiModeManager.MODE_NIGHT_YES
          "light" -> UiModeManager.MODE_NIGHT_NO
          else -> UiModeManager.MODE_NIGHT_AUTO
        }
        ui.setApplicationNightMode(night)
        true
      }
    }
  }
}
