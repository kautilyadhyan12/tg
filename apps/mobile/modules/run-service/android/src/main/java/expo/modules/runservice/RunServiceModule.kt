package expo.modules.runservice

import android.content.Context
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// An indoor run kept going with the screen locked (ROADMAP Stage 5 item 37q-ii-b): the app's side of RunService.
//
// With the screen off Android stops the app's own timers (React Native's run only while the app is in front), so the
// indoor run's look at the steps four times a second stops with it. An outdoor run is woken by each batch of location
// points; an indoor run has none, so this hands the app a beat once a second instead, for as long as the run's service is
// wanted: an event reaches the app's code with the screen off, where a timer does not. Nothing here decides anything about
// the run: the app's own code does, where it is tested (src/screens/running/recorder.ts).
class RunServiceModule : Module() {
  private val context: Context?
    get() = appContext.reactContext?.applicationContext

  private var beats: HandlerThread? = null
  private var beatHandler: Handler? = null
  private val beat = object : Runnable {
    override fun run() {
      sendEvent("beat", Bundle())
      beatHandler?.postDelayed(this, BEAT_MS)
    }
  }

  override fun definition() = ModuleDefinition {
    Name("RunService")

    Events("beat")

    /** The run's service started, with its notification, and the beat begun: true when Android took the start. Started
     *  twice, it is one service and one beat. */
    Function("start") { title: String, body: String, colour: String ->
      startBeat()
      context?.let { RunService.begin(it, title, body, colour) } ?: false
    }

    /** The run's service stopped and the beat ended. */
    Function("stop") { stopAll() }

    OnDestroy { stopAll() }
  }

  @Synchronized
  private fun startBeat() {
    if (beats != null) return
    val thread = HandlerThread("run-beat").also { it.start() }
    beats = thread
    beatHandler = Handler(thread.looper).also { it.postDelayed(beat, BEAT_MS) }
  }

  @Synchronized
  private fun stopAll() {
    beatHandler?.removeCallbacks(beat)
    beatHandler = null
    beats?.quitSafely()
    beats = null
    RunService.end()
  }

  private companion object {
    const val BEAT_MS = 1000L
  }
}
