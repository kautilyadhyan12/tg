import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import type { ExpoConfig } from "expo/config";
import { withPlugins, type ExportedConfig, type ExportedConfigWithProps, type InfoPlist, type StaticPlugin } from "expo/config-plugins";
import { configFor, copyFor, iphoneStoreConfig } from "../app.config";
import { SCENE_MANIFEST } from "../scripts/iphoneStoreCheck.mjs";

// Apple's new way of starting an app on an iPhone (ROADMAP Stage 5 41b-iii). An app built with Xcode 27, which Apple asks
// of every upload from April 2027 and which alone fills the opened iPhone Duo, is stopped at launch on iOS 27 unless it
// starts through a scene. Expo SDK 57's own switch (expo-build-properties, ios.enableSceneSupport) makes the app's start-up
// hand React Native to Expo's scene. The iPhone project is made only on a Mac, so here the app's own plugins are run over
// Expo's SDK 57 start-up file as Expo's template writes it (expo-template-bare-minimum 57.0.36, fixtures/expo-sdk57), and
// the iPhone check reads the app it built on GitHub's Mac (iphoneAsks.test.ts).

const mobile = join(__dirname, "..");
const require = createRequire(import.meta.url);
const SDK57_START = readFileSync(join(__dirname, "fixtures", "expo-sdk57", "AppDelegate.swift"), "utf8");
const SWITCH = ["expo-build-properties", { ios: { enableSceneSupport: true, usePrecompiledModules: true } }];

const store = iphoneStoreConfig({});
const builds: [string, ExpoConfig][] = [
  ["a folder's copy", configFor(copyFor("feature2"))],
  ["the App Store's", store],
];

function request<File>(modName: string): ExportedConfigWithProps<File>["modRequest"] {
  return { projectRoot: mobile, platformProjectRoot: join(mobile, "ios"), modName, platform: "ios", introspect: false, ignoreExistingNativeFiles: false };
}

/** The build's plugins as Expo runs them: a name, or a name with its options. */
function pluginsOf(config: ExpoConfig): (string | StaticPlugin<unknown>)[] {
  return (config.plugins ?? []).flatMap((plugin): (string | StaticPlugin<unknown>)[] => {
    if (typeof plugin === "string") return [plugin];
    const entry: readonly unknown[] = plugin;
    return typeof entry[0] === "string" ? [[entry[0], entry[1]]] : [];
  });
}

/** What `expo prebuild` makes of the start-up file and the iPhone's settings, through every plugin of the build. */
async function prebuilt(config: ExpoConfig, startUp = SDK57_START): Promise<{ startUp: string; plist: InfoPlist }> {
  const moded: ExportedConfig = withPlugins({ ...config, _internal: { projectRoot: mobile } }, pluginsOf(config));
  const appDelegate = moded.mods?.ios?.appDelegate;
  const infoPlist = moded.mods?.ios?.infoPlist;
  if (appDelegate === undefined || infoPlist === undefined) throw new Error("No plugin changes the iPhone's start-up.");
  const started = await appDelegate({
    ...moded,
    modResults: { path: join(mobile, "ios", "KWAZO", "AppDelegate.swift"), language: "swift", contents: startUp },
    modRequest: request("appDelegate"),
    modRawConfig: moded,
  });
  const settings = await infoPlist({ ...moded, modResults: {}, modRequest: request("infoPlist"), modRawConfig: moded });
  return { startUp: started.modResults.contents, plist: settings.modResults };
}

describe.each(builds)("the worst thing first: %s on an iPhone opens and stays open, built with Xcode 27", (_build, config) => {
  it("hands Expo's switch the iPhone's new start-up and its ready-made modules, once, and nothing else", () => {
    expect((config.plugins ?? []).filter((plugin) => Array.isArray(plugin) && plugin[0] === SWITCH[0])).toEqual([SWITCH]);
  });

  it("tells the iPhone to start it through one scene, Expo's", async () => {
    const { plist } = await prebuilt(config);
    expect(plist["UIApplicationSceneManifest"]).toEqual(SCENE_MANIFEST);
  });

  // The scene opens the window and starts React Native: a start-up that also did would run the app twice.
  it("never opens a window or starts the app itself, and hands its React Native to the scene", async () => {
    const { startUp } = await prebuilt(config);
    expect(startUp).toContain("class AppDelegate: ExpoAppDelegate, ExpoReactNativeFactoryProvider {");
    expect(startUp).not.toContain("UIWindow(");
    expect(startUp).not.toContain("startReactNative(");
    expect(startUp).toContain("    reactNativeFactory = factory\n");
    expect(startUp).toContain("return super.application(application, didFinishLaunchingWithOptions: launchOptions)");
  });

  it("is the same however often the iPhone project is made again", async () => {
    const once = await prebuilt(config);
    expect((await prebuilt(config, once.startUp)).startUp).toBe(once.startUp);
  });
});

