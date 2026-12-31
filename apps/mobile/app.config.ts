// Which app a build is: a folder's copy, or the store's. Kd's one phone holds a copy for
// each folder on his laptop, side by side: each has its own name under the icon,
// its own application id, and talks only to its own folder's api (CLAUDE.md §8).
// The store's app, KWAZO, is the one Google Play gets (`KWAZO_BUILD=store`, scripts/store.mjs).
// Expo loads this file alone, so the rule lives here and imports no other .ts.
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExpoConfig } from "expo/config";
import type { PhoneAppExtra } from "@app/shared";
import copies from "./copies.json";
import googleIphone from "./googleIphone.json";

export interface Copy {
  key: string;
  /** Under the icon and on the first screen. */
  name: string;
  applicationId: string;
  scheme: string;
  /** Reached through the USB cable (`adb reverse`), so the phone's own localhost. */
  apiUrl: string;
  /** The folder's website as its own FOLDER.md runs it (its api's WEB_ORIGIN), the start of the links a member
   *  shares. The cable reaches it from the phone only on 127.0.0.1 (localhost): exercise folders' 127.0.0.2 and
   *  127.0.0.3 open on the laptop alone. */
  webUrl: string;
  metroPort: number;
}

export const COPY_KEYS: readonly string[] = Object.keys(copies);

function isCopyKey(key: string): key is keyof typeof copies {
  return Object.hasOwn(copies, key);
}

/** The copy a folder's `.copy` file names. Anything else is refused, never guessed. */
export function copyFor(written: string): Copy {
  const key = written.trim();
  if (!isCopyKey(key)) {
    throw new Error(
      `apps/mobile/.copy must hold one of: ${COPY_KEYS.join(", ")}. It holds "${key}".`,
    );
  }
  const { name, apiPort, metroPort, webHost, webPort } = copies[key];
  return {
    key,
    name,
    applicationId: `com.aihomegym.dev.${key}`,
    scheme: `aihomegym-${key}`,
    apiUrl: `http://localhost:${String(apiPort)}`,
    webUrl: `http://${webHost}:${String(webPort)}`,
    metroPort,
  };
}

/** The online test server in place of the folder's own (ROADMAP Stage 5 item 21a-i): `PHONE_SERVER` is the
 *  api's https address and `PHONE_WEBSITE` the website's, set together when the bundler starts. The app reads
 *  them as it reads the folder's own, so the copy already installed needs no new build. Neither set: the cable. */
export function withServer(copy: Copy, env: Readonly<Record<string, string | undefined>>): Copy {
  const api = env.PHONE_SERVER?.trim() ?? "";
  const web = env.PHONE_WEBSITE?.trim() ?? "";
  if (api === "" && web === "") return copy;
  return { ...copy, apiUrl: httpsOrigin("PHONE_SERVER", api), webUrl: httpsOrigin("PHONE_WEBSITE", web) };
}

function httpsOrigin(name: string, written: string): string {
  const refused = new Error(`${name} must be an https address such as https://api.getkwazo.com. It holds "${written}".`);
  let url: URL;
  try {
    url = new URL(written);
  } catch {
    throw refused;
  }
  const bare = written.endsWith("/") ? written.slice(0, -1) : written;
  if (url.protocol !== "https:" || url.origin !== bare) throw refused;
  return url.origin;
}

/** Firebase's file for the Android app (ROADMAP Stage 5 item 18b-i), downloaded from the kwazo
 *  project's console and kept out of git: `apps/mobile/google-services.json`. A copy built without
 *  it runs, and gets no notifications. */
export const GOOGLE_SERVICES_FILE = "./google-services.json";

/** The photos permissions expo-screen-capture's Android code adds, kept out of the app. Its third,
 *  DETECT_SCREEN_CAPTURE, stays: from Android 14 the package watches for screenshots as it loads, and
 *  without it the app stops on opening (seen on Kd's phone, 2026-11-11). It asks the person nothing. */
