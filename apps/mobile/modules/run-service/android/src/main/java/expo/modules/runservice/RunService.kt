package expo.modules.runservice

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager

// An indoor run kept going with the screen locked (ROADMAP Stage 5 item 37q-ii-b). An outdoor run has expo-location's
// service; an indoor run asks for no location, so until this the app had nothing Android keeps running once the screen
// is off, and the phone closed it within minutes. This is that service: it shows "Recording your run" with the run's
// notification, keeps the phone working with the screen off (a partial wake lock, never the screen) and so lets the app's
// own code look at the steps, the heart rate and what is said once a second (RunServiceModule's beat).
//
// It never outlives the run. The app stops it at Finish, Discard and sign-out (`end`); the app's code torn down (its React
// instance: RunServiceModule's OnDestroy) stops it; swiped away from the recent apps, the app's code lives on and the run
// goes on recording, as outdoors (expo-location's killServiceOnDestroy false); Android never starts it again on its own
// (START_NOT_STICKY), so a process Android closed leaves no notification behind with nothing recording; and the wake lock
// lets itself go after a day and a quarter of an hour, past the longest run the app keeps.
//
// Android requires a service started with startForegroundService to show its notification within seconds, even when
// it is stopped first: an `end` that comes before the service has started is kept (`wanted` false), and the service,
// once it has shown its notification, stops itself. For the same reason a start whose notification Android would refuse
// is never made: Android 14 and later show a "health" service only for an app holding Physical activity or declaring the
// high-rate sensor permission, and `begin` checks that first (round one, L1): a refusal inside the service would make
// Android close the app, never let the run go on.
class RunService : Service() {
  private var awake: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val shown = try {
      showNotification(intent?.getStringExtra(TITLE) ?: "", intent?.getStringExtra(BODY) ?: "", intent?.getStringExtra(COLOUR))
      true
    } catch (e: Exception) {
      // Not expected, `begin` having checked what Android asks: Android closes an app whose service, started this way,
      // never shows its notification, and stopping is all that is left to do.
      false
    }
    if (!shown) {
      stopSelf()
      return START_NOT_STICKY
    }
    holdAwake()
    val stillWanted = synchronized(lock) {
      live = this
      wanted
    }
    // Ended before it had started: stopped now that its notification has been shown, as Android requires.
    if (!stillWanted) finishNow()
    return START_NOT_STICKY
  }

  override fun onDestroy() {
    letGoAwake()
    synchronized(lock) {
      if (live === this) live = null
    }
    super.onDestroy()
  }

  private fun showNotification(title: String, body: String, colour: String?) {
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
    val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      if (manager != null && manager.getNotificationChannel(CHANNEL) == null) {
        // Low: shown without a sound, as the outdoor run's is.
        manager.createNotificationChannel(NotificationChannel(CHANNEL, "Run recording", NotificationManager.IMPORTANCE_LOW))
      }
      Notification.Builder(this, CHANNEL)
    } else {
      @Suppress("DEPRECATION")
      Notification.Builder(this)
    }
    builder.setContentTitle(title).setContentText(body).setOngoing(true).setCategory(Notification.CATEGORY_SERVICE).setSmallIcon(smallIcon())
    parsedColour(colour)?.let { builder.setColorized(true).setColor(it) }
    packageManager.getLaunchIntentForPackage(packageName)?.let { open ->
      open.flags = Intent.FLAG_ACTIVITY_SINGLE_TOP
      builder.setContentIntent(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
    }
    val notification = builder.build()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH)
    } else {
      startForeground(NOTIFICATION_ID, notification)
    }
  }

  /** The app's one-colour notification icon (expo-notifications makes it), as the outdoor run's notification shows; the
   *  app's own icon on a copy built without one. */
  private fun smallIcon(): Int {
    val own = resources.getIdentifier("notification_icon", "drawable", packageName)
    return if (own != 0) own else applicationInfo.icon
  }

  private fun parsedColour(colour: String?): Int? =
    try {
      colour?.let { Color.parseColor(it) }
    } catch (e: IllegalArgumentException) {
      null
    }

  private fun holdAwake() {
    if (awake?.isHeld == true) return
    val power = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
    awake = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "kwazo:run").apply {
      setReferenceCounted(false)
      acquire(HOLD_MS)
    }
  }

  private fun letGoAwake() {
    awake?.let { if (it.isHeld) it.release() }
    awake = null
  }

  private fun finishNow() {
    letGoAwake()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(Service.STOP_FOREGROUND_REMOVE)
    } else {
      @Suppress("DEPRECATION")
      stopForeground(true)
    }
    stopSelf()
  }

  companion object {
    private const val TITLE = "title"
    private const val BODY = "body"
    private const val COLOUR = "colour"
    private const val CHANNEL = "run-recording"
    private const val NOTIFICATION_ID = 37_172
    /** A day and a quarter of an hour: past the longest run the app keeps (RUN_MAX_ELAPSED_MS, a day). */
    private const val HOLD_MS = 24L * 3_600_000L + 15L * 60_000L

    private val lock = Any()
    /** The app wants the service now: set at `begin`, cleared at `end`. */
    private var wanted = false
    /** The service once it has shown its notification, until it is gone. */
    private var live: RunService? = null
    private val main = Handler(Looper.getMainLooper())

    /** Started for a run going on: true when Android took the start (it refuses one from an app not in front). Started
     *  again while it runs, its notification is shown again; it is still one service. */
    fun begin(ctx: Context, title: String, body: String, colour: String?): Boolean {
      if (!mayShow(ctx)) return false
      synchronized(lock) { wanted = true }
      val start = Intent(ctx, RunService::class.java).putExtra(TITLE, title).putExtra(BODY, body).putExtra(COLOUR, colour)
      return try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) ctx.startForegroundService(start) else ctx.startService(start)
        true
      } catch (e: Exception) {
        synchronized(lock) { wanted = false }
        false
      }
    }

    /** Android 14 and later show a "health" service only for an app that holds Physical activity or declares the high-rate
     *  sensor permission (granted once declared, as this app does). */
    private fun mayShow(ctx: Context): Boolean {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return true
      return listOf("android.permission.ACTIVITY_RECOGNITION", "android.permission.HIGH_SAMPLING_RATE_SENSORS").any {
        ctx.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED
      }
    }

    /** The run is over, or the app's code is going: the service stops, its notification goes and the phone may sleep. */
    fun end() {
      synchronized(lock) { wanted = false }
      main.post {
        // Begun again in between (a new run at once): it stays.
        val service = synchronized(lock) { if (wanted) null else live }
        service?.finishNow()
      }
    }
  }
}
