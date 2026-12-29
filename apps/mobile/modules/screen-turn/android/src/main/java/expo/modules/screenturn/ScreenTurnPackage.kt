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
// `keepsUpright` calls a phone's, as Google's own guide does. Asked first by the app's main screen itself, at the first line of
// its start (the plugin writes the call): asked only once the app's own start had run, a phone held on its side showed the
// opening screen on its side for 3 seconds (round one's L3, filmed on Kd's phone). Asked again whenever the screen changes: a
// folding phone closed is a phone again, and must not turn on its side. Linked by Expo from apps/mobile/modules.
//
// One screen of a phone turns: the camera's, while a set is counted (53q-i). It asks by `ScreenTurn.ask` (ScreenTurnModule.kt),
// and upright is asked again as it leaves; what it asked is kept here, since the app's way up is asked again at every change.
class ScreenTurnPackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context): List<ReactActivityLifecycleListener> =
    listOf(ScreenTurnListener())
}

private class ScreenTurnListener : ReactActivityLifecycleListener {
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
    // The screen is gone, and the camera's with it: the next one opens upright.
    ScreenTurn.forget()
  }
}

/** Upright on a phone's screen, any way the person holds it on a big one; asked only when it changes. The app's main screen
 *  calls it at the first line of its start (`ScreenTurn.hold(this)`, written by plugins/screenTurn.js). */
object ScreenTurn {
  /** The way the camera screen asks for; null while none is on. Read and set on the main thread. */
  internal var asked: String? = null
    private set

  @JvmStatic
  fun hold(activity: Activity) = holdWay(activity)

  /** The camera screen's way, "upright", "left" or "right" (`holdFor`), from now until it asks for another. */
  fun ask(activity: Activity?, way: String) {
    asked = way
    if (activity != null) holdWay(activity)
  }

  fun forget() {
    asked = null
  }
}

private fun hold(activity: Activity) = holdWay(activity)

private fun holdWay(activity: Activity) {
  val (width, height) = wholeScreen(activity)
  val way = when (holdFor(width, height, activity.resources.displayMetrics.density, ScreenTurn.asked)) {
    Hold.UPRIGHT -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
    Hold.LEFT -> ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
    Hold.RIGHT -> ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE
    Hold.FREE -> ActivityInfo.SCREEN_ORIENTATION_FULL_USER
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
