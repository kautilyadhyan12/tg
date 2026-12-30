package expo.modules.screenturn

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.SystemClock
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// The camera screen turned with the phone (ROADMAP Stage 5 53q-i): how the phone is held, by its own gravity sensor, handed to the
// app about eight times a second while the camera screen listens, and the way up the app then asks for. The sensor and not
// Android's own turning, so it works with the phone's screen turning switched off, as a phone's own camera does. The rule for what
// is a turn is the app's (src/camera/phoneWay.ts), where every way of holding a phone is tested. Nothing is kept.
class ScreenTurnModule : Module(), SensorEventListener {
  private var manager: SensorManager? = null
  private var listening = false
  private var sentAt = 0L

  override fun definition() = ModuleDefinition {
    Name("ScreenTurn")

    Events("onTilt")

    OnStartObserving("onTilt") {
      listening = true
      start()
    }

    OnStopObserving("onTilt") {
      listening = false
      stop()
    }

    OnActivityEntersForeground { if (listening) start() }

    OnActivityEntersBackground { stop() }

    /** The app's screen upright, or on its side with the phone's top to the "left" or to the "right". */
    AsyncFunction("turnTo") { way: String -> ScreenTurn.ask(appContext.currentActivity, way) }.runOnQueue(Queues.MAIN)

    // The app's own code went (a reload of a folder's copy): the camera screen with it, so upright again.
    OnDestroy {
      stop()
      val activity = appContext.currentActivity
      activity?.runOnUiThread { ScreenTurn.ask(activity, "upright") }
    }
  }

  @Synchronized
  private fun start() {
    if (manager != null) return
    val sensors = appContext.reactContext?.getSystemService(Context.SENSOR_SERVICE) as? SensorManager ?: return
    val gravity = sensors.getDefaultSensor(Sensor.TYPE_GRAVITY) ?: sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) ?: return
    sentAt = 0L
    if (sensors.registerListener(this, gravity, SensorManager.SENSOR_DELAY_UI)) manager = sensors
  }

  @Synchronized
  private fun stop() {
    manager?.unregisterListener(this)
    manager = null
  }

  override fun onSensorChanged(event: SensorEvent) {
    val now = SystemClock.elapsedRealtime()
    if (now - sentAt < LEAST_MS || event.values.size < 3) return
    sentAt = now
    sendEvent("onTilt", mapOf("gravity" to event.values.take(3).map { it.toDouble() }))
  }

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

  private companion object {
    /** Never handed over more often than this: a turn is waited for 300 ms (`WAY_HELD_MS`). */
    const val LEAST_MS = 120L
  }
}
