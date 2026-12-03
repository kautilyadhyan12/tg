// An Expo config plugin for every build (app.config.ts; ROADMAP Stage 5 item 40a, runs from a watch through Health
// Connect). Google's Health Connect library (modules/health-connect) says it needs Android 8, and the app runs from
// Android 7. This lets the library into the app all the same: its classes are reached only once Health Connect says it is
// on the phone (`HealthConnectClient.getSdkStatus`), which it never is before Android 9, so an older phone simply has no
// "Connect a watch" to offer, and keeps everything else.
const { withAndroidManifest } = require("expo/config-plugins");

const LIBRARY = "androidx.health.connect.client";

/** The app's manifest letting the library in, once however often it runs. */
function withLibraryLetIn(manifest) {
  manifest.$ = { ...manifest.$, "xmlns:tools": "http://schemas.android.com/tools" };
  const sdk = manifest["uses-sdk"]?.[0] ?? { $: {} };
  const named = (sdk.$?.["tools:overrideLibrary"] ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  sdk.$ = { ...sdk.$, "tools:overrideLibrary": [...new Set([...named, LIBRARY])].join(",") };
  manifest["uses-sdk"] = [sdk];
  return manifest;
}

function healthConnect(config) {
  return withAndroidManifest(config, (c) => {
    c.modResults.manifest = withLibraryLetIn(c.modResults.manifest);
    return c;
  });
}

module.exports = healthConnect;
module.exports.withLibraryLetIn = withLibraryLetIn;
