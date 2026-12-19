// An Expo config plugin for every build (app.config.ts; ROADMAP Stage 5 21h-iii-a). The app's `orientation: "portrait"`
// keeps the iPhone upright, and Expo writes the same into Android's manifest as `android:screenOrientation="portrait"`:
// a lock Google Play asks apps to drop for big screens (its note on version 487003), and which Android 16 ignores there
// anyway. This takes Android's away; modules/screen-turn asks Android for upright on a phone's screen as the app opens,
// and again whenever the screen changes, so a phone stays upright and a tablet or an opened folding phone turns.
const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

const LOCK = "android:screenOrientation";

/** The app's manifest with no way-up lock on its main screen, however often it runs. */
function withoutLock(manifest) {
  const main = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
  main.$ = Object.fromEntries(Object.entries(main.$).filter(([name]) => name !== LOCK));
  return manifest;
}

function screenTurn(config) {
  return withAndroidManifest(config, (c) => {
    c.modResults = withoutLock(c.modResults);
    return c;
  });
}

module.exports = screenTurn;
module.exports.withoutLock = withoutLock;
module.exports.LOCK = LOCK;
