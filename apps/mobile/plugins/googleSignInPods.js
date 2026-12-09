// An Expo config plugin for every build (app.config.ts; ROADMAP Stage 5 41a). Google's sign-in package for iPhone
// (react-native-nitro-google-signin, through Google's GoogleSignIn) needs three of its parts given "modular headers", or
// `pod install` refuses: "The Swift pod `AppCheckCore` depends upon `GoogleUtilities` and `RecaptchaInterop`, which do not
// define modules" (the iPhone check's first run, 2026-12-08). These are the very three lines the package's own plugin
// writes. Its plugin is not used yet: it also wants the iPhone's Google id, which comes with Sign in with Google on
// iPhone (41k), and it would add Google's services to the Android build. 41k takes the package's plugin and drops this.
// iPhone only: Android's build is the same with or without it.
const { withPodfile } = require("expo/config-plugins");

const MARK = "# googleSignInPods (apps/mobile/plugins/googleSignInPods.js)";
const PODS = ["  pod 'AppCheckCore', :modular_headers => true", "  pod 'GoogleUtilities', :modular_headers => true", "  pod 'RecaptchaInterop', :modular_headers => true"];

/** The Podfile with the three lines just before the app target's native modules, once however often it runs. */
function withModularPods(podfile) {
  const lines = podfile.split("\n");
  const start = lines.indexOf(`  ${MARK}`);
  const kept = start === -1 ? lines : [...lines.slice(0, start), ...lines.slice(start + 1 + PODS.length)];
  const at = kept.findIndex((line) => line.includes("use_native_modules"));
  if (at === -1) throw new Error("googleSignInPods: the Podfile has no use_native_modules line to put the three pods before.");
  return [...kept.slice(0, at), `  ${MARK}`, ...PODS, ...kept.slice(at)].join("\n");
}

function googleSignInPods(config) {
  return withPodfile(config, (c) => {
    c.modResults.contents = withModularPods(c.modResults.contents);
    return c;
  });
}

module.exports = googleSignInPods;
module.exports.withModularPods = withModularPods;
module.exports.PODS = PODS;
