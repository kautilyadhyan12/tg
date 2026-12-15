// Reads the store's iPhone app after Expo's cloud built it (ROADMAP Stage 5 41i), before it goes to Apple, and refuses
// anything Apple would refuse or a tester should never get:
//   · the app's id, its version and build number, and Apple's question on encryption answered;
//   · the settings built into the app: the online server alone, over https, with no folder's copy named;
//   · no plain-http traffic allowed, and a sentence before each permission that is KWAZO's own, exactly as written;
//   · its own code inside it, never loaded from a laptop's bundler, and signed for the App Store, not for debugging;
//   · built with Apple's iOS 27 tools or later, and started through Expo's one scene, which those tools need (41b-iii).
//   node scripts/iphoneStoreCheck.mjs <the .ipa>     (with KWAZO_BUILD=store-iphone, as `iphone-version` runs it)
// The rules are iphoneStoreFaults(); gather() only reads the file.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { profilePlist, readPlist } from "./plist.mjs";

export const STORE_ID = "com.kwazo.app";
export const STORE_API = "https://api.getkwazo.com";
export const STORE_WEB = "https://getkwazo.com";

/** Every link scheme the app answers that names a folder's copy (app.config.ts copyFor), which a store app never may. */
const COPY_SCHEME = /^(aihomegym-|com\.aihomegym\.)/;

/** The App Transport Security keys that let plain http through, at the top and for one domain. */
const ANY_HTTP = ["NSAllowsArbitraryLoads", "NSAllowsArbitraryLoadsInWebContent", "NSAllowsArbitraryLoadsForMedia"];
const DOMAIN_HTTP = ["NSExceptionAllowsInsecureHTTPLoads", "NSTemporaryExceptionAllowsInsecureHTTPLoads"];

/** The oldest iOS whose tools Apple takes an upload from April 2027 (its warning on 41i's first build, ITMS-90725), and
 *  the first whose tools let the app fill the opened iPhone Duo. */
export const NEWEST_IOS_TOOLS = 27;

/** Apple's new way of starting an app (41b-iii), as Expo SDK 57's switch (expo-build-properties, ios.enableSceneSupport)
 *  writes it: one window, started by Expo's own scene. An app built with iOS 27's tools without it is stopped at launch. */
export const SCENE_MANIFEST = {
  UIApplicationSupportsMultipleScenes: false,
  UISceneConfigurations: {
    UIWindowSceneSessionRoleApplication: [{ UISceneConfigurationName: "Default Configuration", UISceneDelegateClassName: "EXExpoAppSceneDelegate" }],
  },
};

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Uint8Array) && !(value instanceof Date);
}

/** Every fault in what was gathered; none means the app may go to Apple.
 *  `expected`: the version, the sentences and the apps it may ask about, as app.config.ts writes them, and the build
 *  number Expo says it built (`buildNumber`), when the check is of a build Expo named. */