export const SCREENSHOT_PERMISSIONS = ["android.permission.READ_EXTERNAL_STORAGE", "android.permission.READ_MEDIA_IMAGES"];

/** The reading permissions Save to phone's package (expo-media-library, 39a) brings, kept out of the app: the photos one
 *  from its own manifest, and the videos and music ones its setup plugin adds, which Expo applies by itself. The app only
 *  adds its own share cards to Photos, which Android 11 and newer allow with no permission, and never reads the phone's
 *  pictures, videos or music. Its WRITE_EXTERNAL_STORAGE (Android 12 and older) stays: Android 10 and older ask for it
 *  once, to save. */
export const PHOTO_READ_PERMISSIONS = [
  "android.permission.READ_MEDIA_VISUAL_USER_SELECTED",
  "android.permission.READ_MEDIA_VIDEO",
  "android.permission.READ_MEDIA_AUDIO",
];

/** What an iPhone shows under its question before KWAZO may use each thing (ROADMAP Stage 5 41a): one sentence, the
 *  reason in the person's own words. Every plugin that writes one of these is handed the same sentence (appConfig),
 *  since a plugin keeps a sentence already written only when it is handed none; the iPhone check reads the app it
 *  built and fails on any other sentence (apps/mobile/test/iphoneAsks.test.ts). Location "always" is written because
 *  the location package asks for it by name; the app never asks for it (41d): a run started on screen goes on with the
 *  screen locked on "While Using the App" (IPHONE_BACKGROUND). Face ID and the microphone are never asked, so they have
 *  no sentence. */
export const IPHONE_ASKS = {
  NSCameraUsageDescription:
    "KWAZO uses the camera to count your reps and check your form, and to take photos of your meals, your gym's updates and your share cards.",
  NSPhotoLibraryUsageDescription: "KWAZO opens only the photos you choose.",
  NSPhotoLibraryAddUsageDescription: "KWAZO saves the cards you make to your Photos.",
  NSLocationWhenInUseUsageDescription: "KWAZO uses your location to map and measure your runs.",
  NSLocationAlwaysAndWhenInUseUsageDescription: "KWAZO uses your location to keep measuring your run while your screen is locked.",
  NSMotionUsageDescription: "KWAZO uses your phone's motion to count your steps on an indoor run and to tell when you stop.",
  NSBluetoothAlwaysUsageDescription: "KWAZO connects to your heart rate strap to show your heart rate during a run.",
  // Apple Health (41f-i, 41f-ii): read only. Apple shows the first above its box's switches; the second is never shown,
  // since KWAZO asks to save nothing, and is written because Apple's upload check asks it of every app that uses Apple Health.
  NSHealthShareUsageDescription: "KWAZO reads your runs, workouts, daily steps and weigh-ins from Apple Health to add them to your account.",
  NSHealthUpdateUsageDescription: "KWAZO never saves anything to Apple Health.",
} as const;

/** Apple Health (41f-i), read only: the permission Apple asks every app that uses it to carry, with no clinical records
 *  ("access": none). Expo's build turns it on for the app's id at Apple. Sign in with Apple (41k-i): the permission its
 *  button and box need, switched on for com.kwazo.app at Apple on 2026-12-16. */
const NO_CLINICAL_RECORDS: string[] = [];
const SIGN_IN_WITH_APPLE: string[] = ["Default"];
export const IPHONE_ENTITLEMENTS = {
  "com.apple.developer.healthkit": true,
  "com.apple.developer.healthkit.access": NO_CLINICAL_RECORDS,
  "com.apple.developer.applesignin": SIGN_IN_WITH_APPLE,
};

/** KWAZO's iPhone client at Google (41k-i; Google Cloud, project "AI Home Gym", made 2026-12-16): Google's sign-in page
 *  opens the app again at this address when it is done. Not a secret: it is inside every copy of the app. */
export const GOOGLE_IPHONE_URL_SCHEME = `com.googleusercontent.apps.${googleIphone.clientId.replace(/\.apps\.googleusercontent\.com$/, "")}`;

