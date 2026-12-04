package com.kwazo.tools.hcwriter

import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResultLauncher
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseRoute
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.records.metadata.Device
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.health.connect.client.units.Energy
import androidx.health.connect.client.units.Length
import androidx.health.connect.client.units.Mass
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.temporal.ChronoUnit
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/** One made-up run: a loop in a London park (nobody's home), 30 minutes, yesterday at `hour`. */
private data class TestRun(
  val label: String,
  val key: String,
  val hour: Int,
  val lat: Double,
  val lng: Double,
  val eastM: Double,
  val northM: Double,
  /** The distance the "watch" says, a little off the route's own, as a watch's often is. */
  val appDistanceM: Double,
)

private val RUNS = listOf(
  TestRun("run 1 (Hyde Park, yesterday 07:00)", "kwazo-test-run-1", 7, 51.5073, -0.1640, 750.0, 420.0, 3900.0),
  TestRun("run 2 (Regent's Park, yesterday 18:00)", "kwazo-test-run-2", 18, 51.5313, -0.1570, 800.0, 650.0, 4400.0),
)
private const val SECONDS = 1800
private const val EVERY_S = 3

/** A test tool for ROADMAP Stage 5 items 40a, 40a-ii, 40b, 40c and 40d: writes made-up runs, steps and gym workouts into
 *  Health Connect as a watch's app would, and made-up weighings as a smart scale's app would. */