// Round one's L1: Expo's switch also writes its iPhone defaults into Podfile.properties.json. Each is held here, and the
// ready-made modules (built by Expo, not from node_modules) against every patch the repository makes.
describe("the iPhone build settings Expo's switch writes", () => {
  it("are its four defaults, ready-made modules named on purpose, in every build", async () => {
    for (const [, config] of builds) {
      const moded: ExportedConfig = withPlugins({ ...config, _internal: { projectRoot: mobile } }, pluginsOf(config));
      const podfileProperties = moded.mods?.ios?.podfileProperties;
      if (podfileProperties === undefined) throw new Error("No plugin writes the iPhone's build settings.");
      const written = await podfileProperties({ ...moded, modResults: {}, modRequest: request("podfileProperties"), modRawConfig: moded });
      expect(written.modResults).toMatchObject({
        EXPO_USE_PRECOMPILED_MODULES: "true",
        EX_DEV_CLIENT_NETWORK_INSPECTOR: "true",
        "apple.privacyManifestAggregationEnabled": "true",
        "ios.forceStaticLinking": "[]",
      });
    }
  });

  it("are red while a patch changes any package's iPhone code, which the ready-made modules would drop", () => {
    const root = JSON.parse(readFileSync(join(mobile, "..", "..", "package.json"), "utf8")) as { pnpm?: { patchedDependencies?: Record<string, string> } };
    const patches = Object.values(root.pnpm?.patchedDependencies ?? {});
    expect(patches.length).toBeGreaterThan(0);
    for (const patch of patches) {
      const files = [...readFileSync(join(mobile, "..", "..", patch), "utf8").matchAll(/^diff --git a\/(\S+)/gm)].map((m) => m[1] ?? "");
      expect(files.length, patch).toBeGreaterThan(0);
      expect(files.filter((file) => /(^|\/)ios\/|\.(swift|m|mm|h|podspec)$/.test(file)), patch).toEqual([]);
    }
  });
});

describe("Expo's scene, which the iPhone is told to start", () => {
  const expo = dirname(require.resolve("expo/package.json"));
  const delegates = join(expo, "ios", "AppDelegates");

  it("is in the Expo installed, by the very name the iPhone is given", () => {
    const scene = readFileSync(join(delegates, "ExpoAppSceneDelegate.swift"), "utf8");
    const name = SCENE_MANIFEST.UISceneConfigurations.UIWindowSceneSessionRoleApplication[0]?.UISceneDelegateClassName;
    expect(name).toBe("EXExpoAppSceneDelegate");
    expect(scene).toContain(`@objc(${name ?? ""})`);
    expect(scene).toContain("factory.startReactNative(");
  });

  // A link that opens the app (kwazo://, and Google's sign-in answer from 41k) reaches the scene, not the app's start-up:
  // Expo's scene hands each one to the start-up's own link lines, which the switch leaves as they were.
  it("hands every link it is given to the app's own link lines, which stay", async () => {
    const forwarder = readFileSync(join(delegates, "SceneEventForwarder.swift"), "utf8");
    expect(forwarder).toContain("_ = delegate?.application(application, open: url, options: options)");
    expect(forwarder).toContain("_ = delegate?.application(application, continue: userActivity, restorationHandler: { _ in })");
    const { startUp } = await prebuilt(store);
    expect(startUp).toContain("RCTLinkingManager.application(app, open: url, options: options)");
    expect(startUp).toContain("RCTLinkingManager.application(application, continue: userActivity, restorationHandler: restorationHandler)");
  });
});