/** The other apps an iPhone may be asked about (41b-i): Instagram's story screen alone, so the Share page offers Add to
 *  Instagram story only where Instagram is there to take it. An iPhone answers no about any app not listed here. */
export const IPHONE_ASKS_ABOUT = ["instagram-stories"] as const;

/** What an iPhone lets the app go on doing with its screen locked (41d, 41e), and nothing else. "location": a run's
 *  location, started while the app is on screen, keeps coming with "While Using the App", the iPhone showing its location
 *  mark at the top (Apple's page on allowsBackgroundLocationUpdates); without it the location package refuses a run's start
 *  outright. "audio": the run's voice is heard while the screen is locked. "bluetooth-central" (41e): the heart rate
 *  monitor the person connected goes on sending, and Apple wakes the app for each reading (Apple's Core Bluetooth
 *  background page), so a run keeps its heart rate with the screen locked, indoors as well. An indoor run asks for no
 *  location, so a locked iPhone with no monitor stops the app until it is opened again, and the steps the iPhone counted
 *  meanwhile are taken in then (Kd, 2026-12-11, rulings/2026-12-11-41d.md). */
export const IPHONE_BACKGROUND = ["audio", "bluetooth-central", "location"] as const;

/** The KWAZO sun (ROADMAP Stage 5 item 21m): every file the phone needs, and the night colour behind
 *  Android's icon shapes, so no edge can show whatever shape a phone maker cuts. */
export const BRAND = {
  icon: "./assets/brand/icon.png",
  adaptiveForeground: "./assets/brand/adaptive-foreground.png",
  adaptiveMonochrome: "./assets/brand/adaptive-monochrome.png",
  iosTinted: "./assets/brand/icon-tinted.png",
  notificationIcon: "./assets/notification-icon.png",
  splash: "./assets/brand/splash.png",
  night: "#00001B",
  violet: "#5B35D0",
} as const;

/** The store's app (ROADMAP Stage 5 21c-i): the one Google Play gets and testers install. Google Play never lets
 *  its id change once a file is uploaded. It talks to the online server alone, over https, and names no copy. */
export const STORE = {
  name: "KWAZO",
  applicationId: "com.kwazo.app",
  scheme: "kwazo",
  apiUrl: "https://api.getkwazo.com",
  webUrl: "https://getkwazo.com",
  version: "1.0.0",
  /** RevenueCat's public key for KWAZO's Google Play app (21e-ii; Kd, from RevenueCat's API keys page, 2026-12-13): made to
   *  be built into the app, and it sells only through Google Play. Never a secret key. */
  purchasesKey: "goog_YlzVppPtVuGUNBrOekGLgBppHkG", // gitleaks:allow a public key, inside every copy of the app
} as const;

/** What the store's app leaves out besides the screenshot block's: the bundler's overlay, which only a folder's
 *  copy uses, and setting the phone's own brightness, which nothing does (the pass brightens its own window). */
export const STORE_BLOCKED_PERMISSIONS = [
  ...SCREENSHOT_PERMISSIONS,
  ...PHOTO_READ_PERMISSIONS,
  "android.permission.SYSTEM_ALERT_WINDOW",
  "android.permission.WRITE_SETTINGS",
];

/** The store's code shrunk (ROADMAP Stage 5 21h-i): Android's shrinking tool takes out the code and the pictures nothing
 *  uses and gives what is left short names, in the store's Android build alone. keep-rules.pro holds what it cannot see
 *  is used; scripts/shrinkCheck.mjs reads the built file and refuses it if anything was lost. A folder's copy is built as
 *  before. The way back: the store's build handed no `android` settings here, and its next build is as it was. */
export function storeShrinking(): { enableMinifyInReleaseBuilds: boolean; enableShrinkResourcesInReleaseBuilds: boolean; extraProguardRules: string } {
  return {
    enableMinifyInReleaseBuilds: true,
    enableShrinkResourcesInReleaseBuilds: true,
    extraProguardRules: readFileSync(join(__dirname, "keep-rules.pro"), "utf8"),
  };
}