class MainActivity : ComponentActivity() {
  private val needed = setOf(
    "android.permission.health.WRITE_EXERCISE",
    "android.permission.health.WRITE_EXERCISE_ROUTE",
    "android.permission.health.WRITE_DISTANCE",
    "android.permission.health.WRITE_STEPS",
    "android.permission.health.WRITE_WEIGHT",
    "android.permission.health.WRITE_HEART_RATE",
    "android.permission.health.WRITE_ACTIVE_CALORIES_BURNED",
  )
  /** The second writer (`-Psecond`) stands for a second watch's app, with a number of its own for the same hour. */
  private val second get() = packageName.endsWith(".two")
  private lateinit var status: TextView
  private lateinit var ask: ActivityResultLauncher<Set<String>>

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    ask = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) { granted ->
      say(if (granted.containsAll(needed)) "Allowed. Press the button again." else "Not allowed, so nothing was written.")
    }
    val root = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      setPadding(48, 200, 48, 48)
    }
    root.addView(TextView(this).apply { text = "HC Test Writer"; textSize = 24f })
    root.addView(TextView(this).apply { text = "A test tool. It writes made-up runs into Health Connect."; textSize = 16f })
    for (run in RUNS) root.addView(Button(this).apply { text = "Put ${run.label} in"; setOnClickListener { write(run) } })
    root.addView(Button(this).apply { text = "Put steps in (${stepsLabel()})"; setOnClickListener { writeSteps() } })
    root.addView(Button(this).apply { text = "Put weighings in (${weighingsLabel()})"; setOnClickListener { writeWeighings() } })
    root.addView(Button(this).apply { text = "Put gym workouts in (${gymLabel()})"; setOnClickListener { writeGym() } })
    root.addView(Button(this).apply { text = "Remove test runs, steps, weighings and workouts"; setOnClickListener { removeAll() } })
    status = TextView(this).apply { textSize = 16f; setPadding(0, 32, 0, 0) }
    root.addView(status)
    setContentView(root)
  }

  private fun say(words: String) {
    status.text = words
  }

  private fun client(): HealthConnectClient? {
    if (HealthConnectClient.getSdkStatus(this) != HealthConnectClient.SDK_AVAILABLE) {
      say("Health Connect is not available on this phone.")
      return null
    }
    return HealthConnectClient.getOrCreate(this)
  }

  private fun write(run: TestRun) {
    lifecycleScope.launch {
      try {
        val hc = client() ?: return@launch
        if (!hc.permissionController.getGrantedPermissions().containsAll(needed)) {
          ask.launch(needed)
          return@launch
        }
        val zone = ZoneId.systemDefault()
        val start = LocalDate.now(zone).minusDays(1).atTime(run.hour, 0).atZone(zone).toInstant()
        val end = start.plusSeconds(SECONDS.toLong())
        val offset = zone.rules.getOffset(start)
        val watch = Device(Device.TYPE_WATCH, "KWAZO test", "Test watch")
        val session = ExerciseSessionRecord(
          startTime = start,
          startZoneOffset = offset,
          endTime = end,
          endZoneOffset = offset,
          // The same key again replaces the run instead of adding a second one.
          metadata = Metadata.activelyRecorded(watch, run.key, 1),
          exerciseType = ExerciseSessionRecord.EXERCISE_TYPE_RUNNING,
          title = null,
          notes = null,
          segments = emptyList(),
          laps = emptyList(),
          exerciseRoute = ExerciseRoute(routeOf(run, start)),
          plannedExerciseSessionId = null,
        )
        val distance = DistanceRecord(start, offset, end, offset, Length.meters(run.appDistanceM), Metadata.activelyRecorded(watch, "${run.key}-distance", 1))
        hc.insertRecords(listOf<Record>(session, distance))
        say("Written: ${run.label}, with its route.")
      } catch (e: Exception) {
        say("Not written: ${e.message}")
      }
    }
  }

  private fun stepsLabel(): String = if (second) "2,400 yesterday 06:00-07:00" else "3,000 yesterday 06:00-07:00, 1,234 the day before"

  /** Made-up steps as a watch's app writes them (40b): yesterday from 06:00 to 07:00, 3,000 from this writer and 2,400 from
   *  the second, so the same hour is held by two apps; and 1,234 the day before from this writer alone. */
  private fun writeSteps() {
    lifecycleScope.launch {
      try {
        val hc = client() ?: return@launch
        if (!hc.permissionController.getGrantedPermissions().containsAll(needed)) {
          ask.launch(needed)
          return@launch
        }
        val zone = ZoneId.systemDefault()
        val watch = Device(Device.TYPE_WATCH, "KWAZO test", if (second) "Second test watch" else "Test watch")
        fun hour(daysAgo: Long, count: Long, key: String): StepsRecord {
          val start = LocalDate.now(zone).minusDays(daysAgo).atTime(6, 0).atZone(zone).toInstant()
          val end = start.plusSeconds(3600)
          val offset = zone.rules.getOffset(start)
          // The same key again replaces the steps instead of adding more.
          return StepsRecord(start, offset, end, offset, count, Metadata.activelyRecorded(watch, key, 1))
        }
        val records = if (second) listOf(hour(1, 2400, "kwazo-test-steps-two-1")) else listOf(hour(1, 3000, "kwazo-test-steps-1"), hour(2, 1234, "kwazo-test-steps-2"))
        hc.insertRecords(records)
        say("Written: steps, ${stepsLabel()}.")
      } catch (e: Exception) {
        say("Not written: ${e.message}")
      }
    }
  }

  private fun weighingsLabel(): String =
    if (second) "82.55 kg yesterday 07:10, a copy of writer 1's" else "82.6 kg yesterday 07:10, 83.1 kg the day before, 4.2 kg today"

  /** Made-up weighings as a smart scale's app writes them (40c): this writer 82.6 kg yesterday at 07:10 and 83.1 kg the day
   *  before at 07:05, and 4.2 kg today at 08:00 (a bag on the scale, which KWAZO must never bring in); the second writer
   *  the same weighing as yesterday's, four seconds later and 50 g lighter, as an app copying it would, which KWAZO must
   *  keep once. */
  private fun writeWeighings() {
    lifecycleScope.launch {
      try {
        val hc = client() ?: return@launch
        if (!hc.permissionController.getGrantedPermissions().containsAll(needed)) {
          ask.launch(needed)
          return@launch
        }
        val zone = ZoneId.systemDefault()
        val scale = Device(Device.TYPE_SCALE, "KWAZO test", if (second) "Second test scale" else "Test scale")
        fun weighing(daysAgo: Long, hour: Int, minute: Int, second: Long, kg: Double, key: String): WeightRecord {
          val at = LocalDate.now(zone).minusDays(daysAgo).atTime(hour, minute).atZone(zone).toInstant().plusSeconds(second)
          // The same key again replaces the weighing instead of adding a second one.
          return WeightRecord(at, zone.rules.getOffset(at), Mass.kilograms(kg), Metadata.autoRecorded(scale, key, 1))
        }
        val records = if (second) {
          listOf(weighing(1, 7, 10, 4, 82.55, "kwazo-test-weight-two-1"))
        } else {
          listOf(weighing(1, 7, 10, 0, 82.6, "kwazo-test-weight-1"), weighing(2, 7, 5, 0, 83.1, "kwazo-test-weight-2"), weighing(0, 8, 0, 0, 4.2, "kwazo-test-weight-bag"))
        }
        hc.insertRecords(records)
        say("Written: weighings, ${weighingsLabel()}.")
      } catch (e: Exception) {
        say("Not written: ${e.message}")
      }
    }
  }

  private fun gymLabel(): String =
    if (second) "a copy of writer 1's strength training, 20 s later" else "strength training yesterday 07:30, yoga the day before, a walk"

  /** Made-up gym workouts as a watch's app writes them (40d): this writer Strength training yesterday from 07:30 for 50
   *  minutes, with its heart rate every 5 seconds and 310 active calories; Yoga titled "Evening flow" the day before at 18:00
   *  for 45 minutes, with neither; and a 40-minute walk yesterday at 12:00, which KWAZO must never bring in as a gym workout.
   *  The second writer the same strength training 20 seconds later and a minute shorter, as an app copying it would, which
   *  KWAZO must keep once. */
  private fun writeGym() {
    lifecycleScope.launch {
      try {
        val hc = client() ?: return@launch
        if (!hc.permissionController.getGrantedPermissions().containsAll(needed)) {
          ask.launch(needed)
          return@launch
        }
        val zone = ZoneId.systemDefault()
        val watch = Device(Device.TYPE_WATCH, "KWAZO test", if (second) "Second test watch" else "Test watch")
        fun at(daysAgo: Long, hour: Int, minute: Int): Instant = LocalDate.now(zone).minusDays(daysAgo).atTime(hour, minute).atZone(zone).toInstant()
        // The same key again replaces the workout instead of adding a second one.
        fun session(start: Instant, minutes: Long, type: Int, title: String?, key: String): ExerciseSessionRecord {
          val offset = zone.rules.getOffset(start)
          return ExerciseSessionRecord(
            startTime = start,
            startZoneOffset = offset,
            endTime = start.plusSeconds(minutes * 60),
            endZoneOffset = offset,
            metadata = Metadata.activelyRecorded(watch, key, 1),
            exerciseType = type,
            title = title,
            notes = null,
            segments = emptyList(),
            laps = emptyList(),
            exerciseRoute = null,
            plannedExerciseSessionId = null,
          )
        }
        val records: List<Record> = if (second) {
          listOf(session(at(1, 7, 30).plusSeconds(20), 49, ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING, null, "kwazo-test-gym-two-1"))
        } else {
          val start = at(1, 7, 30)
          val offset = zone.rules.getOffset(start)
          val end = start.plusSeconds(50 * 60)
          // 110 to 150 beats a minute, rising and falling with each set.
          val beats = (0 until 50 * 60 step 5).map { s -> HeartRateRecord.Sample(start.plusSeconds(s.toLong()), (130 + 20 * sin(2 * PI * s / 240.0)).toLong()) }
          listOf(
            session(start, 50, ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING, null, "kwazo-test-gym-1"),
            HeartRateRecord(start, offset, end, offset, beats, Metadata.activelyRecorded(watch, "kwazo-test-gym-1-heart", 1)),
            ActiveCaloriesBurnedRecord(start, offset, end, offset, Energy.kilocalories(310.0), Metadata.activelyRecorded(watch, "kwazo-test-gym-1-kcal", 1)),
            session(at(2, 18, 0), 45, ExerciseSessionRecord.EXERCISE_TYPE_YOGA, "Evening flow", "kwazo-test-gym-2"),
            session(at(1, 12, 0), 40, ExerciseSessionRecord.EXERCISE_TYPE_WALKING, null, "kwazo-test-walk-1"),
          )
        }
        hc.insertRecords(records)
        say("Written: gym workouts, ${gymLabel()}.")
      } catch (e: Exception) {
        say("Not written: ${e.message}")
      }
    }
  }

  /** An ellipse around the park's middle, once round in 30 minutes, a place every 3 seconds. */
  private fun routeOf(run: TestRun, start: Instant): List<ExerciseRoute.Location> =
    (0 until SECONDS / EVERY_S).map { i ->
      val s = i * EVERY_S
      val turn = 2 * PI * s / SECONDS
      val lat = run.lat + run.northM * sin(turn) / 111_320.0
      val lng = run.lng + run.eastM * cos(turn) / (111_320.0 * cos(run.lat * PI / 180))
      ExerciseRoute.Location(start.plusSeconds(s.toLong()), lat, lng, Length.meters(5.0), null, null)
    }

  /** Health Connect keeps an app's records after the app is gone: this takes back everything this app wrote. */
  private fun removeAll() {
    lifecycleScope.launch {
      try {
        val hc = client() ?: return@launch
        val all = TimeRangeFilter.between(Instant.now().minus(400, ChronoUnit.DAYS), Instant.now().plus(1, ChronoUnit.DAYS))
        hc.deleteRecords(ExerciseSessionRecord::class, all)
        hc.deleteRecords(DistanceRecord::class, all)
        hc.deleteRecords(StepsRecord::class, all)
        hc.deleteRecords(WeightRecord::class, all)
        hc.deleteRecords(HeartRateRecord::class, all)
        hc.deleteRecords(ActiveCaloriesBurnedRecord::class, all)
        say("Removed every test run, step, weighing and workout this app wrote.")
      } catch (e: Exception) {
        say("Not removed: ${e.message}")
      }
    }
  }
}
