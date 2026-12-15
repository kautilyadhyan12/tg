import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { insideTheIphoneCheck, setting } from "./iphoneSetting";
import { IPHONE_ASKS, IPHONE_ASKS_ABOUT, IPHONE_BACKGROUND, configFor, copyFor, storeConfig } from "../app.config";
import { NEWEST_IOS_TOOLS, SCENE_MANIFEST } from "../scripts/iphoneStoreCheck.mjs";

// What an iPhone shows under its question before KWAZO may use the camera, location, motion, Bluetooth and photos
// (ROADMAP Stage 5 41a). Each plugin that writes a sentence keeps one already written only when handed none, so every
// one is handed the same sentence; the iPhone check then reads the app it built (IPHONE_INFO_PLIST) and fails on any
// other sentence, a new package's own default among them.

const copy = configFor(copyFor("feature2"));
const store = storeConfig({ KWAZO_VERSION_CODE: "459876" }, ["com.kwazo.app"]);

type PluginEntry = string | [string, Record<string, unknown>];
function optionsOf(name: string): Record<string, unknown> {
  const entry = (copy.plugins as PluginEntry[] | undefined)?.find((p) => Array.isArray(p) && p[0] === name);
  if (!Array.isArray(entry)) throw new Error(`${name} is not handed options.`);
  return entry[1];
}

describe("the iPhone's sentences", () => {
  it("are written for each thing the app uses, and only those", () => {
    expect(Object.keys(IPHONE_ASKS).sort()).toEqual([
      "NSBluetoothAlwaysUsageDescription",
      "NSCameraUsageDescription",
      "NSHealthShareUsageDescription",
      "NSHealthUpdateUsageDescription",
      "NSLocationAlwaysAndWhenInUseUsageDescription",
      "NSLocationWhenInUseUsageDescription",
      "NSMotionUsageDescription",
      "NSPhotoLibraryAddUsageDescription",
      "NSPhotoLibraryUsageDescription",
    ]);
  });

  it.each(Object.entries(IPHONE_ASKS))("%s is one short sentence that names KWAZO and says why", (_key, sentence) => {
    expect(sentence).toMatch(/^KWAZO [a-z][^.]*\.$/);
    expect(sentence.length).toBeLessThanOrEqual(140);
    expect(sentence).not.toMatch(/PRODUCT_NAME|Allow|access your/);
  });

  it("are in every build's settings, the store's too", () => {
    const plist = { ...IPHONE_ASKS, LSApplicationQueriesSchemes: ["instagram-stories"], UIBackgroundModes: ["audio", "bluetooth-central", "location"] };
    expect(copy.ios?.infoPlist).toEqual(plist);
    expect(store.ios?.infoPlist).toEqual(plist);
  });

  it("ask the phone about Instagram's story screen alone (41b-i), never about any other app", () => {
    expect(IPHONE_ASKS_ABOUT).toEqual(["instagram-stories"]);
  });

  it("are handed to every plugin that would write its own", () => {
    expect(optionsOf("expo-camera")).toMatchObject({ cameraPermission: IPHONE_ASKS.NSCameraUsageDescription, microphonePermission: false });
    expect(optionsOf("expo-image-picker")).toMatchObject({
      photosPermission: IPHONE_ASKS.NSPhotoLibraryUsageDescription,
      cameraPermission: IPHONE_ASKS.NSCameraUsageDescription,
      microphonePermission: false,
    });
    expect(optionsOf("expo-location")).toMatchObject({
      locationWhenInUsePermission: IPHONE_ASKS.NSLocationWhenInUseUsageDescription,
      locationAlwaysAndWhenInUsePermission: IPHONE_ASKS.NSLocationAlwaysAndWhenInUseUsageDescription,
      locationAlwaysPermission: false,
      motionUsagePermission: IPHONE_ASKS.NSMotionUsageDescription,
      isIosBackgroundLocationEnabled: true,
    });
    // The key store never asks for Face ID, so it has no sentence.
    expect(optionsOf("expo-secure-store")).toEqual({ faceIDPermission: false });
  });
});

describe("the iPhone app's id", () => {
  it("is Android's: a folder's copy's, and the store's own", () => {
    expect(copy.ios?.bundleIdentifier).toBe("com.aihomegym.dev.feature2");
    expect(copy.ios?.bundleIdentifier).toBe(copy.android?.package);
    expect(store.ios?.bundleIdentifier).toBe("com.kwazo.app");
  });

  it("has the run's map, whose own setup alone adds the map library to an iPhone project", () => {
    expect(copy.plugins).toContain("@maplibre/maplibre-react-native");
    expect(store.plugins).toContain("@maplibre/maplibre-react-native");
  });
});