/** Google Play's highest build number. Each upload must carry a higher one than every upload before it. */
export const MOST_VERSION_CODE = 2_100_000_000;

interface Build {
  name: string;
  applicationId: string;
  scheme: string;
  extra: PhoneAppExtra;
  version: string;
  versionCode?: number;
  blockedPermissions: readonly string[];
  firebase: boolean;
  signedForTheStore: boolean;
}

/** RevenueCat's Test Store key for a folder's copy (21e-ii): `REVENUECAT_TEST_KEY`, or the laptop's own file
 *  `~/.kwazo/revenuecat-test-key.txt`, never in git. A copy's application id is not the store's, so Google Play sells it
 *  nothing; the Test Store sells it for nothing, and the server never counts what it sells. None: the copy sells
 *  nothing. A key not of the Test Store's shape is refused, never guessed. */
export function testStoreKey(env: Readonly<Record<string, string | undefined>>, home: string): string | null {
  const file = join(home, ".kwazo", "revenuecat-test-key.txt");
  const written = setting(env, "REVENUECAT_TEST_KEY") || (existsSync(file) ? readFileSync(file, "utf8").trim() : "");
  if (written === "") return null;
  if (!/^test_[A-Za-z0-9]{8,80}$/.test(written)) {
    throw new Error("REVENUECAT_TEST_KEY (or ~/.kwazo/revenuecat-test-key.txt) must be RevenueCat's Test Store key, test_ and its letters.");
  }
  return written;
}

export function configFor(copy: Copy, firebase = false, purchasesKey: string | null = null): ExpoConfig {
  return appConfig({
    name: copy.name,
    applicationId: copy.applicationId,
    scheme: copy.scheme,
    extra: { copyName: copy.name, apiUrl: copy.apiUrl, webUrl: copy.webUrl, ...(purchasesKey === null ? {} : { purchasesKey }) },
    version: "0.0.1",
    blockedPermissions: [...SCREENSHOT_PERMISSIONS, ...PHOTO_READ_PERMISSIONS],
    firebase,
    signedForTheStore: false,
  });
}

