import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STORE, configFor, copyFor, storeConfig } from "../app.config";

// Runs from a watch through Health Connect (ROADMAP Stage 5 item 40a): what the app's Android code asks of the phone.
// GitHub never builds the app, so what would reach people if it slipped is held here: the app reads, and only a run's
// own numbers (never sleep, heart rate variability, or writing anything: ROADMAP item 40, Kd 2026-11-12), never in the
// background, with Google's library pinned, and every build lets that library in. Steps (40b) are read as Health Connect's
// own total for each day, asked for on their own, never as the apps' records added up here. Weight (40c) is read as each
// weighing a scale's app saved, in kilograms, with the app that saved it.

const mobile = join(__dirname, "..");
const MODULE = join(mobile, "modules", "health-connect", "android");
const text = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const manifest = text(join(MODULE, "src", "main", "AndroidManifest.xml"));
const kotlin = text(join(MODULE, "src", "main", "java", "expo", "modules", "healthconnect", "HealthConnectModule.kt"));

const require = createRequire(import.meta.url);
interface Manifest {
  $?: Record<string, string>;
  "uses-sdk"?: { $?: Record<string, string> }[];
}
const plugin = require(join(mobile, "plugins", "healthConnect.js")) as { withLibraryLetIn: (m: Manifest) => Manifest };

