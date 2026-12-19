import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { configFor, copyFor, iphoneStoreConfig, STORE, storeConfig } from "../app.config";

// KWAZO on big screens (ROADMAP Stage 5 21h-iii-a). Google Play asks apps not to lock a big screen upright (its note on
// version 487003), and Android 16 ignores such a lock there anyway. So no build's manifest locks the app's way up
// (plugins/screenTurn.js), modules/screen-turn asks Android for upright on a phone's screen as the app opens and whenever
// the screen changes, and the camera sets itself up again when a big screen turns while it is on. GitHub never builds the
// app, so its Android code is read here; the rule that tells a phone from a big screen is checked on the laptop
// (`tools/check-kotlin.ps1 screen-way`), and the whole on Kd's phone made a tablet and an opened folding phone.
//
// The worst thing it could do to a person: every phone member's app turns on its side when they tilt it. So the
// phone's upright is asked for on every way the app comes to the screen, and the iPhone keeps its own upright.

const mobile = join(__dirname, "..");
const text = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");
const turnCode = join(mobile, "modules", "screen-turn", "android", "src", "main", "java", "expo", "modules", "screenturn");
const pkg = text(join(turnCode, "ScreenTurnPackage.kt"));
const way = text(join(turnCode, "ScreenWay.kt"));
const camera = text(join(mobile, "modules", "pose-camera", "android", "src", "main", "java", "expo", "modules", "posecamera", "PoseCameraView.kt"));

const require = createRequire(import.meta.url);
const plugin = require("../plugins/screenTurn.js") as { withoutLock: (manifest: Manifest) => Manifest; LOCK: string };

interface Activity {
  $: Record<string, string>;
  "intent-filter"?: { action?: { $: Record<string, string> }[]; category?: { $: Record<string, string> }[] }[];
}
interface Manifest {
  manifest: { application?: { activity?: Activity[] }[] };
}

/** A manifest as Expo writes it: the app's main screen, locked upright by `orientation: "portrait"`, and another screen. */
function written(): Manifest {
  return {
    manifest: {
      application: [
        {
          activity: [
            {
              $: { "android:name": ".MainActivity", "android:screenOrientation": "portrait", "android:configChanges": "orientation|screenSize|smallestScreenSize" },
              "intent-filter": [{ action: [{ $: { "android:name": "android.intent.action.MAIN" } }], category: [{ $: { "android:name": "android.intent.category.LAUNCHER" } }] }],
            },
            { $: { "android:name": "com.example.Other", "android:screenOrientation": "portrait" } },
          ],
        },
      ],
    },
  };
}

describe("no build locks Android's way up in its manifest", () => {
  it("takes the lock off the app's main screen, and nothing else of it", () => {
    const out = plugin.withoutLock(written());
    const [main, other] = out.manifest.application?.[0]?.activity ?? [];
    expect(plugin.LOCK).toBe("android:screenOrientation");
    expect(main?.$).toEqual({ "android:name": ".MainActivity", "android:configChanges": "orientation|screenSize|smallestScreenSize" });
    // A screen that is not the app's (a library's own) is not this plugin's to change.
    expect(other?.$["android:screenOrientation"]).toBe("portrait");
  });

  it("runs twice to the same manifest", () => {
    const once = plugin.withoutLock(written());
    expect(plugin.withoutLock(once)).toEqual(once);
  });

  it.each([
    ["a folder's copy", configFor(copyFor("feature1"))],
    ["the store's Android app", storeConfig({ KWAZO_VERSION_CODE: "7" }, [STORE.applicationId])],
    ["the store's iPhone app", iphoneStoreConfig({})],
  ])("%s takes Android's lock off, and keeps the iPhone upright", (_, config) => {
    expect(config.plugins).toContain("./plugins/screenTurn.js");
    // The app's own way up stays: Expo writes it for the iPhone, and an iPhone has no such note (21h-iii-c is the iPad's).
    expect(config.orientation).toBe("portrait");
  });
});

describe("a phone stays upright, asked on every way the app comes to the screen", () => {
  it("is a package Expo links by itself: a file named …Package.kt that is Expo's Package", () => {
    expect(pkg).toMatch(/^package expo\.modules\.screenturn$/m);
    expect(pkg).toMatch(/^import expo\.modules\.core\.interfaces\.Package$/m);
    expect(pkg).toContain("class ScreenTurnPackage : Package {");
    expect(pkg).toContain("override fun createReactActivityLifecycleListeners(activityContext: Context): List<ReactActivityLifecycleListener> =");
  });

  it("asks as the app's screen is made, whenever its screen changes (a folding phone closed), and as it comes back", () => {
    expect(pkg).toMatch(/override fun onCreate\(activity: Activity, savedInstanceState: Bundle\?\) \{\n {4}hold\(activity\)/);
    expect(pkg).toContain("override fun onConfigurationChanged(newConfig: Configuration) = hold(activity)");
    expect(pkg).toContain("activity.registerComponentCallbacks(heard)");
    expect(pkg).toContain("override fun onResume(activity: Activity) = hold(activity)");
    expect(pkg).toContain("activity.unregisterComponentCallbacks(it.second)");
  });

  it("asks upright where the rule says a phone, and any way the person holds it otherwise", () => {
    expect(pkg).toMatch(/if \(keepsUpright\(width, height, activity\.resources\.displayMetrics\.density\)\) \{\n {4}ActivityInfo\.SCREEN_ORIENTATION_PORTRAIT\n {2}\} else \{\n {4}ActivityInfo\.SCREEN_ORIENTATION_FULL_USER\n {2}\}/);
    // The whole screen, never the app's share of it: split screen on a tablet does not lock it upright.
    expect(pkg).toContain("activity.windowManager.maximumWindowMetrics.bounds");
  });

  it("draws its line where Android does: a shorter side of 600 density-free pixels", () => {
    expect(way).toContain("const val BIG_SCREEN_SHORT_SIDE = 600");
    expect(way).toContain("return minOf(widthPx, heightPx) / density < BIG_SCREEN_SHORT_SIDE");
  });
});

describe("the camera follows a big screen turned while it is on", () => {
  it("hears the screen change while it is on the screen, and stops hearing when it leaves, after letting the camera go", () => {
    expect(camera).toContain("displays?.registerDisplayListener(turns, main)");
    expect(camera).toContain("    stop()\n    keepOutOfRecents(false)\n    super.onDetachedFromWindow()\n    displays?.unregisterDisplayListener(turns)\n");
  });

  it("sets itself up again, in a new opening, only when the screen is not the one it was set up for", () => {
    expect(camera).toMatch(/val setUp = open\.screen \?: return\n {6}if \(screenNow\(\) == setUp\) return\n {6}stop\(\)\n {6}if \(wanted\) start\(\)/);
    // Set up for the very turn its pictures are turned by: read once, then kept with the screen it is for.
    expect(camera).toMatch(/val rotation = display\?\.rotation \?: Surface\.ROTATION_0\n {10}screenTurn = rotation \* 90\n[^]*?val analysis = builder\.build\(\)\n[^\n]*\n {10}screen = screenNow\(\)\?\.copy\(first = rotation\)/);
    expect(camera.match(/^\s+screen = /gm)).toHaveLength(1);
  });
});
