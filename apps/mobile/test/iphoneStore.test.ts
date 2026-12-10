import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { env } from "node:process";
import { describe, expect, it } from "vitest";
import { phoneAppExtraSchema } from "@app/shared";
import config, { EXPO_PROJECT, IPHONE_ASKS, IPHONE_ASKS_ABOUT, STORE, iphoneStoreConfig } from "../app.config";
import { expectedFrom, gather, iphoneStoreFaults, type IphoneFacts } from "../scripts/iphoneStoreCheck.mjs";
import { profilePlist, readPlist } from "../scripts/plist.mjs";

// The store's iPhone app on TestFlight (ROADMAP Stage 5 41i): built in Expo's cloud, which keeps its signing, checked on
// the laptop before it goes to Apple.

const mobile = join(__dirname, "..");
const repo = join(mobile, "..", "..");
const fixtures = join(__dirname, "fixtures", "iphone-store");
const read = (path: string): string => readFileSync(join(mobile, path), "utf8");

/** Every file 41i adds that is not a test: what the public repository publishes. */
const ADDED = [
  "eas.json",
  "scripts/iphoneStore.mjs",
  "scripts/iphoneStoreCheck.mjs",
  "scripts/plist.mjs",
  "tools/eas/package.json",
  "../../RUNBOOK/app-store.md",
];

interface EasJson {
  cli: { version: string; appVersionSource: string; requireCommit: boolean };
  build: Record<string, { env?: Record<string, string>; credentialsSource?: string; distribution?: string; autoIncrement?: boolean }>;
  submit: Record<string, { ios?: Record<string, unknown> }>;
}
const easJson = JSON.parse(read("eas.json")) as EasJson;

