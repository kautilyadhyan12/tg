import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env } from "node:process";
import { afterEach, describe, expect, it } from "vitest";
import { phoneAppExtraSchema } from "@app/shared";
import config, { EXPO_PROJECT, IPHONE_ASKS, IPHONE_ASKS_ABOUT, IPHONE_BACKGROUND, IPHONE_PURCHASES_KEY, STORE, iphoneStoreConfig } from "../app.config";
import {
  clearChecked,
  expectedFrom,
  gather,
  iphoneStoreFaults,
  markChecked,
  NEWEST_IOS_TOOLS,
  readyToSend,
  SCENE_MANIFEST,
  type IphoneFacts,
} from "../scripts/iphoneStoreCheck.mjs";
import { profilePlist, readPlist } from "../scripts/plist.mjs";

// The store's iPhone app on TestFlight (ROADMAP Stage 5 41i): built in Expo's cloud, which keeps its signing, checked on
// the laptop before it goes to Apple.

const mobile = join(__dirname, "..");
const repo = join(mobile, "..", "..");
const fixtures = join(__dirname, "fixtures", "iphone-store");
const read = (path: string): string => readFileSync(join(mobile, path), "utf8");

/** What the public repository publishes of the iPhone's store jobs, read from git so a file added later is read too:
 *  41i's settings and scripts, the store's guide, and every iPhone job's handoff and rulings. */
const PUBLISHED = spawnSync(
  "git",
  [
    "ls-files",
    "--",
    "apps/mobile/eas.json",
    "apps/mobile/app.config.ts",
    "apps/mobile/package.json",
    "apps/mobile/scripts/iphoneStore*.mjs",
    "apps/mobile/scripts/plist.mjs",
    "apps/mobile/tools/eas/package.json",
    "apps/mobile/test/fixtures/iphone-store/make.py",
    "RUNBOOK/app-store.md",
    "handoff/*-41*.md",
    "rulings/*-41*.md",
  ],
  { cwd: repo, encoding: "utf8" },
)
  .stdout.split(/\r?\n/)
  .filter((path) => path !== "");

/** An address on a domain kept for examples (RFC 2606) is never a person's: the walk's made-up walker@example.com. */
const A_PERSONS_ADDRESS = /[A-Za-z0-9._%+-]+@(?!example\.(?:com|org|net)\b)[A-Za-z0-9-]+\.[A-Za-z]{2,}/;

interface EasJson {
  cli: { version: string; appVersionSource: string; requireCommit: boolean };
  build: Record<string, { env?: Record<string, string>; credentialsSource?: string; distribution?: string; autoIncrement?: boolean; ios?: { image?: string } }>;
  submit: Record<string, { ios?: Record<string, unknown> }>;
}
const easJson = JSON.parse(read("eas.json")) as EasJson;

