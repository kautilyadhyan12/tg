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
const plugin = require("../plugins/screenTurn.js") as {
  withoutLock: (manifest: Manifest) => Manifest;
  LOCK: string;
  WAY: string;
  WAY_FILES: Record<string, number>;
  wayFile: (value: number) => string;
  withUprightFirst: (source: string) => string;
  FIRST: string;
};

interface Activity {
  $: Record<string, string>;
  "intent-filter"?: { action?: { $: Record<string, string> }[]; category?: { $: Record<string, string> }[] }[];
}
interface Manifest {
  manifest: { $: Record<string, string>; application?: { activity?: Activity[] }[] };
}

/** A manifest as Expo writes it: the app's main screen, locked upright by `orientation: "portrait"`, and another screen. */
function written(): Manifest {
  return {
    manifest: {
      $: { "xmlns:android": "http://schemas.android.com/apk/res/android" },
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

describe("the manifest takes the main screen's way up from the screen's size, never a fixed lock", () => {
  it("sets it to the size's own value, and changes nothing else of the main screen", () => {
    const out = plugin.withoutLock(written());
    const [main, other] = out.manifest.application?.[0]?.activity ?? [];
    expect(plugin.LOCK).toBe("android:screenOrientation");
    expect(main?.$).toEqual({ "android:name": ".MainActivity", "android:screenOrientation": "@integer/kwazo_screen_way", "android:configChanges": "orientation|screenSize|smallestScreenSize", "tools:ignore": "ManifestResource" });
    // The store build's own check (lintVitalRelease) refuses a way up read from a resource; without this line no store version builds.
    expect(out.manifest.$["xmlns:tools"]).toBe("http://schemas.android.com/tools");
    // A screen that is not the app's (a library's own) is not this plugin's to change.
    expect(other?.$["android:screenOrientation"]).toBe("portrait");
  });

  it("upright on a phone, free from Android's big-screen line (sw600dp), as Android reads it before the app's code runs", () => {
    // Android's own numbers: SCREEN_ORIENTATION_PORTRAIT 1, SCREEN_ORIENTATION_UNSPECIFIED -1.
    expect(plugin.WAY_FILES).toEqual({ "values/kwazo_screen_way.xml": 1, "values-sw600dp/kwazo_screen_way.xml": -1 });
    expect(plugin.wayFile(1)).toContain('<integer name="kwazo_screen_way">1</integer>');
    expect(plugin.wayFile(-1)).toContain('<integer name="kwazo_screen_way">-1</integer>');
    expect(plugin.WAY).toBe("@integer/kwazo_screen_way");
  });

  it("runs twice to the same manifest", () => {
    const once = plugin.withoutLock(written());
    expect(plugin.withoutLock(once)).toEqual(once);
  });

  it.each([
    ["a folder's copy", configFor(copyFor("feature1"))],
    ["the store's Android app", storeConfig({ KWAZO_VERSION_CODE: "7" }, [STORE.applicationId])],
    ["the store's iPhone app", iphoneStoreConfig({})],
  ])("%s takes Android's way up from the screen's size, and keeps the iPhone upright", (_, config) => {
    expect(config.plugins).toContain("./plugins/screenTurn.js");
    // The app's own way up stays: Expo writes it for the iPhone, and an iPhone has no such note (21h-iii-c is the iPad's).
    expect(config.orientation).toBe("portrait");
  });
});

/** Expo's own MainActivity, its start as Expo SDK 57 writes it (read from a prebuild, 2026-12-20). */
const MAIN = `class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Set the theme to AppTheme BEFORE onCreate to support
    SplashScreenManager.registerOnActivity(this)
    super.onCreate(null)
  }
}
`;

describe("upright asked at the first line of the app's start (round one's L3)", () => {
  // Asked only once the app's own start had run, a phone held on its side showed the opening screen on its side for 3 s.
  it("the main screen's start asks for upright before anything else, even the opening screen's own setup", () => {
    const out = plugin.withUprightFirst(MAIN);
    expect(plugin.FIRST).toBe("expo.modules.screenturn.ScreenTurn.hold(this)");
    const lines = out.split("\n").map((l) => l.trim());
    const start = lines.indexOf("override fun onCreate(savedInstanceState: Bundle?) {");
    const asked = lines.indexOf(plugin.FIRST);
    expect(asked).toBeGreaterThan(start);
    expect(lines.slice(start + 1, asked).every((l) => l.startsWith("//"))).toBe(true);
    expect(asked).toBeLessThan(lines.indexOf("SplashScreenManager.registerOnActivity(this)"));
    expect(asked).toBeLessThan(lines.indexOf("super.onCreate(null)"));
  });

  it("runs twice to the same file, and a main screen with no start to ask in stops the build", () => {
    const once = plugin.withUprightFirst(MAIN);
    expect(plugin.withUprightFirst(once)).toBe(once);
    expect(() => plugin.withUprightFirst("class MainActivity : ReactActivity() {}\n")).toThrow(/no onCreate/);
  });

  it("the call it writes is the package's own, public and callable from the main screen", () => {
    expect(pkg).toMatch(/^object ScreenTurn \{\n[^]*? {2}@JvmStatic\n {2}fun hold\(activity: Activity\) = holdWay\(activity\)\n/m);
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

  it("asks upright where the rule says a phone, and any way the person holds it otherwise; on its side only while the camera screen asks (53q-i)", () => {
    expect(pkg).toContain(
      [
        "  val way = when (holdFor(width, height, activity.resources.displayMetrics.density, ScreenTurn.asked)) {",
        "    Hold.UPRIGHT -> ActivityInfo.SCREEN_ORIENTATION_PORTRAIT",
        "    Hold.LEFT -> ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE",
        "    Hold.RIGHT -> ActivityInfo.SCREEN_ORIENTATION_REVERSE_LANDSCAPE",
        "    Hold.FREE -> ActivityInfo.SCREEN_ORIENTATION_FULL_USER",
        "  }",
      ].join("\n"),
    );
    // Nothing asked, a phone is upright (the laptop's check runs this rule on real screens: ScreenWayCheck.kt).
    expect(way).toContain('  !keepsUpright(widthPx, heightPx, density) -> Hold.FREE\n  asked == "left" -> Hold.LEFT\n  asked == "right" -> Hold.RIGHT\n  else -> Hold.UPRIGHT\n');
    expect(pkg).toContain("internal var asked: String? = null");
    // The whole screen, never the app's share of it: split screen on a tablet does not lock it upright.
    expect(pkg).toContain("activity.windowManager.maximumWindowMetrics.bounds");
  });

  it("draws its line where Android does: a shorter side of 600 density-free pixels", () => {
    expect(way).toContain("const val BIG_SCREEN_SHORT_SIDE = 600");
    expect(way).toContain("return minOf(widthPx, heightPx) / density < BIG_SCREEN_SHORT_SIDE");
  });
});

// The camera screen turned with the phone (53q-i): the phone's own code, which GitHub reads here and never runs. The rule for what
// is a turn is phoneWay.test.ts's, the screen's part cameraTurn.test.tsx's.
describe("the camera screen asks for the phone on its side, and the app is upright again without it", () => {
  const module = text(join(turnCode, "ScreenTurnModule.kt"));
  const swift = text(join(mobile, "modules", "screen-turn", "ios", "ScreenTurnModule.swift"));
  const app = text(join(mobile, "src", "camera", "screenTurnNative.ts"));

  it("both phones answer to the names the app calls, and Expo builds both in", () => {
    const config = JSON.parse(text(join(mobile, "modules", "screen-turn", "expo-module.config.json"))) as Record<string, unknown>;
    expect(config).toEqual({
      platforms: ["android", "apple"],
      android: { modules: ["expo.modules.screenturn.ScreenTurnModule"] },
      apple: { modules: ["ScreenTurnModule"], appDelegateSubscribers: ["ScreenTurnDelegate"] },
    });
    expect(app).toContain('requireOptionalNativeModule<ScreenTurnNative>("ScreenTurn")');
    expect(app).toContain('addListener: (event: "onTilt"');
    for (const code of [module, swift]) {
      expect(code).toContain('Name("ScreenTurn")');
      expect(code).toContain('Events("onTilt")');
      expect(code).toMatch(/AsyncFunction\("turnTo"\)/);
      expect(code).toMatch(/sendEvent\("onTilt", (mapOf\(|\[)"gravity"/);
    }
    const podspec = text(join(mobile, "modules", "screen-turn", "ios", "ScreenTurn.podspec"));
    expect(podspec).toContain("s.source_files   = '*.swift'");
  });

  it("Android: the phone is read only while the camera screen listens and the app is in front; upright once its screen or its code is gone", () => {
    expect(module).toContain('OnStopObserving("onTilt") {\n      listening = false\n      stop()\n    }');
    expect(module).toContain("OnActivityEntersBackground { stop() }");
    expect(module).toContain('activity?.runOnUiThread { ScreenTurn.ask(activity, "upright") }');
    expect(pkg).toMatch(/override fun onDestroy\(activity: Activity\) \{\n[^\n]*unregisterComponentCallbacks[^\n]*\n {4}watching = null\n[^\n]*\n {4}ScreenTurn\.forget\(\)\n {2}\}/);
  });

  it("the iPhone: upright as its settings say but while asked, one way alone then, and a page over the app may turn with it", () => {
    // What Expo writes for `orientation: "portrait"`, which the app's own answer now stands in place of.
    const { IOSConfig } = require("expo/config-plugins") as { IOSConfig: { Orientation: { setOrientation: (c: { orientation: string }, plist: object) => Record<string, unknown> } } };
    expect(IOSConfig.Orientation.setOrientation({ orientation: "portrait" }, {}).UISupportedInterfaceOrientations).toEqual(["UIInterfaceOrientationPortrait", "UIInterfaceOrientationPortraitUpsideDown"]);
    expect(swift).toContain("static let upright: UIInterfaceOrientationMask = [.portrait, .portraitUpsideDown]\n\n  private(set) static var allowed = upright");
    // The iPhone's top to the left is Apple's "landscape right" (its interface), as the camera's own code has it.
    expect(swift).toContain('case "left": return .landscapeRight\n    case "right": return .landscapeLeft\n    default: return upright');
    expect(text(join(mobile, "modules", "pose-camera", "ios", "PoseCameraView.swift"))).toContain("case .landscapeRight: return .topLeft");
    expect(swift).toContain("supportedInterfaceOrientationsFor window: UIWindow?) -> UIInterfaceOrientationMask {\n    ScreenTurn.allowed\n  }");
    // A page over the app that allowed upright alone would close the app while it is on its side.
    expect(text(join(mobile, "src", "look", "Modal.tsx"))).toMatch(/<PhoneModal \{\.\.\.props\} visible=\{visible\} onDismiss=\{gone\} supportedOrientations=\{BOTH_WAYS\}>/);
    expect(text(join(mobile, "src", "look", "Modal.tsx"))).toContain('= ["portrait", "landscape"];');
    // Two readers of the motion: this one asks as often as the camera does, or the camera's own could come too seldom (round one, L1).
    const every = /private let motionEvery = ([\d.]+)/.exec(text(join(mobile, "modules", "pose-camera", "ios", "PoseOpening.swift")))?.[1];
    expect(every).toBeDefined();
    expect(swift).toContain(`private static let everySeconds = ${every ?? ""}\n`);
    expect(swift).toContain("abs(reading.timestamp - self.sentAt) >= ScreenTurnModule.leastSeconds");
    // The simulator's stand-in is in no app for a real iPhone.
    expect(swift.match(/SimulatedTilt/g)).toHaveLength(2);
    expect(swift.match(/#if targetEnvironment\(simulator\)/g)).toHaveLength(4);
  });
});

describe("the camera follows a big screen turned while it is on, and a phone laid on its side", () => {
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