export function iphoneStoreFaults(facts, expected) {
  const faults = [];
  const info = facts.info;
  if (!isRecord(info)) return ["The app's Info.plist could not be read."];

  if (info.CFBundleIdentifier !== STORE_ID) faults.push(`The app's id is ${String(info.CFBundleIdentifier)}, not ${STORE_ID}.`);
  if (info.CFBundleShortVersionString !== expected.version) {
    faults.push(`The version is ${String(info.CFBundleShortVersionString)}, not ${expected.version}.`);
  }
  if (typeof info.CFBundleVersion !== "string" || !/^[1-9]\d{0,8}$/.test(info.CFBundleVersion)) {
    faults.push(`The build number is ${String(info.CFBundleVersion)}, not a whole number.`);
  } else if (expected.buildNumber !== undefined && info.CFBundleVersion !== expected.buildNumber) {
    faults.push(`The build number inside is ${info.CFBundleVersion}, but Expo says it built ${expected.buildNumber}.`);
  }
  if (info.ITSAppUsesNonExemptEncryption !== false) faults.push("It does not answer Apple's question on encryption (ITSAppUsesNonExemptEncryption is not false).");

  const ats = info.NSAppTransportSecurity;
  if (isRecord(ats)) {
    for (const key of ANY_HTTP) if (ats[key] === true) faults.push(`It allows plain-http traffic (${key}).`);
    const domains = isRecord(ats.NSExceptionDomains) ? ats.NSExceptionDomains : {};
    for (const [domain, rules] of Object.entries(domains)) {
      if (isRecord(rules) && DOMAIN_HTTP.some((key) => rules[key] === true)) faults.push(`It allows plain-http traffic to ${domain}.`);
    }
  }

  const asks = Object.fromEntries(Object.entries(info).filter(([key]) => key.endsWith("UsageDescription")));
  for (const [key, sentence] of Object.entries(expected.asks)) {
    if (!(key in asks)) faults.push(`It has no sentence for ${key}.`);
    else if (asks[key] !== sentence) faults.push(`Its sentence for ${key} is not KWAZO's: "${String(asks[key])}".`);
  }
  for (const [key, sentence] of Object.entries(asks)) {
    if (!(key in expected.asks)) faults.push(`It has a sentence KWAZO never wrote, for ${key}: "${String(sentence)}".`);
  }
  const asksAbout = Array.isArray(info.LSApplicationQueriesSchemes) ? info.LSApplicationQueriesSchemes : [];
  if (JSON.stringify([...asksAbout].sort()) !== JSON.stringify([...expected.asksAbout].sort())) {
    faults.push(`It may ask the phone about ${asksAbout.length === 0 ? "no app" : asksAbout.join(", ")}, not ${expected.asksAbout.join(", ")}.`);
  }

  const types = Array.isArray(info.CFBundleURLTypes) ? info.CFBundleURLTypes : [];
  const schemes = types.flatMap((t) => (isRecord(t) && Array.isArray(t.CFBundleURLSchemes) ? t.CFBundleURLSchemes : []));
  if (!schemes.includes("kwazo")) faults.push("It does not open kwazo:// links.");
  for (const scheme of schemes) if (typeof scheme === "string" && COPY_SCHEME.test(scheme)) faults.push(`It opens a folder's copy's links: ${scheme}://.`);

  const built = facts.builtIn;
  if (!isRecord(built)) {
    faults.push("The settings built into the app could not be read.");
  } else {
    const extra = isRecord(built.extra) ? built.extra : {};
    if (extra.apiUrl !== STORE_API) faults.push(`It talks to ${String(extra.apiUrl)}, not ${STORE_API}.`);
    if (extra.webUrl !== STORE_WEB) faults.push(`Its links open ${String(extra.webUrl)}, not ${STORE_WEB}.`);
    if (extra.copyName !== undefined) faults.push(`It names a folder's copy: "${String(extra.copyName)}".`);
    const ios = isRecord(built.ios) ? built.ios : {};
    if (ios.bundleIdentifier !== STORE_ID) faults.push(`Its built-in settings name ${String(ios.bundleIdentifier)}, not ${STORE_ID}.`);
  }

  if (!facts.ownCode) faults.push("It has no code of its own inside (main.jsbundle): it would load it from a laptop's bundler.");

  const tools = /^iphoneos(\d+)(?:\.\d+)*$/.exec(String(info.DTSDKName));
  if (tools === null) {
    faults.push(`It was built with Apple's tools for ${String(info.DTSDKName)}, not an iPhone's iOS ${NEWEST_IOS_TOOLS} or later.`);
  } else if (Number(tools[1]) < NEWEST_IOS_TOOLS) {
    faults.push(
      `It was built with Apple's iOS ${tools[1]} tools (${String(info.DTSDKName)}), not iOS ${NEWEST_IOS_TOOLS}'s or later: Apple refuses those from April 2027, and the opened iPhone Duo shows it in a small box.`,
    );
  }
  if (!isDeepStrictEqual(info.UIApplicationSceneManifest, SCENE_MANIFEST)) {
    faults.push("It does not start through Expo's one scene (UIApplicationSceneManifest): built with iOS 27's tools, it is stopped at launch.");
  }

  const profile = facts.profile;
  if (!isRecord(profile)) {
    faults.push("Its signing profile could not be read.");
  } else {
    if (profile.ProvisionedDevices !== undefined || profile.ProvisionsAllDevices === true) {
      faults.push("It is signed for chosen devices, not for the App Store.");
    }
    const rights = isRecord(profile.Entitlements) ? profile.Entitlements : {};
    if (rights["get-task-allow"] !== false) faults.push("It is signed for debugging (get-task-allow is not false).");
    const appId = rights["application-identifier"];
    if (typeof appId !== "string" || !appId.endsWith(`.${STORE_ID}`)) faults.push(`It is signed for ${String(appId)}, not ${STORE_ID}.`);
    const push = rights["aps-environment"];
    if (push !== undefined && push !== "production") faults.push(`Its notifications are Apple's ${String(push)} ones, not production.`);
  }
  return faults;
}

// ── which build may be sent ──────────────────────────────────────────────────

/** A build's folder under store-builds/: `iphone-<build number>`. */
const BUILD_FOLDER = /^iphone-([1-9]\d{0,8})$/;
const CHECKED = "checked.json";

export const sha256Of = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

/** Takes away a build's earlier pass before it is checked again, so a build the newest check refuses is never sent on
 *  an older check's word. */
export function clearChecked(folder) {
  rmSync(join(folder, CHECKED), { force: true });
}

/** Writes down that a build passed the check: Expo's id for it, its number and the hash of the file that passed. */
export function markChecked(folder, build, number, ipa) {
  writeFileSync(join(folder, CHECKED), `${JSON.stringify({ build, number, ipa: sha256Of(ipa) }, null, 2)}\n`);
}

/** The build `--send` sends: the newest one, only if it passed the check and its file is the one that passed. A newer
 *  build that did not pass stops the send by name, never falling back to an older one without a word. */