/** The Android apps Firebase's file names (`client[].client_info.android_client_info.package_name`). */
export function firebaseAppsIn(text: string): string[] {
  const parsed: unknown = JSON.parse(text);
  const clients: unknown = isRecord(parsed) ? parsed["client"] : undefined;
  if (!Array.isArray(clients)) return [];
  const listed: unknown[] = clients;
  return listed.flatMap((client) => {
    const info = isRecord(client) ? client["client_info"] : undefined;
    const android = isRecord(info) ? info["android_client_info"] : undefined;
    const name = isRecord(android) ? android["package_name"] : undefined;
    return typeof name === "string" ? [name] : [];
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The store's app. Refused, never guessed: a build number Google Play can take, Firebase's file naming this app
 *  (or testers get no notifications), and no folder's server address beside it. */
export function storeConfig(env: Readonly<Record<string, string | undefined>>, firebaseApps: readonly string[]): ExpoConfig {
  const written = env.KWAZO_VERSION_CODE?.trim() ?? "";
  const versionCode = /^[1-9]\d{0,9}$/.test(written) ? Number(written) : Number.NaN;
  if (!(versionCode <= MOST_VERSION_CODE)) {
    throw new Error(`KWAZO_VERSION_CODE must be a whole number from 1 to ${String(MOST_VERSION_CODE)}. It holds "${written}".`);
  }
  if (!firebaseApps.includes(STORE.applicationId)) {
    throw new Error(
      `google-services.json has no Android app ${STORE.applicationId}: add it to the kwazo project in Firebase and download the file again.`,
    );
  }
  for (const name of ["PHONE_SERVER", "PHONE_WEBSITE"] as const) {
    if ((env[name]?.trim() ?? "") !== "") throw new Error(`${name} is for a folder's copy. The store's app talks to ${STORE.apiUrl} alone.`);
  }
  return appConfig({
    name: STORE.name,
    applicationId: STORE.applicationId,
    scheme: STORE.scheme,
    extra: { apiUrl: STORE.apiUrl, webUrl: STORE.webUrl, purchasesKey: STORE.purchasesKey },
    version: STORE.version,
    versionCode,
    blockedPermissions: STORE_BLOCKED_PERMISSIONS,
    firebase: true,
    signedForTheStore: true,
  });
}

/** The store's iPhone app (ROADMAP Stage 5 41i): KWAZO's id and the online server, as Android's store app has, built in
 *  Expo's cloud (EAS Build, eas.json's `store` profile sets `KWAZO_BUILD=store-iphone`), which keeps its signing, and sent
 *  to Apple (scripts/iphoneStore.mjs). It needs no Firebase file and no Android build number: an iPhone's notifications
 *  are 41j's, and Expo numbers each iPhone build itself. Expo's project is KWAZO's, under Kd's Expo account. */
export const EXPO_PROJECT = { owner: "dhyanathepro", projectId: "043ceeed-a9aa-485e-9044-0088a196b9ac" } as const;

/** RevenueCat's public key for KWAZO's App Store app (41l; Kd made that app on 2026-12-31, `RUNBOOK/app-store.md`, "Paying
 *  through the App Store"): made to be built into the app, and it sells only through the App Store. With null the iPhone's
 *  store app sells nothing, and its KWAZO Pro page says so. Never a secret key, never Google Play's. */
export const IPHONE_PURCHASES_KEY: string | null = "appl_vqmcOMDoKJpknqaFagHiHBegHxl"; // gitleaks:allow a public key, inside every copy of the app

/** The store's iPhone app. Refused, never guessed: an Android build (its settings are storeConfig's), a folder's
 *  server address beside it, and a key to sell through that is not the App Store's. */
export function iphoneStoreConfig(env: Readonly<Record<string, string | undefined>>, purchasesKey: string | null = IPHONE_PURCHASES_KEY): ExpoConfig {
  if (setting(env, "EAS_BUILD_PLATFORM") === "android") {
    throw new Error("KWAZO_BUILD=store-iphone is the iPhone's. Android's store app is built on the laptop: corepack pnpm --filter mobile store-version.");
  }
  for (const name of ["PHONE_SERVER", "PHONE_WEBSITE"] as const) {
    if (setting(env, name) !== "") throw new Error(`${name} is for a folder's copy. The store's app talks to ${STORE.apiUrl} alone.`);
  }
  if (purchasesKey !== null && !/^appl_[A-Za-z0-9]{8,80}$/.test(purchasesKey)) {
    throw new Error("IPHONE_PURCHASES_KEY must be RevenueCat's public key for the App Store app: appl_ and its letters.");
  }
  const config = appConfig({
    name: STORE.name,
    applicationId: STORE.applicationId,
    scheme: STORE.scheme,
    extra: { apiUrl: STORE.apiUrl, webUrl: STORE.webUrl, ...(purchasesKey === null ? {} : { purchasesKey }) },
    version: STORE.version,
    blockedPermissions: STORE_BLOCKED_PERMISSIONS,
    firebase: false,
    signedForTheStore: false,
  });
  return {
    ...config,
    owner: EXPO_PROJECT.owner,
    // Apple asks at every upload whether the app uses encryption beyond the phone's own https: it does not.
    ios: { ...config.ios, config: { usesNonExemptEncryption: false } },
    extra: { ...config.extra, eas: { projectId: EXPO_PROJECT.projectId } },
  };
}

function appConfig(build: Build): ExpoConfig {
  const { extra } = build;
  return {
    name: build.name,
    slug: "ai-home-gym",
    version: build.version,
    orientation: "portrait",
    // Dark only, as the member web is (spec Part 6 §16.3a); the colour is the look's page.
    userInterfaceStyle: "dark",
    backgroundColor: "#0A0908",
    scheme: build.scheme,
    icon: BRAND.icon,
    // The picture is already a night scene, so iOS's dark look uses it as it is; the tinted look gets it in grey.
    ios: {
      // The same id as Android's: a folder's copy's for the iPhone check, com.kwazo.app for the store's.
      bundleIdentifier: build.applicationId,
      icon: { light: BRAND.icon, dark: BRAND.icon, tinted: BRAND.iosTinted },
      infoPlist: { ...IPHONE_ASKS, LSApplicationQueriesSchemes: [...IPHONE_ASKS_ABOUT], UIBackgroundModes: [...IPHONE_BACKGROUND] },
      entitlements: {
        ...IPHONE_ENTITLEMENTS,
        "com.apple.developer.healthkit.access": [...IPHONE_ENTITLEMENTS["com.apple.developer.healthkit.access"]],
        "com.apple.developer.applesignin": [...IPHONE_ENTITLEMENTS["com.apple.developer.applesignin"]],
      },
    },
    android: {
      package: build.applicationId,
      ...(build.versionCode === undefined ? {} : { versionCode: build.versionCode }),
      adaptiveIcon: { foregroundImage: BRAND.adaptiveForeground, backgroundColor: BRAND.night, monochromeImage: BRAND.adaptiveMonochrome },
      allowBackup: false,
      // expo-screen-capture (Add card, 20d) asks for these to tell the app a screenshot was taken on older Androids, which
      // nothing here uses; blanking a page needs neither, and Google Play asks a declaration for the photos permission.
      blockedPermissions: [...build.blockedPermissions],
      ...(build.firebase ? { googleServicesFile: GOOGLE_SERVICES_FILE } : {}),
    },
    // Keeps the key store's sign-in out of Android's backups, so it never lands on another phone.
    // shortNativeBuild: C++ build folders kept under Windows' path limit (its own file says why).
    // The meal photo (ROADMAP Stage 5 33b-i): the camera and the photos the person picks, and never the
    // microphone, which no feature uses.
    // An iPhone's sentences are IPHONE_ASKS', handed to each plugin that writes one; false takes a sentence away.
    plugins: [
      ["expo-secure-store", { faceIDPermission: false }],
      ["expo-camera", { cameraPermission: IPHONE_ASKS.NSCameraUsageDescription, microphonePermission: false, recordAudioAndroid: false }],
      [
        "expo-image-picker",
        {
          photosPermission: IPHONE_ASKS.NSPhotoLibraryUsageDescription,
          cameraPermission: IPHONE_ASKS.NSCameraUsageDescription,
          microphonePermission: false,
        },
      ],
      // A gym's messages as notifications (18b-i): the small icon and its colour on Android's bar.
      ["expo-notifications", { icon: BRAND.notificationIcon, color: BRAND.violet }],
      // Record a run (37a): the location while the app is in use, kept through a locked screen by a
      // service with its notification. Never "all the time": Android's own rule is that a service the
      // person starts keeps the location they gave the app in use.
      [
        "expo-location",
        {
          locationWhenInUsePermission: IPHONE_ASKS.NSLocationWhenInUseUsageDescription,
          locationAlwaysAndWhenInUsePermission: IPHONE_ASKS.NSLocationAlwaysAndWhenInUseUsageDescription,
          // The "always" key of iPhones before iOS 11, older than any iPhone the app runs on.
          locationAlwaysPermission: false,
          motionUsagePermission: IPHONE_ASKS.NSMotionUsageDescription,
          isAndroidBackgroundLocationEnabled: false,
          isAndroidForegroundServiceEnabled: true,
          // A run's location with the screen locked on an iPhone (41d): the package refuses to start a run without it.
          isIosBackgroundLocationEnabled: true,
        },
      ],
      // The opening screen (21m): the KWAZO sun and its planets on the night colour, centred at every size. Android 12 and
      // later always show it inside a circle, so the picture keeps everything within one.
      ["expo-splash-screen", { image: BRAND.splash, backgroundColor: BRAND.night, imageWidth: 240, resizeMode: "contain" }],
      "./plugins/shortNativeBuild.js",
      // The store's file is signed with KWAZO's own upload key, never the development one (21c-i).
      ...(build.signedForTheStore ? ["./plugins/storeSigning.js"] : []),
      // The pose library (the camera screen's, 53a, in every build; and the phone test's, 51a, in a folder's copy) would
      // send Google its usage reports: every build takes the sender away.
      "./plugins/noUsageReports.js",
      // Google's Health Connect library (runs from a watch, 40a) let into an app that runs from Android 7.
      "./plugins/healthConnect.js",
      // The run's map (37a) on iPhone (41a): its setup adds the map library to the iPhone project, which has no other
      // way to get it. Handed no Android settings, it changes nothing on Android.
      "@maplibre/maplibre-react-native",
      // Apple's new way of starting an app (41b-iii): an app built with Xcode 27, which Apple asks of every upload from
      // April 2027 and which fills the opened iPhone Duo, is stopped at launch on iOS 27 unless it starts this way. Expo
      // SDK 57's own switch (SDK 58 starts this way by itself). Handed no Android setting, it changes nothing on Android.
      // On iPhone it also writes its own defaults (test/iphoneSceneStart.test.ts holds all four), among them Expo's
      // ready-made iPhone modules, named here as every Xcode 27 build was made: a patch to one of those modules' iPhone
      // code would be dropped, so the test is red while any patch touches iPhone code (patches/ today: Android alone).
      // The store's Android build also gets its code shrunk (21h-i, storeShrinking).
      [
        "expo-build-properties",
        { ios: { enableSceneSupport: true, usePrecompiledModules: true }, ...(build.signedForTheStore ? { android: storeShrinking() } : {}) },
      ],
      // Google's sign-in package on iPhone (41k-i), by its own plugin: the address Google's page opens the app again at,
      // and three of its parts given what CocoaPods asks (41a found them). Nothing on Android.
      ["react-native-nitro-google-signin", { iosUrlScheme: GOOGLE_IPHONE_URL_SCHEME }],
      // The pose library's hidden copy of Google's download helper, taken out so sign-in's own is the one (its file).
      "./plugins/mediapipeFetcher.js",
      // Android's upright lock taken out (21h-iii-a): a phone is held upright by modules/screen-turn, and a tablet or an
      // opened folding phone turns, as Google Play asks. `orientation` above still keeps the iPhone upright.
      "./plugins/screenTurn.js",
      // The crop screen a profile photo passes through on Android ends in "Done", not "Crop" (38b).
      "./plugins/cropWord.js",
    ],
    extra,
  };
}

function setting(env: Readonly<Record<string, string | undefined>>, name: string): string {
  return env[name]?.trim() ?? "";
}

// The store's build says so (`KWAZO_BUILD=store`, set by scripts/store.mjs; `store-iphone`, set by eas.json); every
// other build is a folder's copy and must say which.
export default function config(): ExpoConfig {
  const build = setting(process.env, "KWAZO_BUILD");
  if (build === "store") {
    const file = join(__dirname, GOOGLE_SERVICES_FILE);
    return storeConfig(process.env, existsSync(file) ? firebaseAppsIn(readFileSync(file, "utf8")) : []);
  }
  if (build === "store-iphone") return iphoneStoreConfig(process.env);
  if (build !== "") {
    throw new Error(`KWAZO_BUILD is "store" or "store-iphone" for the store's app, or unset for a folder's copy. It holds "${build}".`);
  }
  let written: string;
  try {
    written = readFileSync(join(__dirname, ".copy"), "utf8");
  } catch {
    throw new Error(
      `apps/mobile/.copy is missing. Write one word in it: ${COPY_KEYS.join(", ")}.`,
    );
  }
  return configFor(withServer(copyFor(written), process.env), existsSync(join(__dirname, GOOGLE_SERVICES_FILE)), testStoreKey(process.env, homedir()));
}
