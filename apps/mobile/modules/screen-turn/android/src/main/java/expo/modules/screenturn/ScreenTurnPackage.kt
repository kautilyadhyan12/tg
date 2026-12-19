package expo.modules.screenturn

import android.app.Activity
import android.content.ComponentCallbacks
import android.content.Context
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.util.DisplayMetrics
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

// A phone stays upright; a tablet and an opened folding phone turn with the hand (ROADMAP Stage 5 21h-iii-a). Google Play
// asks that an app not lock big screens upright (its note on version 487003), and Android 16 ignores such a lock there
// anyway; so the app's settings lock nothing (plugins/screenTurn.js) and this asks Android for upright on a screen
// `keepsUpright` calls a phone's, as Google's own guide does. Asked again whenever the screen changes: a folding phone
// closed is a phone again, and must not turn on its side. Linked by Expo from apps/mobile/modules as any package is.
class ScreenTurnPackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context): List<ReactActivityLifecycleListener> =
    listOf(ScreenTurn())
}

private class ScreenTurn : ReactActivityLifecycleListener {
  private var watching: Pair<Activity, ComponentCallbacks>? = null

  override fun onCreate(activity: Activity, savedInstanceState: Bundle?) {
    hold(activity)
    // Opened or closed, a folding phone does not make the app's screen anew (Expo's MainActivity takes the change of size
    // itself), so the change is heard here.
    val heard = object : ComponentCallbacks {
      override fun onConfigurationChanged(newConfig: Configuration) = hold(activity)

      @Deprecated("Android's own; nothing to do here")
      override fun onLowMemory() = Unit
    }
    activity.registerComponentCallbacks(heard)
    watching = activity to heard
  }

  override fun onResume(activity: Activity) = hold(activity)

  override fun onDestroy(activity: Activity) {
    watching?.takeIf { it.first === activity }?.let { activity.unregisterComponentCallbacks(it.second) }
    watching = null
  }
}

/** Upright on a phone's screen, any way the person holds it on a big one; asked only when it changes. */
private fun hold(activity: Activity) {
  val (width, height) = wholeScreen(activity)
  val way = if (keepsUpright(width, height, activity.resources.displayMetrics.density)) {
    ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
  } else {
    ActivityInfo.SCREEN_ORIENTATION_FULL_USER
  }
  if (activity.requestedOrientation != way) activity.requestedOrientation = way
}

/** The whole screen the app is on, in pixels: the largest the app's window could be there, whatever share it has now. */
private fun wholeScreen(activity: Activity): Pair<Int, Int> =
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
    val bounds = activity.windowManager.maximumWindowMetrics.bounds
    bounds.width() to bounds.height()
  } else {
    val metrics = DisplayMetrics()
    @Suppress("DEPRECATION")
    activity.windowManager.defaultDisplay.getRealMetrics(metrics)
    metrics.widthPixels to metrics.heightPixels
  }