export function readyToSend(builds) {
  const folders = existsSync(builds) ? readdirSync(builds).filter((name) => BUILD_FOLDER.test(name)) : [];
  folders.sort((a, b) => Number(b.slice(7)) - Number(a.slice(7)));
  const newest = folders[0];
  if (newest === undefined) throw new Error("No build has passed the check yet: corepack pnpm --filter mobile iphone-version");
  const record = join(builds, newest, CHECKED);
  if (!existsSync(record)) {
    throw new Error(`The newest build, ${newest}, has not passed the check. Put it right and build again, or check it again: --check <Expo's build id>.`);
  }
  const checked = JSON.parse(readFileSync(record, "utf8"));
  const ipa = readdirSync(join(builds, newest)).find((name) => name.endsWith(".ipa"));
  if (ipa === undefined || sha256Of(join(builds, newest, ipa)) !== checked.ipa) {
    throw new Error(`${newest}'s file changed after it was checked. Check it again: --check ${String(checked.build)}`);
  }
  if (typeof checked.build !== "string" || `iphone-${String(checked.number)}` !== newest) throw new Error(`${record} is not this build's.`);
  return { build: checked.build, number: String(checked.number) };
}

// ── gathering ────────────────────────────────────────────────────────────────

const windows = process.platform === "win32";

/** Unpacks the .ipa (a zip) with the system's own tar, which reads zip files on Windows, as storeCheck.mjs does. */
function unpack(file) {
  const into = mkdtempSync(join(tmpdir(), "kwazo-iphone-"));
  const done = windows
    ? spawnSync(join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe"), ["-xf", file, "-C", into], { encoding: "utf8" })
    : spawnSync("unzip", ["-q", file, "-d", into], { encoding: "utf8" });
  if (done.status !== 0) throw new Error(`Could not unpack ${file}:\n${done.stdout ?? ""}${done.stderr ?? ""}`);
  return into;
}

function readOr(path, read) {
  try {
    return existsSync(path) ? read(readFileSync(path)) : null;
  } catch {
    return null;
  }
}

/** The facts of one .ipa: its Info.plist, the settings Expo built in, its signing profile, and whether its code is in it. */
export function gather(ipa) {
  const unpacked = unpack(ipa);
  try {
    const payload = join(unpacked, "Payload");
    const apps = existsSync(payload) ? readdirSync(payload).filter((name) => name.endsWith(".app")) : [];
    if (apps.length !== 1) throw new Error(`${ipa} must hold one app in Payload/; it holds ${String(apps.length)}.`);
    const app = join(payload, apps[0]);
    return {
      app: apps[0],
      info: readOr(join(app, "Info.plist"), readPlist),
      builtIn: readOr(join(app, "EXConstants.bundle", "app.config"), (bytes) => JSON.parse(bytes.toString("utf8"))),
      profile: readOr(join(app, "embedded.mobileprovision"), profilePlist),
      ownCode: existsSync(join(app, "main.jsbundle")),
    };
  } finally {
    rmSync(unpacked, { recursive: true, force: true });
  }
}

/** What app.config.ts writes for the store's iPhone app, read through Expo as the build read it. */
export function expectedFrom(config) {
  const plist = isRecord(config?.ios?.infoPlist) ? config.ios.infoPlist : {};
  return {
    version: String(config?.version),
    asks: Object.fromEntries(Object.entries(plist).filter(([key]) => key.endsWith("UsageDescription"))),
    asksAbout: Array.isArray(plist.LSApplicationQueriesSchemes) ? plist.LSApplicationQueriesSchemes : [],
  };
}

export function readExpected(env = process.env) {
  if (env.KWAZO_BUILD !== "store-iphone") throw new Error("Run it with KWAZO_BUILD=store-iphone, as `iphone-version` does.");
  // From the phone app's own folder, wherever the check is started from.
  const cwd = join(dirname(fileURLToPath(import.meta.url)), "..");
  const done = spawnSync("corepack pnpm exec expo config --json --type prebuild", { cwd, encoding: "utf8", shell: true, env, maxBuffer: 16 * 1024 * 1024 });
  const text = `${done.stdout ?? ""}`;
  if (done.status !== 0) throw new Error(`Expo could not read app.config.ts:\n${text}${done.stderr ?? ""}`);
  return expectedFrom(JSON.parse(text.slice(text.indexOf("{"))));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [ipa] = process.argv.slice(2);
  if (ipa === undefined) {
    console.error("KWAZO_BUILD=store-iphone node scripts/iphoneStoreCheck.mjs <the .ipa>");
    process.exit(2);
  }
  const facts = gather(ipa);
  const faults = iphoneStoreFaults(facts, readExpected());
  console.log(`Checked ${facts.app}: ${String(facts.info?.CFBundleIdentifier)} ${String(facts.info?.CFBundleShortVersionString)} (${String(facts.info?.CFBundleVersion)}).`);
  if (faults.length > 0) {
    console.error(`\nNot ready for Apple:\n${faults.map((f) => `  - ${f}`).join("\n")}\n`);
    process.exit(1);
  }
  console.log("Ready for Apple: every check passed.");
}