const require = createRequire(import.meta.url);
const signInPods = require("../plugins/googleSignInPods.js") as { withModularPods: (podfile: string) => string; PODS: string[] };

describe("Google's sign-in package on iPhone", () => {
  const podfile = ["target 'Feature2' do", "  use_expo_modules!", "  config = use_native_modules!(config_command)", "end"].join("\n");

  it("gets the three parts the package's own plugin sets up, as that plugin writes them", () => {
    const pkg = dirname(require.resolve("react-native-nitro-google-signin/package.json"));
    const theirs = readFileSync(join(pkg, "plugin", "withNitroGoogleSignIn.js"), "utf8");
    for (const line of signInPods.PODS) expect(theirs).toContain(line);
    expect(signInPods.PODS).toHaveLength(3);
  });

  it("puts them in the app's target, before its native modules, once however often it runs", () => {
    const once = signInPods.withModularPods(podfile);
    const lines = once.split("\n");
    expect(lines.indexOf(signInPods.PODS[0] ?? "")).toBeGreaterThan(lines.indexOf("  use_expo_modules!"));
    expect(lines.indexOf(signInPods.PODS[2] ?? "")).toBe(lines.findIndex((l) => l.includes("use_native_modules")) - 1);
    expect(signInPods.withModularPods(once)).toBe(once);
  });

  it("refuses a Podfile it cannot place them in, rather than build without them", () => {
    expect(() => signInPods.withModularPods("target 'Feature2' do\nend")).toThrow(/use_native_modules/);
  });

  it("is in every build", () => {
    expect(copy.plugins).toContain("./plugins/googleSignInPods.js");
    expect(store.plugins).toContain("./plugins/googleSignInPods.js");
  });
});

const fetcher = require("../plugins/mediapipeFetcher.js") as { withFetcherTakenOut: (podfile: string) => string; OBJECTS: string[]; REPORTER: string[] };

describe("the pose library's hidden copy of Google's download helper", () => {
  const podfile = ["target 'Feature2' do", "  post_install do |installer|", "    react_native_post_install(installer)", "  end", "end"].join("\n");

  it("is the three files the iPhone check found twice", () => {
    expect(fetcher.OBJECTS).toEqual(["GTMSessionFetcher.o", "GTMSessionFetcherService.o", "GTMSessionUploadFetcher.o"]);
  });

  it("is taken out first thing after the packages are fetched, once however often it runs, and only where both are", () => {
    const once = fetcher.withFetcherTakenOut(podfile);
    const lines = once.split("\n");
    expect(lines[2]).toContain("# mediapipeFetcher");
    expect(once).toContain("if graph_libraries.any?\n");
    expect(once).toContain("fetcher_objects = ['GTMSessionFetcher.o','GTMSessionFetcherService.o','GTMSessionUploadFetcher.o']");
    expect(once).toContain("fetcher_objects = [] unless installer.pod_targets.any? { |t| t.pod_name == 'GTMSessionFetcher' }");
    expect(lines.indexOf("    react_native_post_install(installer)")).toBeGreaterThan(lines.indexOf("    # mediapipeFetcher end"));
    expect(fetcher.withFetcherTakenOut(once)).toBe(once);
  });

  // 41g: Google's usage client, which gathers the library's usage report, keeps it in files and sends it to Google, is taken
  // out wherever the pose library is, and its start is answered "unavailable" by the camera's own iPhone code: the library
  // then keeps its own logger that does nothing (Kd, 2026-10-18: nothing goes online).
  it("takes Google's usage client out wherever the pose library is, and the camera's iPhone code answers its start", () => {
    expect(fetcher.REPORTER).toEqual(["clearcut_logging_client.o"]);
    const once = fetcher.withFetcherTakenOut(podfile);
    expect(once).toContain("reporter_objects = ['clearcut_logging_client.o']");
    expect(once).toContain("taken_objects = fetcher_objects + reporter_objects");
    expect(once.match(/taken_objects & /g)).toHaveLength(2);
    expect(once).not.toMatch(/fetcher_objects & /);
  });

  it("refuses a Podfile with no place to do it, rather than build an app that cannot be put together", () => {
    expect(() => fetcher.withFetcherTakenOut("target 'Feature2' do\nend")).toThrow(/post_install/);
  });

  it("is in every build", () => {
    expect(copy.plugins).toContain("./plugins/mediapipeFetcher.js");
    expect(store.plugins).toContain("./plugins/mediapipeFetcher.js");
  });
});

