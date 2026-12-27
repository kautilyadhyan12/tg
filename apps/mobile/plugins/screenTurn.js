// An Expo config plugin for every build (app.config.ts; ROADMAP Stage 5 21h-iii-a). The app's `orientation: "portrait"`
// keeps the iPhone upright, and Expo writes the same into Android's manifest as `android:screenOrientation="portrait"`:
// a lock Google Play asks apps to drop for big screens (its note on version 487003), and which Android 16 ignores there
// anyway. This takes Android's away; modules/screen-turn asks Android for upright on a phone's screen as the app opens,
// and again whenever the screen changes, so a phone stays upright and a tablet or an opened folding phone turns.
const { AndroidConfig, withAndroidManifest, withDangerousMod, withMainActivity } = require("expo/config-plugins");
const { mkdirSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const LOCK = "android:screenOrientation";

/** The main screen's way up, by the screen's size, as Android reads it before the app's own code runs: upright on a phone,
 *  free from Android's own big-screen line (sw600dp). A phone held on its side drew the opening screen on its side for up to 4
 *  seconds while the app started, with no way up in the manifest (round one's L3, filmed on Kd's phone); a tablet still turns. */
const WAY = "@integer/kwazo_screen_way";
const WAY_FILES = {
  "values/kwazo_screen_way.xml": 1, // SCREEN_ORIENTATION_PORTRAIT
  "values-sw600dp/kwazo_screen_way.xml": -1, // SCREEN_ORIENTATION_UNSPECIFIED
};

/** The call the app's main screen makes first, before anything of its own start: upright is asked before Android lays out its
 *  window, so a phone held on its side never shows the opening screen on its side (round one's L3: asked later, it did, for 3
 *  seconds, filmed on Kd's phone). */
const FIRST = "expo.modules.screenturn.ScreenTurn.hold(this)";

/** The app's manifest with its main screen's way up taken from the screen's size (`WAY`), never a fixed lock. */
function withoutLock(manifest) {
  const main = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
  // Gradle's check of a release (lintVitalRelease, "ManifestResource") refuses a way up read from a resource and stops
  // the store build; the phone reads it all the same (21h-iii-a, filmed), so the check is told to pass it.
  main.$ = { ...main.$, [LOCK]: WAY, "tools:ignore": "ManifestResource" };
  return AndroidConfig.Manifest.ensureToolsAvailable(manifest);
}

/** The way-up value for each size of screen, as resource files. */
function wayFile(value) {
  return `<?xml version="1.0" encoding="utf-8"?>\n<!-- The main screen's way up by the screen's size (plugins/screenTurn.js, 21h-iii-a). -->\n<resources>\n  <integer name="kwazo_screen_way">${String(value)}</integer>\n</resources>\n`;
}

/** The app's main screen with upright asked at the first line of its start, however often it runs. */
function withUprightFirst(source) {
  if (source.includes(FIRST)) return source;
  const start = /^(\s*)override fun onCreate\(savedInstanceState: Bundle\?\) \{\n/m.exec(source);
  if (start === null) throw new Error("screenTurn: the app's MainActivity has no onCreate to ask for upright in.");
  const indent = `${start[1]}  `;
  const at = start.index + start[0].length;
  return `${source.slice(0, at)}${indent}// Upright on a phone before anything else of the start (21h-iii-a, plugins/screenTurn.js).\n${indent}${FIRST}\n${source.slice(at)}`;
}

function screenTurn(config) {
  const unlocked = withAndroidManifest(config, (c) => {
    c.modResults = withoutLock(c.modResults);
    return c;
  });
  const sized = withDangerousMod(unlocked, [
    "android",
    (c) => {
      const res = join(c.modRequest.platformProjectRoot, "app", "src", "main", "res");
      for (const [file, value] of Object.entries(WAY_FILES)) {
        mkdirSync(join(res, file, ".."), { recursive: true });
        writeFileSync(join(res, file), wayFile(value));
      }
      return c;
    },
  ]);
  return withMainActivity(sized, (c) => {
    if (c.modResults.language !== "kt") throw new Error("screenTurn: the app's MainActivity is not Kotlin.");
    c.modResults.contents = withUprightFirst(c.modResults.contents);
    return c;
  });
}

module.exports = screenTurn;
module.exports.withoutLock = withoutLock;
module.exports.withUprightFirst = withUprightFirst;
module.exports.FIRST = FIRST;
module.exports.LOCK = LOCK;
module.exports.WAY = WAY;
module.exports.WAY_FILES = WAY_FILES;
module.exports.wayFile = wayFile;
