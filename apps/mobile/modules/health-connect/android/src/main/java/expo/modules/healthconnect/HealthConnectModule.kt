package expo.modules.healthconnect

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.RemoteException
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResultLauncher
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.contracts.ExerciseRouteRequestContract
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseRoute
import androidx.health.connect.client.records.ExerciseRouteResult
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateRecord
import androidx.health.connect.client.records.Record
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.records.metadata.DataOrigin
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import expo.modules.kotlin.Promise
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.time.Instant
import java.time.LocalDate
import java.time.Period
import kotlin.reflect.KClass

// Runs from a watch through Health Connect (ROADMAP Stage 5 item 40a). Somebody runs with only their watch; the
// watch's own app (Garmin Connect, Samsung Health, Fitbit, ...) puts the run into Android's Health Connect; this reads
// it so the app can bring it into Your runs.
//
// Written here on Google's own library (androidx.health.connect:connect-client), as the run's voice and the heart rate
// monitor are written here, rather than taken from a package. It only reads and hands over: which sessions are runs,
// which distance is a run's and what is sent are decided by the app's own code (packages/shared/src/appRuns.ts), where
// they are tested. Nothing here writes to Health Connect, and nothing reads in the background.
//
// `sessions` lists the sessions in a stretch of time, light (no route); `session` reads one whole: its route, its
// segments, and the heart rate, distance and active calories ITS OWN app wrote over its time (another app's numbers for
// the same minutes are never mixed in). `askRoute` (40a-ii, Show map on a run's page) opens Android's own box asking the
// person to share one session's route, where Health Connect asks before every route.
//
// Steps (40b): on Android 14 and later Health Connect counts the phone's own steps once an app may read them, and holds a
// watch's. `stepDays` asks Health Connect for each day's TOTAL (its aggregate, which counts a step once whichever app saw
// it, in the order the person gave the apps there); the steps records are never read and added up here, which would count
// a walk twice when the phone and a watch both saw it. Steps are asked for with runs at Set up (`askAll`), and on their
// own (`askSteps`) where they were left off.
//
// Weight (40c): the weighings a smart scale's app (Withings, Renpho, Eufy, Fitbit, ...) saved in Health Connect, each with
// its time, its weight in kilograms and the app that saved it. Which are brought in, and which are one weighing told
// twice, is decided by the app's own code and the server (packages/shared/src/weighIns.ts). Asked for with runs and steps
// at Set up (`askAll`), and on its own (`askWeight`) on Body, where it was left off or never asked.
class HealthConnectModule : Module() {
  private val context: Context?
    get() = appContext.reactContext?.applicationContext

  /** The ask Android is showing now, answered when its box closes, and what it asked for (runs' or steps'). */
  private var asking: Promise? = null
  private var askingFor: Set<String> = emptySet()

  /** The screen's own way to ask, kept only while its box is up. */
  private var asker: ActivityResultLauncher<Set<String>>? = null

  /** The route ask Android is showing now (40a-ii), answered when its box closes, and the screen's way to ask it. */
  private var routeAsking: Promise? = null
  private var routeAsker: ActivityResultLauncher<String>? = null

  override fun definition() = ModuleDefinition {
    Name("HealthConnect")

    /** "available"; "update" (Health Connect to install or update from Google Play); "none" (this phone cannot). */
    Function("status") { status(context) }

    /** This app's own package name: a session it wrote itself is never brought in. */
    Function("ownApp") { context?.packageName ?: "" }

    /** The permissions the person has allowed, of those this app asks for (runs' and steps'). */
    AsyncFunction("granted") Coroutine { ->
      val client = client() ?: return@Coroutine emptyList<String>()
      client.permissionController.getGrantedPermissions().filter { it in PERMISSIONS || it in STEPS || it in WEIGHT }.toList()
    }

    /** Whether this phone can count steps through Health Connect (40b): "available" on Android 14 and later with Health
     *  Connect on it, "update" where it is to be updated, "none" otherwise (older Android needs a second way of counting,
     *  which is not built: Kd, 2026-11-27). */
    Function("stepsStatus") { if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) "none" else status(context) }

    /** Android's own box asking for Steps alone (40b: Allow, where steps were left off); answered with what was allowed
     *  when it closes. */
    AsyncFunction("askSteps") { promise: Promise -> ask(promise, STEPS, STEPS_KEY) }.runOnQueue(Queues.MAIN)