/** Expo's development launcher, in a folder's copy only, writes its own sentence for the local network. */
const DEVELOPMENT_ONLY = ["NSLocalNetworkUsageDescription"];

const built = setting("IPHONE_INFO_PLIST");

// Inside the iPhone check this half is never skipped: a setting renamed on one side would otherwise leave the check green
// without judging anything.
it.runIf(insideTheIphoneCheck)("is handed its file by the iPhone check (IPHONE_INFO_PLIST)", () => {
  expect(built).toBeDefined();
});

describe.runIf(built !== undefined)("the app the iPhone check built", () => {
  it("asks in KWAZO's sentences alone", () => {
    const plist = JSON.parse(readFileSync(built ?? "", "utf8")) as Record<string, unknown>;
    const asks = Object.fromEntries(
      Object.entries(plist).filter(([key]) => key.endsWith("UsageDescription") && !DEVELOPMENT_ONLY.includes(key)),
    );
    expect(asks).toEqual(IPHONE_ASKS);
    expect(plist["CFBundleIdentifier"]).toBe("com.aihomegym.dev.feature2");
  });

  it("may ask the phone about Instagram's story screen, and no other app", () => {
    const plist = JSON.parse(readFileSync(built ?? "", "utf8")) as Record<string, unknown>;
    expect(plist["LSApplicationQueriesSchemes"]).toEqual(["instagram-stories"]);
  });

  // 41b-iii: built with Apple's iOS 27 tools, which alone fill the opened iPhone Duo and which Apple asks of every upload
  // from April 2027, the app is stopped at launch on iOS 27 unless it starts through a scene (iphoneSceneStart.test.ts).
  it("is built with Apple's iOS 27 tools or later, and starts through Expo's one scene", () => {
    const plist = JSON.parse(readFileSync(built ?? "", "utf8")) as Record<string, unknown>;
    const tools = /^iphonesimulator(\d+)(?:\.\d+)*$/.exec(String(plist["DTSDKName"]));
    expect(tools, String(plist["DTSDKName"])).not.toBeNull();
    expect(Number(tools?.[1])).toBeGreaterThanOrEqual(NEWEST_IOS_TOOLS);
    expect(plist["UIApplicationSceneManifest"]).toEqual(SCENE_MANIFEST);
  });

  // The worst thing first (41d's plan): a runner locks their iPhone and the run stops measuring without a word. Without
  // "location" the location package refuses a run's start outright, and the run never begins on an iPhone; without "audio"
  // the run's voice is not heard with the screen locked; without "bluetooth-central" (41e) the heart rate monitor's
  // readings stop. "fetch" is the task package's own, added by itself and in the app before 41d (master's run 48742992138);
  // the app asks for no background fetch. Nothing else.
  it("goes on with the screen locked for a run's location, its voice and its heart rate, and for nothing else", () => {
    const plist = JSON.parse(readFileSync(built ?? "", "utf8")) as Record<string, unknown>;
    const modes = plist["UIBackgroundModes"];
    expect(Array.isArray(modes) ? [...(modes as string[])].sort() : modes).toEqual(["audio", "bluetooth-central", "fetch", "location"]);
  });
});

describe("a run with an iPhone's screen locked (41d, 41e)", () => {
  it("goes on for the run's location, its voice and its heart rate monitor alone, in every build", () => {
    expect([...IPHONE_BACKGROUND]).toEqual(["audio", "bluetooth-central", "location"]);
    expect(copy.ios?.infoPlist?.["UIBackgroundModes"]).toEqual(["audio", "bluetooth-central", "location"]);
    expect(store.ios?.infoPlist?.["UIBackgroundModes"]).toEqual(["audio", "bluetooth-central", "location"]);
  });

  it("never asks for the location all the time: no screen asks for it, and Android's setup does not add it", () => {
    const files = readdirSync(join(__dirname, "..", "src"), { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
    expect(files.length).toBeGreaterThan(100);
    const asking = files.filter((f) => readFileSync(join(__dirname, "..", "src", f), "utf8").includes("requestBackgroundPermissionsAsync"));
    expect(asking).toEqual([]);
    expect(optionsOf("expo-location")).toMatchObject({ isAndroidBackgroundLocationEnabled: false, locationAlwaysPermission: false });
  });
});