describe("the worst thing: KWAZO's Apple signing or anybody's sign-in published (the repository is public)", () => {
  it("reads every file it should, 41i's own among them", () => {
    for (const own of ["apps/mobile/eas.json", "apps/mobile/scripts/iphoneStoreCheck.mjs", "RUNBOOK/app-store.md", "handoff/2026-12-10-41i.md", "rulings/2026-12-10-41i.md"]) {
      expect(PUBLISHED).toContain(own);
    }
  });

  it.each(PUBLISHED)("%s holds no key, password, token or person's email address", (path) => {
    const text = readFileSync(join(repo, path), "utf8");
    expect(text).not.toMatch(/-----BEGIN [A-Z ]*(PRIVATE KEY|CERTIFICATE)-----/);
    expect(text).not.toMatch(A_PERSONS_ADDRESS);
    expect(text).not.toMatch(/\b(EXPO_TOKEN|EXPO_APPLE_PASSWORD|EXPO_APPLE_APP_SPECIFIC_PASSWORD|FASTLANE_PASSWORD)\s*[=:]\s*\S/);
    expect(text).not.toMatch(/AuthKey_[A-Z0-9]{10}\.p8/);
  });

  it("knows a person's address from an example's", () => {
    expect("write to kd.someone@gmail.com").toMatch(A_PERSONS_ADDRESS);
    expect("the walker walker@example.com signs in").not.toMatch(A_PERSONS_ADDRESS);
  });

  it("eas.json names no Apple sign-in and no key file: the key stays in ~/.kwazo and the signing with Expo, never in git", () => {
    const submit = easJson.submit["store"]?.ios ?? {};
    for (const field of ["appleId", "appleTeamId", "appSpecificPassword"]) expect(submit).not.toHaveProperty(field);
    // The key's place and numbers come from the laptop's settings (iphoneStore.mjs, from ~/.kwazo), which Expo reads
    // into these three: eas.json names the setting, never a value.
    expect({ path: submit["ascApiKeyPath"], issuer: submit["ascApiKeyIssuerId"], id: submit["ascApiKeyId"] }).toEqual({
      path: "$EXPO_ASC_API_KEY_PATH",
      issuer: "$EXPO_ASC_ISSUER_ID",
      id: "$EXPO_ASC_KEY_ID",
    });
    expect(Object.keys(submit).sort()).toEqual(["ascApiKeyId", "ascApiKeyIssuerId", "ascApiKeyPath", "ascAppId"]);
    // KWAZO's app in App Store Connect (App Information → Apple ID): a number, not a secret.
    expect(submit["ascAppId"]).toMatch(/^\d{9,10}$/);
    for (const profile of Object.values(easJson.build)) expect(profile.credentialsSource ?? "remote").toBe("remote");
  });

  it("Expo builds only what is committed, so nothing git ignores (google-services.json, a key) is sent to its cloud", () => {
    expect(easJson.cli.requireCommit).toBe(true);
  });

  it("git ignores Apple's signing files wherever one is downloaded, and every built app", () => {
    const ignored = spawnSync(
      "git",
      [
        "check-ignore",
        "apps/mobile/AuthKey_ABCDE12345.p8",
        "dist.p12",
        "apps/mobile/x.mobileprovision",
        "apps/mobile/x.cer",
        "apps/mobile/credentials.json",
        "apps/mobile/credentials/ios/dist.p12",
        "apps/mobile/store-builds/iphone-7/kwazo-1.0.0-7.ipa",
      ],
      { cwd: repo, encoding: "utf8" },
    );
    expect(ignored.stdout.trim().split(/\r?\n/)).toHaveLength(7);
  });

  it("the built app talks to the online server alone, over https, naming no copy", () => {
    const store = iphoneStoreConfig({});
    expect(phoneAppExtraSchema.parse(store.extra)).toEqual({ apiUrl: "https://api.getkwazo.com", webUrl: "https://getkwazo.com", purchasesKey: IPHONE_PURCHASES_KEY });
    expect(store.extra?.["copyName"]).toBeUndefined();
    expect(() => iphoneStoreConfig({ PHONE_SERVER: "http://localhost:3000" })).toThrow(/PHONE_SERVER/);
    expect(() => iphoneStoreConfig({ PHONE_WEBSITE: "https://getkwazo.com" })).toThrow(/PHONE_WEBSITE/);
  });
});