describe("what the app may read from Health Connect", () => {
  it("asks for a run's session, route, distance, heart rate and active calories, steps and weight, and nothing else", () => {
    const asked = [...manifest.matchAll(/uses-permission android:name="([^"]+)"/g)].map((m) => m[1]);
    expect(asked).toEqual([
      "android.permission.health.READ_EXERCISE",
      "android.permission.health.READ_EXERCISE_ROUTES",
      "android.permission.health.READ_DISTANCE",
      "android.permission.health.READ_HEART_RATE",
      "android.permission.health.READ_ACTIVE_CALORIES_BURNED",
      "android.permission.health.READ_STEPS",
      "android.permission.health.READ_WEIGHT",
    ]);
  });

  it("never writes to Health Connect, never reads in the background or past its 30 days, and never asks for sleep or heart rate variability", () => {
    for (const words of [/WRITE_/, /IN_BACKGROUND/, /HEALTH_DATA_HISTORY/, /READ_SLEEP|SleepSessionRecord/, /HEART_RATE_VARIABILITY|HeartRateVariability/, /insertRecords|updateRecords|deleteRecords/]) {
      expect(manifest).not.toMatch(words);
      expect(kotlin).not.toMatch(words);
    }
  });

  it("the Android code asks for the same five the manifest names for runs; Set up asks for them, Steps and Weight in one box, Steps only where the phone counts them; Allow asks for each alone", () => {
    expect(kotlin).toContain("val PERMISSIONS = setOf(READ_EXERCISE, READ_EXERCISE_ROUTES, READ_DISTANCE, READ_HEART_RATE, READ_ACTIVE_CALORIES)");
    expect(kotlin).toContain("private val READ_STEPS = HealthPermission.getReadPermission(StepsRecord::class)");
    expect(kotlin).toContain("val STEPS = setOf(READ_STEPS)");
    expect(kotlin).toContain(
      'AsyncFunction("askAll") { promise: Promise -> ask(promise, if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) PERMISSIONS + STEPS + WEIGHT else PERMISSIONS + WEIGHT, ALL_KEY) }.runOnQueue(Queues.MAIN)',
    );
    expect(kotlin).toContain('AsyncFunction("askSteps") { promise: Promise -> ask(promise, STEPS, STEPS_KEY) }.runOnQueue(Queues.MAIN)');
    expect(kotlin).toContain("private val READ_WEIGHT = HealthPermission.getReadPermission(WeightRecord::class)");
    expect(kotlin).toContain("val WEIGHT = setOf(READ_WEIGHT)");
    expect(kotlin).toContain('AsyncFunction("askWeight") { promise: Promise -> ask(promise, WEIGHT, WEIGHT_KEY) }.runOnQueue(Queues.MAIN)');
    // Each box its own key in the screen's registry: two boxes never answer each other.
    const keys = [...kotlin.matchAll(/private const val (\w+_KEY) = "([^"]+)"/g)].map((m) => m[2]);
    expect(keys).toHaveLength(5);
    expect(new Set(keys).size).toBe(5);
  });

  // The job's worst thing on the phone: a walk the phone and a watch both saw, counted twice. Health Connect's own total
  // counts each step once, in the order the person gave the apps there; adding up the apps' steps records would not.
  it("Disconnect takes back everything, and says while Health Connect waits for the app to close to do it, for the whole process", () => {
    expect(kotlin).toContain("controller.revokeAllPermissions()");
    expect(kotlin).toContain("revokePending = controller.getGrantedPermissions().any { it in PERMISSIONS || it in STEPS || it in WEIGHT }");
    expect(kotlin).toContain('Function("disconnectPending") { revokePending }');
    expect(kotlin).toMatch(/companion object \{[^}]*@Volatile private var revokePending = false/);
  });

  it("a day's steps are Health Connect's own total, day by day in the phone's days; the steps records are never read", () => {
    expect(kotlin).toContain("client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(metrics = setOf(StepsRecord.COUNT_TOTAL), timeRangeFilter = range, timeRangeSlicer = Period.ofDays(1)))");
    expect(kotlin).toContain("TimeRangeFilter.between(today.minusDays((count - 1).toLong()).atStartOfDay(), today.plusDays(1).atStartOfDay())");
    expect(kotlin).not.toMatch(/ReadRecordsRequest\(\s*StepsRecord|ReadRecordsRequest<StepsRecord>|readRecords\(\s*ReadRecordsRequest\(StepsRecord/);
    expect(kotlin).not.toMatch(/StepsRecord::class,/);
    // Steps on Android 14 and later only: older phones do not count their own steps in Health Connect.
    expect(kotlin).toContain('Function("stepsStatus") { if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) "none" else status(context) }');
  });

  it("a weighing is read only where Weight is allowed, in kilograms, never KWAZO's own, with the app that saved it", () => {
    expect(kotlin).toContain("if (READ_WEIGHT !in client.permissionController.getGrantedPermissions()) return null");
    // Newest first, then the most kept: past it, the oldest are left out (round one L5).
    expect(kotlin).toContain("readAll(client, WeightRecord::class, range, emptySet(), MOST_WEIGHINGS, ascending = false)");
    expect(kotlin).toContain("ReadRecordsRequest(type, range, dataOriginFilter = origin, ascendingOrder = ascending, pageToken = token)");
    expect(kotlin).toMatch(/\.filter \{ it\.metadata\.dataOrigin\.packageName != own \}\s*\.take\(MOST_WEIGHINGS\)\s*\.sortedBy \{ it\.time \}/);
    expect(kotlin).toContain(".filter { it.metadata.dataOrigin.packageName != own }");
    expect(kotlin).toContain("listOf(it.metadata.id, it.time.toEpochMilli().toDouble(), it.weight.inKilograms, pkg, names.getOrPut(pkg) { appName(pkg) })");
    expect(kotlin).not.toMatch(/inPounds/);
  });

  it("Health Connect's privacy policy link is answered (Android never shows its box without it)", () => {
    expect(manifest).toContain('<action android:name="androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE" />');
    expect(manifest).toContain('<category android:name="android.intent.category.HEALTH_PERMISSIONS" />');
    expect(manifest).toContain('android:permission="android.permission.START_VIEW_PERMISSION_USAGE"');
  });

  // 40a's walk on Kd's Android 15 phone: Connect opened nothing. The ask was started as an intent of its own, which only
  // Android 9 to 13 can open ("START_INTENT_NOT_RESOLVED" in the phone's log); from Android 14 the permissions are
  // Android's own and are asked through the screen's result registry, which serves both.
  it("asks through the screen's own result registry, on the main thread, never with an intent started on its own", () => {
    expect(kotlin).toContain("activity.activityResultRegistry.register(key, PermissionController.createRequestPermissionResultContract())");
    expect(kotlin).toContain('AsyncFunction("ask") { promise: Promise -> ask(promise, PERMISSIONS, ASK_KEY) }.runOnQueue(Queues.MAIN)');
    expect(kotlin).not.toMatch(/startActivityForResult|createRequestPermissionResultContract\(\)\.createIntent/);
  });

  // The same walk: "Health Connect settings" threw ("Permission Denial" on MANAGE_HEALTH_PERMISSIONS, a page only
  // Android's own apps may open) and would have closed the store app.
  it("opens only the settings page any app may open, and a refusal is never thrown", () => {
    expect(kotlin).not.toMatch(/Intent\("android\.health\.connect\.action\.MANAGE_HEALTH_PERMISSIONS"/);
    expect(kotlin).toContain("private fun openSettings(): Boolean = start(Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS))");
    expect(kotlin).toMatch(/catch \(_: ActivityNotFoundException\) \{\n\s+false\n\s+\} catch \(_: SecurityException\) \{\n\s+false\n/);
  });

  it("Google's library is pinned to one version", () => {
    const lines = text(join(MODULE, "build.gradle"))
      .split("\n")
      .filter((l) => l.includes("androidx.health"));
    expect(lines.map((l) => l.trim())).toEqual(['implementation "androidx.health.connect:connect-client:1.1.0"']);
  });
});

describe("every build lets Google's library into an app that runs from Android 7", () => {
  it("every folder's copy and the store's app", () => {
    for (const key of ["feature1", "feature2", "exercise1", "exercise2"]) {
      expect(configFor(copyFor(key)).plugins).toContain("./plugins/healthConnect.js");
    }
    expect(storeConfig({ KWAZO_VERSION_CODE: "7" }, [STORE.applicationId]).plugins).toContain("./plugins/healthConnect.js");
  });

  it("names the library once, beside any other already named, however often it runs", () => {
    const done = plugin.withLibraryLetIn(plugin.withLibraryLetIn({ $: {}, "uses-sdk": [{ $: { "tools:overrideLibrary": "some.other.lib" } }] }));
    expect(done.$?.["xmlns:tools"]).toBe("http://schemas.android.com/tools");
    expect(done["uses-sdk"]?.[0]?.$?.["tools:overrideLibrary"]).toBe("some.other.lib,androidx.health.connect.client");
    const fresh = plugin.withLibraryLetIn({});
    expect(fresh["uses-sdk"]?.[0]?.$?.["tools:overrideLibrary"]).toBe("androidx.health.connect.client");
  });
});
