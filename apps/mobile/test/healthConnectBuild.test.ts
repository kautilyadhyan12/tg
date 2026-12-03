import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { STORE, configFor, copyFor, storeConfig } from "../app.config";

// Runs from a watch through Health Connect (ROADMAP Stage 5 item 40a): what the app's Android code asks of the phone.
// GitHub never builds the app, so what would reach people if it slipped is held here: the app reads, and only a run's
// own numbers (never sleep, heart rate variability, or writing anything: ROADMAP item 40, Kd 2026-11-12), never in the
// background, with Google's library pinned, and every build lets that library in.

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
  it("asks for a run's session, route, distance, heart rate and active calories, and nothing else", () => {
    const asked = [...manifest.matchAll(/uses-permission android:name="([^"]+)"/g)].map((m) => m[1]);
    expect(asked).toEqual([
      "android.permission.health.READ_EXERCISE",
      "android.permission.health.READ_EXERCISE_ROUTES",
      "android.permission.health.READ_DISTANCE",
      "android.permission.health.READ_HEART_RATE",
      "android.permission.health.READ_ACTIVE_CALORIES_BURNED",
    ]);
  });

  it("never writes to Health Connect, never reads in the background or past its 30 days, and never asks for sleep or heart rate variability", () => {
    for (const words of [/WRITE_/, /IN_BACKGROUND/, /HEALTH_DATA_HISTORY/, /READ_SLEEP|SleepSessionRecord/, /HEART_RATE_VARIABILITY|HeartRateVariability/, /insertRecords|updateRecords|deleteRecords/]) {
      expect(manifest).not.toMatch(words);
      expect(kotlin).not.toMatch(words);
    }
  });

  it("the Android code asks for the same five the manifest names", () => {
    expect(kotlin).toContain("val PERMISSIONS = setOf(READ_EXERCISE, READ_EXERCISE_ROUTES, READ_DISTANCE, READ_HEART_RATE, READ_ACTIVE_CALORIES)");
  });

  it("Health Connect's privacy policy link is answered (Android never shows its box without it)", () => {
    expect(manifest).toContain('<action android:name="androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE" />');
    expect(manifest).toContain('<category android:name="android.intent.category.HEALTH_PERMISSIONS" />');
    expect(manifest).toContain('android:permission="android.permission.START_VIEW_PERMISSION_USAGE"');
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