describe("the store's iPhone app (41i)", () => {
  it("is KWAZO with Android's store id and version, under KWAZO's project on Kd's Expo account", () => {
    const store = iphoneStoreConfig({});
    expect(store.name).toBe("KWAZO");
    expect(store.ios?.bundleIdentifier).toBe(STORE.applicationId);
    expect(store.version).toBe(STORE.version);
    expect(store.scheme).toBe("kwazo");
    expect(store.owner).toBe(EXPO_PROJECT.owner);
    expect(store.extra?.["eas"]).toEqual({ projectId: EXPO_PROJECT.projectId });
    expect(EXPO_PROJECT.projectId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  it("answers Apple's question on encryption: none beyond the phone's own https", () => {
    expect(iphoneStoreConfig({}).ios?.config).toEqual({ usesNonExemptEncryption: false });
  });

  it("asks in KWAZO's sentences alone, as every other build", () => {
    expect(iphoneStoreConfig({}).ios?.infoPlist).toEqual({
      ...IPHONE_ASKS,
      LSApplicationQueriesSchemes: [...IPHONE_ASKS_ABOUT],
      UIBackgroundModes: [...IPHONE_BACKGROUND],
    });
  });

  it("needs no Firebase file and no Android upload key, which Expo's cloud never has", () => {
    const store = iphoneStoreConfig({});
    expect(store.android?.googleServicesFile).toBeUndefined();
    expect(store.plugins).not.toContain("./plugins/storeSigning.js");
  });

  it("sells through the App Store's own key alone (41l), written in at the release; never Google Play's or the Test Store's", () => {
    // The key Kd made on 2026-12-31 is the one the iPhone's store app is built with; with none it sells nothing and says so.
    expect(IPHONE_PURCHASES_KEY).toMatch(/^appl_[A-Za-z0-9]{8,80}$/);
    expect(iphoneStoreConfig({}).extra?.["purchasesKey"]).toBe(IPHONE_PURCHASES_KEY);
    expect(iphoneStoreConfig({}, null).extra?.["purchasesKey"]).toBeUndefined();
    const selling = iphoneStoreConfig({}, "appl_KeyForTheSuite01");
    expect(selling.extra?.["purchasesKey"]).toBe("appl_KeyForTheSuite01");
    expect(phoneAppExtraSchema.safeParse(selling.extra).success).toBe(true);
    expect(() => iphoneStoreConfig({}, STORE.purchasesKey)).toThrow(/App Store app/);
    expect(() => iphoneStoreConfig({}, "test_KeyForTheSuite01")).toThrow(/App Store app/);
    expect(() => iphoneStoreConfig({}, "sk_KeyForTheSuite0001")).toThrow(/App Store app/);
  });

  it("refuses to be built for Android: Android's store app is built on the laptop", () => {
    expect(() => iphoneStoreConfig({ EAS_BUILD_PLATFORM: "android" })).toThrow(/store-version/);
    expect(iphoneStoreConfig({ EAS_BUILD_PLATFORM: "ios" }).name).toBe("KWAZO");
  });

  it("is what Expo's cloud builds: eas.json's store profile names it, and app.config.ts picks it by that name", () => {
    expect(easJson.build["store"]?.env).toEqual({ KWAZO_BUILD: "store-iphone" });
    expect(easJson.build["store"]?.distribution).toBe("store");
    const saved: unknown = env["KWAZO_BUILD"];
    env["KWAZO_BUILD"] = "store-iphone";
    try {
      expect(config().ios?.bundleIdentifier).toBe("com.kwazo.app");
      expect(config().extra?.["eas"]).toEqual({ projectId: EXPO_PROJECT.projectId });
    } finally {
      if (typeof saved === "string") env["KWAZO_BUILD"] = saved;
      else delete env["KWAZO_BUILD"];
    }
  });

  // 41b-iii: Apple's warning on build 9 (ITMS-90725), iOS 27's tools from April 2027, which alone fill the opened iPhone
  // Duo. Named, never Expo's choice by the SDK, which is Xcode 26's for SDK 57; the check after the build reads the tools.
  it("is built on Expo's Mac with Xcode 27 or later, a released one", () => {
    const image = easJson.build["store"]?.ios?.image ?? "";
    expect(image).toBe("macos-tahoe-26.6-xcode-27.2");
    expect(Number(/-xcode-(\d+)\.\d+$/.exec(image)?.[1])).toBeGreaterThanOrEqual(NEWEST_IOS_TOOLS);
  });

  it("is numbered by Expo, one build after another, by the pinned build tool", () => {
    expect(easJson.cli.appVersionSource).toBe("remote");
    expect(easJson.build["store"]?.autoIncrement).toBe(true);
    const tool = JSON.parse(read("tools/eas/package.json")) as { dependencies: Record<string, string> };
    expect(tool.dependencies["eas-cli"]).toBe(easJson.cli.version);
    expect(easJson.cli.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

// ── the check before Apple ──────────────────────────────────────────────────

const expected = expectedFrom(iphoneStoreConfig({}));

function good(): IphoneFacts {
  return {
    info: {
      CFBundleIdentifier: "com.kwazo.app",
      CFBundleShortVersionString: STORE.version,
      CFBundleVersion: "7",
      ITSAppUsesNonExemptEncryption: false,
      NSAppTransportSecurity: { NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: true },
      CFBundleURLTypes: [{ CFBundleURLSchemes: ["kwazo", "com.kwazo.app"] }],
      LSApplicationQueriesSchemes: ["instagram-stories"],
      DTSDKName: "iphoneos27.2",
      UIApplicationSceneManifest: SCENE_MANIFEST,
      ...IPHONE_ASKS,
    },
    builtIn: { ios: { bundleIdentifier: "com.kwazo.app" }, extra: { apiUrl: "https://api.getkwazo.com", webUrl: "https://getkwazo.com" } },
    profile: { Entitlements: { "application-identifier": "ABCDE12345.com.kwazo.app", "get-task-allow": false, "aps-environment": "production" } },
    ownCode: true,
  };
}

type Info = Record<string, unknown>;
function withInfo(change: (info: Info) => void): IphoneFacts {
  const facts = good();
  change(facts.info as Info);
  return facts;
}

const STORE_SERVER = { apiUrl: "https://api.getkwazo.com", webUrl: "https://getkwazo.com" };
const SIGNED = { "application-identifier": "T.com.kwazo.app", "get-task-allow": false };

describe("the check before an iPhone build goes to Apple", () => {
  it("passes the store's app as app.config.ts writes it", () => {
    expect(expected.version).toBe(STORE.version);
    expect(expected.asks).toEqual(IPHONE_ASKS);
    expect(iphoneStoreFaults(good(), expected)).toEqual([]);
    expect(iphoneStoreFaults(good(), { ...expected, buildNumber: "7" })).toEqual([]);
  });

  it.each<[string, IphoneFacts, RegExp]>([
    ["another app's id", withInfo((i) => (i["CFBundleIdentifier"] = "com.aihomegym.dev.feature1")), /id is com\.aihomegym\.dev\.feature1/],
    ["another version", withInfo((i) => (i["CFBundleShortVersionString"] = "0.0.1")), /version is 0\.0\.1/],
    ["no build number", withInfo((i) => delete i["CFBundleVersion"]), /build number/],
    ["build number 0", withInfo((i) => (i["CFBundleVersion"] = "0")), /build number is 0, not a whole number/],
    ["a build number that is not words", withInfo((i) => (i["CFBundleVersion"] = 7)), /build number is 7, not a whole number/],
    ["the encryption question unanswered", withInfo((i) => delete i["ITSAppUsesNonExemptEncryption"]), /encryption/],
    ["plain http everywhere", withInfo((i) => (i["NSAppTransportSecurity"] = { NSAllowsArbitraryLoads: true })), /plain-http traffic \(NSAllowsArbitraryLoads\)/],
    ["plain http in web pages", withInfo((i) => (i["NSAppTransportSecurity"] = { NSAllowsArbitraryLoadsInWebContent: true })), /\(NSAllowsArbitraryLoadsInWebContent\)/],
    ["plain http for media", withInfo((i) => (i["NSAppTransportSecurity"] = { NSAllowsArbitraryLoadsForMedia: true })), /\(NSAllowsArbitraryLoadsForMedia\)/],
    [
      "plain http to one server",
      withInfo((i) => (i["NSAppTransportSecurity"] = { NSExceptionDomains: { "192.168.1.5": { NSExceptionAllowsInsecureHTTPLoads: true } } })),
      /plain-http traffic to 192\.168\.1\.5/,
    ],
    [
      "plain http to one server, for now",
      withInfo((i) => (i["NSAppTransportSecurity"] = { NSExceptionDomains: { "laptop.local": { NSTemporaryExceptionAllowsInsecureHTTPLoads: true } } })),
      /plain-http traffic to laptop\.local/,
    ],
    ["a sentence KWAZO never wrote", withInfo((i) => (i["NSMicrophoneUsageDescription"] = "Allow $(PRODUCT_NAME) to access your microphone")), /never wrote, for NSMicrophoneUsageDescription/],
    ["a sentence changed by a package", withInfo((i) => (i["NSCameraUsageDescription"] = "Allow $(PRODUCT_NAME) to access your camera")), /sentence for NSCameraUsageDescription is not KWAZO's/],
    ["a sentence missing", withInfo((i) => delete i["NSMotionUsageDescription"]), /no sentence for NSMotionUsageDescription/],
    ["asking about another app", withInfo((i) => (i["LSApplicationQueriesSchemes"] = ["instagram-stories", "whatsapp"])), /ask the phone about instagram-stories, whatsapp/],
    ["a folder's copy's links", withInfo((i) => (i["CFBundleURLTypes"] = [{ CFBundleURLSchemes: ["kwazo", "aihomegym-feature1"] }])), /aihomegym-feature1/],
    ["a folder's copy's id as a link", withInfo((i) => (i["CFBundleURLTypes"] = [{ CFBundleURLSchemes: ["kwazo", "com.aihomegym.dev.feature1"] }])), /com\.aihomegym\.dev\.feature1:\/\//],
    ["no kwazo:// links", withInfo((i) => (i["CFBundleURLTypes"] = [])), /kwazo:\/\/ links/],
    ["a laptop's server", { ...good(), builtIn: { ios: { bundleIdentifier: "com.kwazo.app" }, extra: { ...STORE_SERVER, apiUrl: "http://localhost:3000" } } }, /talks to http:\/\/localhost:3000/],
    ["a folder's website", { ...good(), builtIn: { ios: { bundleIdentifier: "com.kwazo.app" }, extra: { ...STORE_SERVER, webUrl: "http://localhost:5173" } } }, /links open http:\/\/localhost:5173/],
    ["a folder's copy named", { ...good(), builtIn: { ios: { bundleIdentifier: "com.kwazo.app" }, extra: { ...STORE_SERVER, copyName: "Feature 1" } } }, /names a folder's copy: "Feature 1"/],
    ["settings built for another app", { ...good(), builtIn: { ios: { bundleIdentifier: "com.aihomegym.dev.feature1" }, extra: STORE_SERVER } }, /settings name com\.aihomegym\.dev\.feature1/],
    ["settings that cannot be read", { ...good(), builtIn: null }, /settings built into the app could not be read/],
    ["no code of its own", { ...good(), ownCode: false }, /laptop's bundler/],
    ["signed for chosen devices", { ...good(), profile: { ProvisionedDevices: ["00008110-000A"], Entitlements: SIGNED } }, /chosen devices/],
    ["signed for every device of a company", { ...good(), profile: { ProvisionsAllDevices: true, Entitlements: SIGNED } }, /chosen devices/],
    ["signed for debugging", { ...good(), profile: { Entitlements: { ...SIGNED, "get-task-allow": true } } }, /debugging/],
    ["signed for another app", { ...good(), profile: { Entitlements: { ...SIGNED, "application-identifier": "T.com.kwazo.app.dev" } } }, /signed for T\.com\.kwazo\.app\.dev/],
    ["Apple's practice notifications", { ...good(), profile: { Entitlements: { ...SIGNED, "aps-environment": "development" } } }, /development ones/],
    ["no signing profile", { ...good(), profile: null }, /signing profile could not be read/],
    // 41b-iii: Apple's warning on 41i's first build (ITMS-90725), and what an app built with Xcode 27 needs at launch.
    ["built with Apple's iOS 26 tools", withInfo((i) => (i["DTSDKName"] = "iphoneos26.5")), /built with Apple's iOS 26 tools \(iphoneos26\.5\), not iOS 27's or later/],
    ["built for the simulator", withInfo((i) => (i["DTSDKName"] = "iphonesimulator27.2")), /built with Apple's tools for iphonesimulator27\.2/],
    ["built with tools it does not name", withInfo((i) => delete i["DTSDKName"]), /built with Apple's tools for undefined/],
    ["started the old way", withInfo((i) => delete i["UIApplicationSceneManifest"]), /does not start through Expo's one scene/],
    [
      "started by a scene not Expo's",
      withInfo((i) => (i["UIApplicationSceneManifest"] = { ...SCENE_MANIFEST, UISceneConfigurations: { UIWindowSceneSessionRoleApplication: [{ UISceneConfigurationName: "Default Configuration", UISceneDelegateClassName: "KWAZO.SceneDelegate" }] } })),
      /does not start through Expo's one scene/,
    ],
    ["opened in several windows at once", withInfo((i) => (i["UIApplicationSceneManifest"] = { ...SCENE_MANIFEST, UIApplicationSupportsMultipleScenes: true })), /does not start through Expo's one scene/],
  ])("refuses %s", (_case, facts, fault) => {
    const faults = iphoneStoreFaults(facts, expected);
    expect(faults.some((f) => fault.test(f))).toBe(true);
    expect(faults).toHaveLength(1);
  });

  it("refuses a file whose build number is not the one Expo says it built", () => {
    expect(iphoneStoreFaults(good(), { ...expected, buildNumber: "8" })).toEqual(["The build number inside is 7, but Expo says it built 8."]);
  });

  it("refuses an app whose Info.plist could not be read, with no other word", () => {
    expect(iphoneStoreFaults({ ...good(), info: null }, expected)).toEqual(["The app's Info.plist could not be read."]);
  });

  it("reads a whole .ipa: its Info.plist, the settings Expo built in, its signing profile and its code", () => {
    const facts = gather(join(fixtures, "kwazo-fixture.ipa"));
    expect(facts.app).toBe("KWAZO.app");
    expect((facts.info as Info)["CFBundleIdentifier"]).toBe("com.kwazo.app");
    expect((facts.info as Info)["NSAppTransportSecurity"]).toEqual({ NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: true });
    expect(facts.builtIn).toEqual({ name: "KWAZO", slug: "ai-home-gym", ios: { bundleIdentifier: "com.kwazo.app" }, extra: STORE_SERVER });
    expect(facts.profile).toMatchObject({ Entitlements: { "application-identifier": "ABCDE12345.com.kwazo.app", "get-task-allow": false } });
    expect(facts.ownCode).toBe(true);
  });
});

// ── which build `--send` sends ──────────────────────────────────────────────

describe("only the newest build, checked and unchanged since, is sent to Apple", () => {
  let builds = "";
  afterEach(() => {
    rmSync(builds, { recursive: true, force: true });
  });

  /** A build folder as `iphone-version` leaves it: the .ipa, and checked.json when it passed. */
  function aBuild(number: number, passed: boolean): string {
    const folder = join(builds, `iphone-${String(number)}`);
    mkdirSync(folder, { recursive: true });
    const ipa = join(folder, `kwazo-1.0.0-${String(number)}.ipa`);
    writeFileSync(ipa, `the app, build ${String(number)}`);
    if (passed) markChecked(folder, `expo-build-${String(number)}`, String(number), ipa);
    return folder;
  }

  function fresh(): void {
    builds = mkdtempSync(join(tmpdir(), "kwazo-sends-"));
  }

  it("sends the newest build that passed", () => {
    fresh();
    aBuild(8, true);
    aBuild(10, true);
    aBuild(9, true);
    expect(readyToSend(builds)).toEqual({ build: "expo-build-10", number: "10" });
  });

  it("refuses when no build passed, or none was made", () => {
    fresh();
    expect(() => readyToSend(join(builds, "none-here"))).toThrow(/No build has passed the check yet/);
    aBuild(9, false);
    expect(() => readyToSend(builds)).toThrow(/iphone-9, has not passed the check/);
  });

  it("refuses when the newest build did not pass, naming it, rather than sending an older one", () => {
    fresh();
    aBuild(9, true);
    aBuild(10, false);
    expect(() => readyToSend(builds)).toThrow(/The newest build, iphone-10, has not passed the check/);
  });

  it("refuses a file changed after it passed", () => {
    fresh();
    const folder = aBuild(9, true);
    writeFileSync(join(folder, "kwazo-1.0.0-9.ipa"), "another app");
    expect(() => readyToSend(builds)).toThrow(/iphone-9's file changed after it was checked/);
  });

  it("takes an earlier pass away before a build is checked again, so a refusal is never sent on an older word", () => {
    fresh();
    const folder = aBuild(9, true);
    clearChecked(folder);
    expect(() => readyToSend(builds)).toThrow(/iphone-9, has not passed the check/);
    clearChecked(folder);
  });
});

// ── Apple's property lists, as Python's own writer makes them (fixtures/iphone-store/make.py) ─────────────────

describe("reading Apple's property lists", () => {
  const fromPython = {
    // Past 2^53 a number would lose digits, so it is read as a bigint.
    Big: 2n ** 60n,
    Blob: new Uint8Array([0, 1, ...Buffer.from("KWAZO")]),
    Built: new Date(Date.UTC(2026, 11, 10, 6, 30, 0)),
    CFBundleDisplayName: "KWAZO",
    CFBundleIdentifier: "com.kwazo.app",
    CFBundleShortVersionString: "1.0.0",
    CFBundleURLTypes: [{ CFBundleURLSchemes: ["kwazo", "com.kwazo.app"] }],
    CFBundleVersion: "7",
    Empty: {},
    ITSAppUsesNonExemptEncryption: false,
    LSApplicationQueriesSchemes: ["instagram-stories"],
    LSRequiresIPhoneOS: true,
    MinimumOSVersion: "16.4",
    NSAppTransportSecurity: { NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: true },
    NSCameraUsageDescription: "KWAZO uses the camera — café \u{1F3CB} test.",
    Negative: -5,
    Ratio: 0.25,
    UIDeviceFamily: [1],
  };

  it("reads the binary form Xcode writes, every kind of value", () => {
    expect(readPlist(readFileSync(join(fixtures, "Info.bplist")))).toEqual(fromPython);
  });

  it("reads the XML form, to the same values", () => {
    expect(readPlist(readFileSync(join(fixtures, "Info.xml")))).toEqual(fromPython);
  });

  it("finds the XML plist inside a signing profile's signature, and says null when there is none", () => {
    const wrapped = Buffer.concat([Buffer.from([0x30, 0x82, 0x1f, 0x00]), readFileSync(join(fixtures, "Info.xml")), Buffer.from([0, 1, 2])]);
    expect(profilePlist(wrapped)).toEqual(fromPython);
    expect(profilePlist(Buffer.from("no plist here"))).toBeNull();
  });

  it("refuses what is not a property list, and a binary one cut short", () => {
    expect(() => readPlist(Buffer.from('{"json": true}'))).toThrow(/not a property list/);
    const bplist = readFileSync(join(fixtures, "Info.bplist"));
    expect(() => readPlist(bplist.subarray(0, 30))).toThrow(/cut short/);
  });

  it("keeps a key named __proto__ as a key, never as the object's prototype", () => {
    const xml = '<?xml version="1.0"?><plist version="1.0"><dict><key>__proto__</key><dict><key>polluted</key><true/></dict></dict></plist>';
    const read = readPlist(Buffer.from(xml)) as Record<string, unknown>;
    expect(Object.keys(read)).toEqual(["__proto__"]);
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });
});