describe("the worst thing: KWAZO's Apple signing or anybody's sign-in published (the repository is public)", () => {
  it.each(ADDED)("%s holds no key, password, token or email address", (path) => {
    const text = read(path);
    expect(text).not.toMatch(/-----BEGIN [A-Z ]*(PRIVATE KEY|CERTIFICATE)-----/);
    expect(text).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}/);
    expect(text).not.toMatch(/\b(EXPO_TOKEN|EXPO_APPLE_PASSWORD|EXPO_APPLE_APP_SPECIFIC_PASSWORD|FASTLANE_PASSWORD)\s*[=:]\s*\S/);
    expect(text).not.toMatch(/AuthKey_[A-Z0-9]{10}\.p8/);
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
      ["check-ignore", "apps/mobile/AuthKey_ABCDE12345.p8", "dist.p12", "apps/mobile/x.mobileprovision", "apps/mobile/credentials.json", "apps/mobile/store-builds/iphone-7/kwazo-1.0.0-7.ipa"],
      { cwd: repo, encoding: "utf8" },
    );
    expect(ignored.stdout.trim().split(/\r?\n/)).toHaveLength(5);
  });

  it("the built app talks to the online server alone, over https, naming no copy", () => {
    const store = iphoneStoreConfig({});
    expect(phoneAppExtraSchema.parse(store.extra)).toEqual({ apiUrl: "https://api.getkwazo.com", webUrl: "https://getkwazo.com" });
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
    expect(iphoneStoreConfig({}).ios?.infoPlist).toEqual({ ...IPHONE_ASKS, LSApplicationQueriesSchemes: [...IPHONE_ASKS_ABOUT] });
  });

  it("needs no Firebase file and no Android upload key, which Expo's cloud never has", () => {
    const store = iphoneStoreConfig({});
    expect(store.android?.googleServicesFile).toBeUndefined();
    expect(store.plugins).not.toContain("./plugins/storeSigning.js");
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

describe("the check before an iPhone build goes to Apple", () => {
  it("passes the store's app as app.config.ts writes it", () => {
    expect(expected.version).toBe(STORE.version);
    expect(expected.asks).toEqual(IPHONE_ASKS);
    expect(iphoneStoreFaults(good(), expected)).toEqual([]);
  });

  it.each<[string, IphoneFacts, RegExp]>([
    ["another app's id", withInfo((i) => (i["CFBundleIdentifier"] = "com.aihomegym.dev.feature1")), /id is com\.aihomegym\.dev\.feature1/],
    ["another version", withInfo((i) => (i["CFBundleShortVersionString"] = "0.0.1")), /version is 0\.0\.1/],
    ["no build number", withInfo((i) => delete i["CFBundleVersion"]), /build number/],
    ["the encryption question unanswered", withInfo((i) => delete i["ITSAppUsesNonExemptEncryption"]), /encryption/],
    ["plain http everywhere", withInfo((i) => (i["NSAppTransportSecurity"] = { NSAllowsArbitraryLoads: true })), /plain-http traffic \(NSAllowsArbitraryLoads\)/],
    [
      "plain http to one server",
      withInfo((i) => (i["NSAppTransportSecurity"] = { NSExceptionDomains: { "192.168.1.5": { NSExceptionAllowsInsecureHTTPLoads: true } } })),
      /plain-http traffic to 192\.168\.1\.5/,
    ],
    ["a sentence KWAZO never wrote", withInfo((i) => (i["NSMicrophoneUsageDescription"] = "Allow $(PRODUCT_NAME) to access your microphone")), /never wrote, for NSMicrophoneUsageDescription/],
    ["a sentence changed by a package", withInfo((i) => (i["NSCameraUsageDescription"] = "Allow $(PRODUCT_NAME) to access your camera")), /sentence for NSCameraUsageDescription is not KWAZO's/],
    ["a sentence missing", withInfo((i) => delete i["NSMotionUsageDescription"]), /no sentence for NSMotionUsageDescription/],
    ["asking about another app", withInfo((i) => (i["LSApplicationQueriesSchemes"] = ["instagram-stories", "whatsapp"])), /ask the phone about instagram-stories, whatsapp/],
    ["a folder's copy's links", withInfo((i) => (i["CFBundleURLTypes"] = [{ CFBundleURLSchemes: ["kwazo", "aihomegym-feature1"] }])), /aihomegym-feature1/],
    ["no kwazo:// links", withInfo((i) => (i["CFBundleURLTypes"] = [])), /kwazo:\/\/ links/],
    ["a laptop's server", { ...good(), builtIn: { ios: { bundleIdentifier: "com.kwazo.app" }, extra: { apiUrl: "http://localhost:3000", webUrl: "https://getkwazo.com" } } }, /talks to http:\/\/localhost:3000/],
    ["a folder's website", { ...good(), builtIn: { ios: { bundleIdentifier: "com.kwazo.app" }, extra: { apiUrl: "https://api.getkwazo.com", webUrl: "http://localhost:5173" } } }, /links open http:\/\/localhost:5173/],
    [
      "a folder's copy named",
      { ...good(), builtIn: { ios: { bundleIdentifier: "com.kwazo.app" }, extra: { copyName: "Feature 1", apiUrl: "https://api.getkwazo.com", webUrl: "https://getkwazo.com" } } },
      /names a folder's copy: "Feature 1"/,
    ],
    ["settings that cannot be read", { ...good(), builtIn: null }, /settings built into the app could not be read/],
    ["no code of its own", { ...good(), ownCode: false }, /laptop's bundler/],
    ["signed for chosen devices", { ...good(), profile: { ProvisionedDevices: ["00008110-000A"], Entitlements: { "application-identifier": "T.com.kwazo.app", "get-task-allow": false } } }, /chosen devices/],
    ["signed for debugging", { ...good(), profile: { Entitlements: { "application-identifier": "T.com.kwazo.app", "get-task-allow": true } } }, /debugging/],
    ["signed for another app", { ...good(), profile: { Entitlements: { "application-identifier": "T.com.kwazo.app.dev", "get-task-allow": false } } }, /signed for T\.com\.kwazo\.app\.dev/],
    ["Apple's practice notifications", { ...good(), profile: { Entitlements: { "application-identifier": "T.com.kwazo.app", "get-task-allow": false, "aps-environment": "development" } } }, /development ones/],
    ["no signing profile", { ...good(), profile: null }, /signing profile could not be read/],
  ])("refuses %s", (_case, facts, fault) => {
    const faults = iphoneStoreFaults(facts, expected);
    expect(faults.some((f) => fault.test(f))).toBe(true);
    expect(faults).toHaveLength(1);
  });

  it("refuses an app whose Info.plist could not be read, with no other word", () => {
    expect(iphoneStoreFaults({ ...good(), info: null }, expected)).toEqual(["The app's Info.plist could not be read."]);
  });

  it("reads a whole .ipa: its Info.plist, the settings Expo built in, its signing profile and its code", () => {
    const facts = gather(join(fixtures, "kwazo-fixture.ipa"));
    expect(facts.app).toBe("KWAZO.app");
    expect((facts.info as Info)["CFBundleIdentifier"]).toBe("com.kwazo.app");
    expect((facts.info as Info)["NSAppTransportSecurity"]).toEqual({ NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: true });
    expect(facts.builtIn).toEqual({
      name: "KWAZO",
      slug: "ai-home-gym",
      ios: { bundleIdentifier: "com.kwazo.app" },
      extra: { apiUrl: "https://api.getkwazo.com", webUrl: "https://getkwazo.com" },
    });
    expect(facts.profile).toMatchObject({ Entitlements: { "application-identifier": "ABCDE12345.com.kwazo.app", "get-task-allow": false } });
    expect(facts.ownCode).toBe(true);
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
    expect(() => readPlist(Buffer.from("{\"json\": true}"))).toThrow(/not a property list/);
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