    /** Set up (40b; Kd, 2026-12-04: one Set up for runs and steps; 40c: and weight): Android's own box, once, for
     *  everything KWAZO reads, a switch each; steps only where the phone counts them (Android 14 and later). Answered
     *  with what was allowed. */
    AsyncFunction("askAll") { promise: Promise -> ask(promise, if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) PERMISSIONS + STEPS + WEIGHT else PERMISSIONS + WEIGHT, ALL_KEY) }.runOnQueue(Queues.MAIN)

    /** Android's own box asking for Weight alone (40c: Allow on Body, where weight was left off or never asked);
     *  answered with what was allowed when it closes. */
    AsyncFunction("askWeight") { promise: Promise -> ask(promise, WEIGHT, WEIGHT_KEY) }.runOnQueue(Queues.MAIN)

    /** The weighings saved between two times (epoch ms), oldest first, as `phoneWeighInsSchema`: `[id, time (ms),
     *  kilograms, the app's package, the app's name or null]`. Null where weight may not be read. */
    AsyncFunction("weighIns") Coroutine { fromMs: Double, toMs: Double -> weighIns(fromMs, toMs) }

    /** Each of the last `days` days' total steps (today the last), as `phoneStepDaysSchema`: `[day, total]`, the day as
     *  the phone names it ("2026-12-03"), a day no app has steps for left out. Null where steps may not be read. */
    AsyncFunction("stepDays") Coroutine { days: Int -> stepDays(days) }

    /** Health Connect's own box asking for PERMISSIONS alone (Allow, where runs were left off); answered with those allowed
     *  when it closes. Android shows nothing after the person has said no twice: the answer is then the same as before,
     *  and the app offers Health Connect's own settings. */
    AsyncFunction("ask") { promise: Promise -> ask(promise, PERMISSIONS, ASK_KEY) }.runOnQueue(Queues.MAIN)

    /** The sessions that began between the two times (epoch ms), oldest first, each as `phoneAppSessionSchema`. */
    AsyncFunction("sessions") Coroutine { fromMs: Double, toMs: Double -> sessions(fromMs, toMs) }

    /** One session whole, as `phoneAppRunSchema`; null where it is gone. */
    AsyncFunction("session") Coroutine { id: String -> session(id) }

    /** Android's own box asking the person to share one session's route (40a-ii): its places, as `phoneRouteSchema`, when
     *  they allow it; null where they do not, close the box, or it has none. Nothing is kept here: Android hands the route
     *  over once, and the app keeps it until the server has it. */
    AsyncFunction("askRoute") { id: String, promise: Promise -> askRoute(id, promise) }.runOnQueue(Queues.MAIN)

    /** Takes back every permission the person gave this app (Disconnect). Runs already brought in stay. On Android 14 and
     *  later Health Connect takes them back only when the app's process ends: until then it still says they are allowed,
     *  and asking again shows no box and is undone when the app closes, so Set up waits for the app to be opened again. */
    AsyncFunction("disconnect") Coroutine { ->
      val controller = client()?.permissionController ?: return@Coroutine true
      controller.revokeAllPermissions()
      revokePending = controller.getGrantedPermissions().any { it in PERMISSIONS || it in STEPS || it in WEIGHT }
      true
    }

    /** Whether a Disconnect is waiting for the app to close before Health Connect takes its permissions back. */
    Function("disconnectPending") { revokePending }

    /** Health Connect's own page for this app, where the person sees and changes what it may read. */
    Function("openSettings") { openSettings() }

    /** Google Play's page for Health Connect, to install or update it. */
    Function("openStore") { openStore() }

    /** The Privacy Policy's address, for Health Connect's "Read privacy policy" link (PrivacyPolicyActivity). */
    Function("setPrivacyUrl") { url: String ->
      context?.getSharedPreferences(PREFS, Context.MODE_PRIVATE)?.edit()?.putString(PRIVACY_URL, url)?.apply()
      true
    }

    // The screen went away with the box up (the phone closed it): the ask is answered with nothing, and the person
    // presses Connect again.
    OnActivityDestroys {
      answer(emptySet())
      routeAnswer(null)
    }
  }

  private fun status(ctx: Context?): String {
    if (ctx == null) return "none"
    return when (HealthConnectClient.getSdkStatus(ctx)) {
      HealthConnectClient.SDK_AVAILABLE -> "available"
      HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "update"
      else -> "none"
    }
  }

  /** The client, only where Health Connect is on the phone: never touched otherwise (it needs Android 9). */
  private fun client(): HealthConnectClient? {
    val ctx = context ?: return null
    if (status(ctx) != "available") return null
    return HealthConnectClient.getOrCreate(ctx)
  }

  // Asked through the screen's own result registry, as Google's contract is meant to be used: on Android 14 and later
  // Health Connect's permissions are Android's own, asked with the screen's permission request (an intent started on
  // its own finds nothing there, and nothing opens); on Android 9 to 13 the registry opens Health Connect's box.
  private fun ask(promise: Promise, wanted: Set<String>, key: String) {
    val ctx = context
    val activity = appContext.currentActivity as? ComponentActivity
    if (ctx == null || activity == null || status(ctx) != "available") {
      promise.resolve(emptyList<String>())
      return
    }
    // A second press while the box is up answers the first with nothing: only the newest is waited for.
    answer(emptySet())
    asking = promise
    askingFor = wanted
    try {
      val next = activity.activityResultRegistry.register(key, PermissionController.createRequestPermissionResultContract()) { allowed ->
        answer(allowed)
      }
      asker = next
      next.launch(wanted)
    } catch (_: Exception) {
      answer(emptySet())
    }
  }

  /** Answers the ask waiting, if any, with those it asked for that were allowed, and lets go of the screen's registry. */
  private fun answer(allowed: Set<String>) {
    asker?.unregister()
    asker = null
    val waiting = asking ?: return
    val wanted = askingFor
    asking = null
    askingFor = emptySet()
    waiting.resolve(allowed.filter { it in wanted }.toList())
  }

  // Asked through the screen's own result registry, as the permissions are: Google's contract opens Android's own box
  // on Android 14 and later, and Health Connect's on Android 9 to 13.
  private fun askRoute(id: String, promise: Promise) {
    val ctx = context
    val activity = appContext.currentActivity as? ComponentActivity
    if (ctx == null || activity == null || id.isEmpty() || status(ctx) != "available") {
      promise.resolve(null)
      return
    }
    // A second press while the box is up answers the first with nothing: only the newest is waited for.
    routeAnswer(null)
    routeAsking = promise
    try {
      val next = activity.activityResultRegistry.register(ROUTE_KEY, ExerciseRouteRequestContract()) { route -> routeAnswer(route) }
      routeAsker = next
      next.launch(id)
    } catch (_: Exception) {
      routeAnswer(null)
    }
  }

  /** Answers the route ask waiting, if any, with its places, and lets go of the screen's registry. */
  private fun routeAnswer(route: ExerciseRoute?) {
    routeAsker?.unregister()
    routeAsker = null
    val waiting = routeAsking ?: return
    routeAsking = null
    waiting.resolve(route?.route?.map { listOf(it.time.toEpochMilli().toDouble(), it.latitude, it.longitude, it.horizontalAccuracy?.inMeters) })
  }

  /** Every page of a read, up to `most` records; oldest first, or newest first where `ascending` is false. */
  private suspend fun <T : Record> readAll(client: HealthConnectClient, type: KClass<T>, range: TimeRangeFilter, origin: Set<DataOrigin>, most: Int, ascending: Boolean = true): List<T> {
    val out = mutableListOf<T>()
    var token: String? = null
    do {
      val page = client.readRecords(ReadRecordsRequest(type, range, dataOriginFilter = origin, ascendingOrder = ascending, pageToken = token))
      out.addAll(page.records)
      token = page.pageToken
    } while (token != null && out.size < most)
    return out
  }

  private fun appName(pkg: String): String? {
    val pm = context?.packageManager ?: return null
    return try {
      pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)).toString()
    } catch (_: PackageManager.NameNotFoundException) {
      null
    }
  }

  private fun header(s: ExerciseSessionRecord): MutableMap<String, Any?> {
    val pkg = s.metadata.dataOrigin.packageName
    return mutableMapOf(
      "id" to s.metadata.id,
      "app" to pkg,
      "appName" to appName(pkg),
      "type" to s.exerciseType,
      "title" to s.title,
      "startMs" to s.startTime.toEpochMilli().toDouble(),
      "endMs" to s.endTime.toEpochMilli().toDouble(),
      "route" to when (s.exerciseRouteResult) {
        is ExerciseRouteResult.Data -> "data"
        is ExerciseRouteResult.ConsentRequired -> "consent"
        else -> "none"
      },
    )
  }

  private suspend fun sessions(fromMs: Double, toMs: Double): List<Map<String, Any?>> {
    val client = client() ?: return emptyList()
    if (READ_EXERCISE !in client.permissionController.getGrantedPermissions()) return emptyList()
    val range = TimeRangeFilter.between(Instant.ofEpochMilli(fromMs.toLong()), Instant.ofEpochMilli(toMs.toLong()))
    return readAll(client, ExerciseSessionRecord::class, range, emptySet(), MOST_SESSIONS).map { header(it) }
  }

  // Google's library says a record that is not there (deleted since it was listed) with these words on Android 14 and later,
  // and as an id it does not know before that (connect-client 1.1.0, read from the library itself). Anything else is Health
  // Connect not answering now: the app is told so and tries again, never "no new runs" (40f, L13).
  private fun isGone(e: Exception): Boolean = e is IllegalArgumentException || (e is RemoteException && e.message == "No records")

  private suspend fun session(id: String): Map<String, Any?>? {
    val client = client() ?: return null
    val granted = client.permissionController.getGrantedPermissions()
    if (READ_EXERCISE !in granted) return null
    val s = try {
      client.readRecord(ExerciseSessionRecord::class, id).record
    } catch (e: Exception) {
      if (!isGone(e)) throw e
      return null
    }
    val origin = setOf(s.metadata.dataOrigin)
    val range = TimeRangeFilter.between(s.startTime, s.endTime)
    val out = header(s)
    val route = s.exerciseRouteResult
    out["points"] = if (route is ExerciseRouteResult.Data) {
      route.exerciseRoute.route.map { listOf(it.time.toEpochMilli().toDouble(), it.latitude, it.longitude, it.horizontalAccuracy?.inMeters) }
    } else {
      emptyList<List<Any?>>()
    }
    out["segments"] = s.segments.map { listOf(it.startTime.toEpochMilli().toDouble(), it.endTime.toEpochMilli().toDouble(), it.segmentType) }
    out["heart"] = if (READ_HEART_RATE in granted) {
      readAll(client, HeartRateRecord::class, range, origin, MOST_RECORDS).flatMap { r -> r.samples.map { listOf(it.time.toEpochMilli().toDouble(), it.beatsPerMinute.toDouble()) } }
    } else {
      emptyList<List<Any?>>()
    }
    out["distance"] = if (READ_DISTANCE in granted) {
      readAll(client, DistanceRecord::class, range, origin, MOST_RECORDS).map { listOf(it.startTime.toEpochMilli().toDouble(), it.endTime.toEpochMilli().toDouble(), it.distance.inMeters) }
    } else {
      emptyList<List<Any?>>()
    }
    out["kcal"] = if (READ_ACTIVE_CALORIES in granted) {
      readAll(client, ActiveCaloriesBurnedRecord::class, range, origin, MOST_RECORDS).map { listOf(it.startTime.toEpochMilli().toDouble(), it.endTime.toEpochMilli().toDouble(), it.energy.inKilocalories) }
    } else {
      emptyList<List<Any?>>()
    }
    return out
  }

  // Health Connect's own total for each day, in the phone's own days (LocalDateTime: Google's library refuses Instant for
  // days). A day with no steps from any app has no total and is left out.
  private suspend fun stepDays(days: Int): List<List<Any>>? {
    val client = client() ?: return null
    if (READ_STEPS !in client.permissionController.getGrantedPermissions()) return null
    val count = days.coerceIn(1, MOST_STEP_DAYS)
    val today = LocalDate.now()
    val range = TimeRangeFilter.between(today.minusDays((count - 1).toLong()).atStartOfDay(), today.plusDays(1).atStartOfDay())
    val rows = client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(metrics = setOf(StepsRecord.COUNT_TOTAL), timeRangeFilter = range, timeRangeSlicer = Period.ofDays(1)))
    return rows.mapNotNull { row ->
      val total = row.result[StepsRecord.COUNT_TOTAL] ?: return@mapNotNull null
      listOf(row.startTime.toLocalDate().toString(), total.toDouble())
    }
  }

  // Every weighing in the time asked, from every app but this one (KWAZO writes nothing, but a copy of KWAZO that did would
  // never be read back as a scale). Kilograms as Health Connect keeps them, never a unit the scale's app showed.
  private suspend fun weighIns(fromMs: Double, toMs: Double): List<List<Any?>>? {
    val client = client() ?: return null
    if (READ_WEIGHT !in client.permissionController.getGrantedPermissions()) return null
    val range = TimeRangeFilter.between(Instant.ofEpochMilli(fromMs.toLong()), Instant.ofEpochMilli(toMs.toLong()))
    val own = context?.packageName
    val names = mutableMapOf<String, String?>()
    // Newest first, so that past the most it is the oldest that is left out, never today's weighing (round one L5).
    return readAll(client, WeightRecord::class, range, emptySet(), MOST_WEIGHINGS, ascending = false)
      .filter { it.metadata.dataOrigin.packageName != own }
      .take(MOST_WEIGHINGS)
      .sortedBy { it.time }
      .map {
        val pkg = it.metadata.dataOrigin.packageName
        listOf(it.metadata.id, it.time.toEpochMilli().toDouble(), it.weight.inKilograms, pkg, names.getOrPut(pkg) { appName(pkg) })
      }
  }

  // A page the phone has not got, or will not open for this app, is answered with false and never thrown: a press on
  // the box must never close the app.
  private fun start(intent: Intent): Boolean {
    val activity = appContext.currentActivity
    return try {
      if (activity != null) {
        activity.startActivity(intent)
      } else {
        val ctx = context ?: return false
        ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
      true
    } catch (_: ActivityNotFoundException) {
      false
    } catch (_: SecurityException) {
      false
    }
  }

  // Health Connect's own settings, the page Google's library names for every Android (from 14 its main page). The page
  // for one app alone (MANAGE_HEALTH_PERMISSIONS) opens for Android's own apps only: 40a's walk on Kd's Android 15 phone
  // was refused it ("Permission Denial"). From the main page, App permissions lists this app.
  private fun openSettings(): Boolean = start(Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS))

  private fun openStore(): Boolean {
    val play = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$PROVIDER&url=healthconnect%3A%2F%2Fonboarding")).setPackage("com.android.vending")
    return start(play) || start(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=$PROVIDER")))
  }

  companion object {
    /** Kept for the life of the app's process, as Health Connect's waiting Disconnect is, whoever is signed in. */
    @Volatile private var revokePending = false

    const val PREFS = "kwazo.health_connect"
    const val PRIVACY_URL = "privacy_url"
    private const val ASK_KEY = "kwazo.health_connect.ask"
    private const val ROUTE_KEY = "kwazo.health_connect.route"
    private const val STEPS_KEY = "kwazo.health_connect.steps"
    private const val ALL_KEY = "kwazo.health_connect.all"
    private const val WEIGHT_KEY = "kwazo.health_connect.weight"
    /** As `WEIGH_INS_READ_MOST` in packages/shared/src/weighIns.ts: several a day for 30 days, with room. */
    private const val MOST_WEIGHINGS = 2000
    private const val MOST_STEP_DAYS = 31
    private const val PROVIDER = "com.google.android.apps.healthdata"
    private const val MOST_SESSIONS = 5000
    private const val MOST_RECORDS = 50_000

    private val READ_EXERCISE = HealthPermission.getReadPermission(ExerciseSessionRecord::class)
    private val READ_DISTANCE = HealthPermission.getReadPermission(DistanceRecord::class)
    private val READ_HEART_RATE = HealthPermission.getReadPermission(HeartRateRecord::class)
    private val READ_ACTIVE_CALORIES = HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class)

    /** Another app's routes, all at once, where Android offers it (the library names no constant for it); where it does
     *  not, a route Android asks about run by run is not read, and the run comes in with no map. */
    private const val READ_EXERCISE_ROUTES = "android.permission.health.READ_EXERCISE_ROUTES"

    /** All this app ever asks for: runs, their routes, distance, heart rate and active calories. Never sleep, heart rate
     *  variability or anything else (ROADMAP item 40, Kd 2026-11-12). */
    val PERMISSIONS = setOf(READ_EXERCISE, READ_EXERCISE_ROUTES, READ_DISTANCE, READ_HEART_RATE, READ_ACTIVE_CALORIES)

    /** Steps (40b): asked for with runs at Set up (`askAll`), and on their own where they were left off. */
    private val READ_STEPS = HealthPermission.getReadPermission(StepsRecord::class)
    val STEPS = setOf(READ_STEPS)

    /** Weight (40c): asked for with runs and steps at Set up (`askAll`), and on its own on Body. */
    private val READ_WEIGHT = HealthPermission.getReadPermission(WeightRecord::class)
    val WEIGHT = setOf(READ_WEIGHT)
  }
}
