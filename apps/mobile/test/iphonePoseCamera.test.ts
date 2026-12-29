import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { IPHONE_ASKS } from "../app.config";
import { SHOWN_LEAST, STILL_MOST, brightness, outsideConnections } from "../scripts/iphoneCameraChecks.mjs";
import { colours } from "../src/look/colours";
import { MOST_TEXT_GROWTH } from "../src/look/sizing";
import { MODELS } from "../../../packages/movement/scripts/phoneRun";
import { BODY_RULES, BODY_SIZES, TAG_LEFT, TAG_WORDS } from "../src/camera/skeleton";
import { ANSWERS, ANSWER_LIMIT, CLIP, MIDDLE_LIMIT, judgeCameraTrial } from "./cameraTrial";
import { insideTheIphoneCheck, setting } from "./iphoneSetting";
import { IPHONE_LIBRARY, type LaptopReading } from "./poseTrial";

// The camera screen's camera on an iPhone (ROADMAP Stage 5 41g), modules/pose-camera/ios: in the app people install. The
// worst thing it could do to a person is keep or send their camera picture or their body's points: a still of them in the
// iPhone's app switcher, a file, a log line, or Google's usage report (Kd, 2026-10-18: "NOTHING SHOULD BE ONLINE ... EXCEPT
// THE END RESULT"). GitHub's Linux machines never build it, so its source is read here, as Android's is
// (test/poseCamera.test.ts); the iPhone check builds it on GitHub's Mac, checks its rules there and reads a clip with it.

const mobile = join(__dirname, "..");
const MODULE = join(mobile, "modules", "pose-camera", "ios");
const text = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

function filesUnder(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const swiftFiles = filesUnder(MODULE).filter((p) => p.endsWith(".swift"));
const name = (path: string): string => relative(MODULE, path).replace(/\\/g, "/");
/** The app's own code: every file an iPhone build holds. */
const appFiles = swiftFiles.filter((p) => !name(p).startsWith("Trial/"));
const trialFiles = swiftFiles.filter((p) => name(p).startsWith("Trial/"));
const TRIAL_GATE = "#if KWAZO_POSE_TRIAL && targetEnvironment(simulator)";
/** The app's code with what only the iPhone check's own build compiles taken out. */
const withoutTrial = (source: string): string => source.replace(/#if KWAZO_POSE_TRIAL && targetEnvironment\(simulator\)\n[\s\S]*?#endif\n/g, "");
/** Code without its comments: the words of a comment are never what the code does. */
const bare = (source: string): string => source.replace(/\/\/.*$/gm, "");
const code = appFiles.map((p) => bare(withoutTrial(text(p)))).join("\n");
const file = (n: string): string => text(join(MODULE, n));
const view = file("PoseCameraView.swift");
const opening = file("PoseOpening.swift");
const screen = file("PoseCameraScreen.swift");
const models = file("PoseModels.swift");
const camera = file("CameraSource.swift");
const podspec = file("PoseCamera.podspec");
const full = MODELS.find((m) => m.size === "full");

describe("the worst thing first: the iPhone's camera keeps and sends nothing of a person (41g)", () => {
  it("its code is these files, and only these", () => {
    expect(swiftFiles.map(name).sort()).toEqual([
      "Ahead.swift",
      "CameraSource.swift",
      "Handover.swift",
      "PhoneAxes.swift",
      "PoseCameraModule.swift",
      "PoseCameraScreen.swift",
      "PoseCameraView.swift",
      "PoseModels.swift",
      "PoseOpening.swift",
      "Trial/CameraTrial.swift",
      "Trial/ClipSource.swift",
    ]);
  });

  it("no file is written, no picture is made into one, nothing is recorded or kept", () => {
    // What it may use at all: the camera, the motion readings, the pictures' memory, the pose library, the screen. Nothing
    // that stores (Photos, ImageIO, CloudKit, Core Data, SQLite) or reaches out (Network, WebKit) can be imported.
    const imported = [...new Set(appFiles.flatMap((p) => [...text(p).matchAll(/^import (\w+)$/gm)].map((m) => m[1])))].sort();
    expect(imported).toEqual(["AVFoundation", "CoreMotion", "CoreVideo", "ExpoModulesCore", "Foundation", "MediaPipeTasksVision", "QuartzCore", "UIKit", "VideoToolbox"]);
    expect(code).not.toMatch(
      /FileManager|FileHandle|OutputStream|\.write\(|write\(to:|createFile|fopen|fwrite|AVAssetWriter|AVCaptureMovieFileOutput|AVCapturePhotoOutput|AVCaptureFileOutput|UserDefaults|NSKeyedArchiver|NSCoding|NSFileCoordinator|jpegData|pngData|heicData|UIImageWriteToSavedPhotosAlbum|PHPhotoLibrary|PHAsset|CGImageDestination|NSUbiquitousKeyValueStore|CKContainer|CKDatabase|NSPersistentContainer|CoreData|sqlite|documentDirectory|cachesDirectory|temporaryDirectory|NSTemporaryDirectory|SecItem|UIPasteboard|ReplayKit|RPScreenRecorder|dlopen|dlsym|NSClassFromString/,
    );
    // Its one read: the model the build put in the app.
    expect(code.match(/Bundle\(|Bundle\.main/g)).toHaveLength(2);
    expect(models).toContain('Bundle.main.path(forResource: poseModelName, ofType: "task")');
    expect(models).toContain('?? Bundle(for: Made.self).path(forResource: poseModelName, ofType: "task")');
  });

  it("nothing reaches the internet: no address, no connection, no web library", () => {
    expect(code).not.toMatch(/URLSession|URLRequest|NSURLConnection|NWConnection|NWListener|import Network|CFSocket|CFStream|Socket|GTMSession|WKWebView|SFSafari|openURL|https?:\/\//i);
  });

  it("the iPhone's log is told a failure's kind, never a point", () => {
    expect(code).not.toMatch(/\bprint\(|debugPrint\(|\bdump\(|os_log|\bLogger\(|OSLog|fputs|FileHandle\.standard/);
    expect(code.match(/NSLog\(/g)).toHaveLength(1);
    expect(opening).toContain('NSLog("PoseCamera: the %@ stopped", reason)');
    // `reason` is one of two words.
    expect([...opening.matchAll(/fail\("(\w+)"\)/g)].map((m) => m[1]).sort()).toEqual(["camera", "camera", "model", "model", "model", "model"]);
  });

  it("each answer goes to the screen, with the picture it was read from, and nowhere else", () => {
    expect(code.match(/onPose\(/g)).toHaveLength(1);
    expect(view).toContain("self.screen.show(answer)\n        self.onPose(answer.event)");
    // The picture kept only while it is out with the model, and let go with its answer.
    expect(opening).toContain("let read = out[at]\n    // It and every earlier picture are no longer out.\n    out = out.filter { $0.key > at }");
    expect(opening).toContain("out = [:]");
  });

  it("the iPhone's app switcher keeps no still of the person: the picture is taken off the moment the app leaves the front", () => {
    expect(screen).toContain("forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in\n      self?.cover(true)");
    expect(screen).toContain("forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in\n      self?.cover(false)");
    expect(screen).toContain("shown.layer.contents = nil\n    body.show(nil, aspect: 0)");
    // Nothing comes back on the screen while the app is not in front, and a view made then starts covered.
    expect(screen).toContain("func show(_ answer: PoseAnswer) {\n    guard !covered else { return }");
    expect(screen).toContain("covered = UIApplication.shared.applicationState != .active");
  });

  it("Google's pose library sends Google no usage report: its usage client taken out, its start answered \"unavailable\"", () => {
    // The library's own fallback, read in its machine code on GitHub's Mac (2026-12-14): a client that cannot start leaves
    // the library its logger that does nothing. The camera trial shows the model still reading, and no connection opened.
    const stand = file("NoUsageReports.cpp");
    expect(filesUnder(MODULE).filter((p) => /\.(cpp|mm|m|c|h)$/.test(p)).map(name)).toEqual(["NoUsageReports.cpp"]);
    expect(stand).toContain(
      '__asm__("__ZN9mediapipe5tasks4core7logging15google_internal21ClearcutLoggingClient6CreateENS3_28ClearcutLoggingClientOptionsE");',
    );
    expect(stand).toContain("constexpr std::uintptr_t kUnavailable = (std::uintptr_t{14} << 2) + 1;");
    expect(stand).toContain("return kwazo_no_usage::NoClient{kwazo_no_usage::kUnavailable, nullptr};");
    // Never in an unnamed namespace, which would make the answer this file's alone and the linker never see it.
    expect(stand).not.toContain("namespace {");
    expect(stand).toContain('__attribute__((used, visibility("default"))) kwazo_no_usage::NoClient KwazoNoUsageClient(void* options)');
    // Nothing else in it: no include but the integer types, no call out.
    expect(stand.match(/^#include .*$/gm)).toEqual(["#include <cstdint>"]);
    expect(bare(stand)).not.toMatch(/http|socket|fopen|write|NSURL|dlopen|dlsym/i);
    const plugin = text(join(mobile, "plugins", "mediapipeFetcher.js"));
    expect(plugin).toContain('const REPORTER = ["clearcut_logging_client.o"];');
  });

  it("the iPhone check proves it at every change: the still the iPhone keeps as the app leaves, and every connection the app makes", () => {
    const step = (/- name: the camera reads a clip\n([\s\S]*?)\n {6}- name: /.exec(text(join(mobile, "..", "..", ".github", "workflows", "iphone.yml")))?.[1]) ?? "";
    // Every connection the app's own process holds, every two seconds while it reads, and all of its log.
    expect(step).toContain('lsof -nP -a -i -p "$pid"');
    expect(step).toContain('--predicate "processID == $pid"');
    expect(step).toContain('node apps/mobile/scripts/iphoneCameraChecks.mjs connections "$RUNNER_TEMP/camera-network.log" "$RUNNER_TEMP/camera-lsof.txt"');
    // Then the app is left as a person leaves it, and the still Apple keeps for the app switcher is measured beside the
    // screen it was taken from.
    expect(step).toContain('xcrun simctl launch "$DEVICE" com.apple.Preferences');
    expect(step).toContain('rm -rf "$snapshots"');
    expect(step).toContain("-name '*.ktx' -not -path '*downscaled*'");
    expect(step).toContain('node apps/mobile/scripts/iphoneCameraChecks.mjs still "$RUNNER_TEMP/shown.bmp" "$RUNNER_TEMP/still.bmp"');
  });

  it("the module asks for no permission of its own: the camera's question is the app's, asked before the camera screen", () => {
    expect(code).not.toMatch(/requestAccess|authorizationStatus|requestAuthorization|Info\.plist|NSCameraUsageDescription/);
    expect(IPHONE_ASKS.NSCameraUsageDescription).toMatch(/count your reps and check your form/);
  });

  it("what stands in for the camera is in the iPhone check's own build alone, and only in Apple's simulator", () => {
    for (const path of trialFiles) {
      const source = text(path).trimEnd();
      expect(source.startsWith(`${TRIAL_GATE}\n`)).toBe(true);
      expect(source.endsWith("\n#endif")).toBe(true);
      expect(source.match(/^#endif$/gm)).toHaveLength(1);
    }
    // Every gate in the app's own code is the same, and outside them nothing names the trial.
    const gates = appFiles.flatMap((p) => text(p).match(/^\s*#if .*$/gm) ?? []);
    expect(gates.map((g) => g.trim())).toEqual([TRIAL_GATE, TRIAL_GATE]);
    expect(code).not.toMatch(/ClipSource|CameraTrial\./);
    expect(view).toContain(`${TRIAL_GATE}\n    if let clip = ClipSource.inDocuments() { return clip }\n    #endif\n    return CameraSource()`);
    // The podspec takes the trial's files only in a build made with KWAZO_POSE_TRIAL=1 (scripts/iphone-build.sh, alone).
    const gated = /trial = ENV\['KWAZO_POSE_TRIAL'\] == '1'[\s\S]*if trial\n([\s\S]*?)\n {2}end\nend/.exec(podspec);
    expect(gated?.[1]).toContain("s.source_files = ['*.swift', '*.cpp', 'Trial/*.swift']");
    expect(gated?.[1]).toContain("SWIFT_ACTIVE_COMPILATION_CONDITIONS");
    expect(podspec.replace(gated?.[1] ?? "", "")).not.toContain("'Trial/");
    expect(podspec).toContain("s.source_files   = ['*.swift', '*.cpp']");
  });
});

describe("the walk's Try the camera (part 63)", () => {
  const part = text(join(mobile, "walk", "flows", "screens", "63-try-camera.yaml"));
  const walk = text(join(mobile, "walk", "walk.mjs"));

  it("pictures the camera's set only while the camera is still counting it, never one turned to counting by hand", () => {
    expect(part).toMatch(/- assertVisible: "Reps, weight, pause"\n- assertNotVisible: "Skip exercise"\n- takeScreenshot: 63-try-camera\n/);
    // The pause outlasts the camera screen's five seconds with no picture.
    expect(part).toMatch(/visible: "No screen shows these words"\n\s+timeout: 8000/);
    expect(opening).toContain("private let quietSeconds = 5.0");
  });

  it("puts the clip in the app's own folder after sign-in, which clears it, and before the screens", () => {
    expect(walk).toMatch(/if \(!cameraClip\(device, appId, say\)\) failed = true;\n\s+if \(!part\("screens", true\)\) failed = true;/);
    expect(walk).toContain('join(folder, "Documents", "camera-clip.mp4")');
    expect(text(join(mobile, "walk", "flows", "sign-in-email.yaml"))).toContain("clearState: true");
  });
});

describe("the camera let go when the screen says so", () => {
  it("taken off the screen (Follow along, Count this set myself, End) or resting (Pause), the view lets the camera go", () => {
    expect(view).toContain("if window == nil { stop() } else if wanted { start() }");
    expect(view).toContain("if active && window != nil { start() } else if !active { stop() }");
    expect(view).toContain("private func stop() {\n    opening?.close()\n    opening = nil\n    screen.clear()");
    // Closed: the camera stopped, the motion readings stopped, the model let go, once.
    expect(opening).toMatch(/func close\(\) \{\n\s+lock\.lock\(\)\n\s+if closed \{[\s\S]*?source\.stop\(\)\n\s+if motion\.isDeviceMotionActive \{ motion\.stopDeviceMotionUpdates\(\) \}/);
    expect(camera).toContain("if session.isRunning { session.stopRunning() }");
  });

  it("a camera that gives no picture for five seconds while the app is in front has stopped, and the set is counted by hand", () => {
    expect(opening).toContain("private let quietSeconds = 5.0");
    expect(opening).toContain("let inFront = UIApplication.shared.applicationState == .active");
    expect(opening).toContain("} else if now - lastPicture > quietSeconds {");
  });
});

describe("the same camera as Android's (51b-ii, 53a to 53i)", () => {
  it("the model reads the picture upright and never mirrored; the screen mirrors it as it shows it, the body's points with it", () => {
    expect(camera).toContain("AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .front)");
    expect(camera).toContain("connection.automaticallyAdjustsVideoMirroring = false\n        connection.isVideoMirrored = false");
    expect(camera).toContain("connection.videoOrientation = CameraSource.orientation(of: way)");
    expect(screen).toContain("shown.transform = CGAffineTransform(scaleX: -1, y: 1)");
    expect(screen).toContain("shown.layer.contentsGravity = .resizeAspectFill");
    // The picture and the points drawn on it are laid by one rule, Android's own (`CUT_ABOVE`, 53q-i).
    expect(screen).toContain("private let cutAbove: CGFloat = 0.75");
    expect(screen).toContain("let tall = max(view.width / aspect, view.height)\n  let wide = tall * aspect\n  return CGRect(x: (view.width - wide) / 2, y: (view.height - tall) * cutAbove, width: wide, height: tall)");
    expect(screen).toContain("let at = aspect > 0 && bounds.width > 0 && bounds.height > 0 ? laid(bounds.size, aspect: aspect) : bounds");
    expect(screen).toContain("let picture = laid(bounds.size, aspect: aspect)");
    expect(screen).toContain("xs[k] = w - (picture.minX + CGFloat(x) * picture.width)");
    expect(screen).toContain("ys[k] = picture.minY + CGFloat(y) * picture.height");
    expect(screen).toContain("seen[k] = x.isFinite && y.isFinite && p[k * 4 + 2] >= sure && p[k * 4 + 3] >= sure");
    // The words over the corners stay on the screen and clear of the clock, wherever the person stands.
    expect(screen).toContain("let x = max(inside.left + wordsEdge, CGFloat(d.tagLeft), min(middle - tagWide / 2, w - inside.right - wordsEdge - tagWide))");
    expect(screen).toContain("let y = max(inside.top + wordsEdge / 4, CGFloat(d.tagTop), boxTop - tagAbove - tagTall)");
  });

  it("an iPhone turned while the camera is on: set up again for the screen as it is now, and nothing read before the turn is shown or counted (53q-i)", () => {
    const own = text(join(mobile, "modules", "pose-camera", "ios", "PoseCameraView.swift"));
    expect(own).toContain("let way = wayNow\n    let made = PoseOpening(");
    expect(own).toMatch(/guard self\.wayNow == way else \{\n\s+self\.stop\(\)\n\s+if self\.wanted \{ self\.start\(\) \}\n\s+return\n\s+\}\n[^]*?self\.screen\.show\(answer\)\n\s+self\.onPose\(answer\.event\)/);
  });

  it("one stream, the model's, at a steady speed no faster than it reads, in the picture 51b-ii ran", () => {
    expect(camera).toContain("session.sessionPreset = .vga640x480");
    expect(camera).toContain("output.alwaysDiscardsLateVideoFrames = true");
    expect(camera.match(/addOutput\(/g)).toHaveLength(1);
    expect(camera).toContain("device.activeVideoMinFrameDuration = each\n      device.activeVideoMaxFrameDuration = each");
    expect(file("PhoneAxes.swift")).toContain("static let framesMost = 24\n  static let framesLeast = 15");
    // Set once the camera's settings are in and before it starts: Apple sets the speed back as the preset or the input
    // changes.
    const committed = camera.indexOf("session.commitConfiguration()\n    // A steady speed");
    expect(committed).toBeGreaterThan(0);
    expect(camera.indexOf("device.activeVideoMinFrameDuration = each")).toBeGreaterThan(committed);
    expect(camera.indexOf("session.startRunning()")).toBeGreaterThan(camera.indexOf("device.unlockForConfiguration()"));
    expect(camera.match(/session\.commitConfiguration\(\)/g)).toHaveLength(3);
    // The camera never changes the app's sound: the coach's voice and the person's music keep theirs.
    expect(camera).toContain("session.automaticallyConfiguresApplicationAudioSession = false");
  });

  it("one picture read and one waiting, one lost after half a second, none handed over to wait for nothing (53f, 53i)", () => {
    expect(opening).toContain("private let outMost = 2");
    expect(opening).toContain("private let lostMs: Int64 = 500");
    expect(opening).toMatch(/guard let model else \{ return \}\n\s+let now = PoseOpening\.nowMs\(\)\n\s+guard handover\.mayHand\(now\) else \{ return \}\n(\s+\/\/.*\n)+\s+guard let copy = copied\(buffer\) else \{\n\s+fail\("model"\)/);
    // The newest four pictures out are kept, so a late answer still finds its picture and a model that stops answering
    // keeps no pile of them.
    expect(opening).toContain("private let keptOut = outMost * 2");
    expect(opening).toMatch(/out\[time\] = \(copy, frame\)\n(\s+\/\/.*\n)+\s+while out\.count > keptOut, let oldest = out\.keys\.min\(\) \{ out\[oldest\] = nil \}/);
    expect(opening).not.toMatch(/now - lostMs/);
    expect(opening).toMatch(/handover\.handed\(time\)\n\s+do \{\n\s+try model\.detectAsync\(image: MPImage\(pixelBuffer: copy\), timestampInMilliseconds: Int\(time\)\)/);
    expect(opening).toContain("handover.answered(at, at: PoseOpening.nowMs())");
    const handover = file("Handover.swift");
    expect(handover).toContain("while let first = out.first, now - first > lostMs {");
    expect(handover).toContain("if out.isEmpty { return true }\n    if out.count >= most { return false }");
    expect(handover).toContain("guard let read = reads.least(), let gap = gaps.most() else { return true }\n    return readingSince + read - now < gap");
    expect(handover).toContain("while let next = out.first, next <= time { out.removeFirst() }");
  });

  it("each set and each Resume reads on a model of its own, made ahead while the person rests, and its answers go to it alone", () => {
    const ahead = file("Ahead.swift");
    expect(ahead).toContain("let ready = spare\n    spare = nil\n    let model = try ready ?? make()\n    inUse.append(model)");
    expect(ahead).toContain("guard given(back: model) else { return }\n    if !shown || !inUse.isEmpty || spare != nil { return }");
    expect(ahead).toContain("guard let at = inUse.firstIndex(where: { $0 === model }) else { return false }");
    expect(models).toContain("for name in [UIApplication.didEnterBackgroundNotification, UIApplication.didReceiveMemoryWarningNotification]");
    expect(opening).toMatch(/let kept = !self\.closed\n\s+if kept \{\n\s+mine\.to = self\n\s+self\.made = mine\n\s+self\.landmarker = mine\.landmarker/);
    expect(opening).toContain("if !kept { models.unused(mine) }");
    expect(opening).toContain("mine?.to = nil");
    expect(opening).toContain("let shown = UIApplication.shared.applicationState != .background");
    expect(opening).toContain("PoseModels.maker.async { PoseModels.ahead().closed(mine, shown: shown) }");
  });

  it("the full model, asked for one person, at the sureness every kept file was measured with, on the main chip, reading live", () => {
    expect(models).toContain('let poseModelName = "pose_landmarker_full"');
    expect(models).toContain("let poseSure: Float = 0.5");
    expect(models).toContain("options.baseOptions.delegate = .CPU");
    expect(models).not.toMatch(/\.GPU|NNAPI|CoreML/);
    expect(models).toContain("options.runningMode = .liveStream");
    expect(models).toContain("options.numPoses = 1");
    for (const setting of ["minPoseDetectionConfidence", "minPosePresenceConfidence", "minTrackingConfidence"]) {
      expect(models).toContain(`options.${setting} = poseSure`);
    }
    expect(models).toContain("options.shouldOutputSegmentationMasks = false");
  });

  it("the build fetches the very model the laptop measured with, and refuses any other", () => {
    expect(full).toBeDefined();
    expect(podspec).toContain(`file: '${String(full?.name)}.task'`);
    expect(podspec).toContain(`bytes: ${String(full?.bytes)},`);
    expect(podspec).toContain(`sha256: '${String(full?.sha256)}'`);
    expect(podspec).toContain(`url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/${String(full?.name)}/float16/1/${String(full?.name)}.task'`);
    expect(podspec).toContain("unless fetched && whole_model.call(part)");
    expect(podspec).toContain("s.resources      = ['model/pose_landmarker_full.task']");
    expect(readFileSync(join(mobile, ".gitignore"), "utf8")).toContain("modules/pose-camera/ios/model/");
  });

  it("Google's pose library is Android's own version", () => {
    const android = text(join(mobile, "modules", "pose-camera", "android", "build.gradle"));
    const version = /tasks-vision:([\d.]+)"/.exec(android)?.[1];
    expect(version).toBe("1.0.0");
    expect(podspec).toContain(`s.dependency 'MediaPipeTasksVision', '${version ?? ""}'`);
    expect(file("Trial/CameraTrial.swift")).toContain(`static let library = "${IPHONE_LIBRARY}"`);
  });

  it("each answer carries what Android's does, by the same names, the app's code reading both alike", () => {
    for (const key of ['"t": Double(time)', '"width": Double(width)', '"height": Double(height)', '"gravity": g ?? [Double]()', '"turn": Double(PhoneAxes.turn(of: way))', '"spin": spin.since(now: CACurrentMediaTime()) ?? [Double]()', '"people": people']) {
      expect(opening).toContain(key);
    }
    expect(opening).toContain('people.append(["points": flat, "world": flatWorld])');
    // Gravity made Android's (PhoneAxes.swift, checked on the Mac), and judged on the clock the answers are.
    expect(opening).toContain("PhoneAxes.androidGravity(x: reading.gravity.x, y: reading.gravity.y, z: reading.gravity.z)");
    expect(opening).toContain("let g = CACurrentMediaTime() - gravityAt <= gravityStaleSeconds ? gravity : nil");
  });

  it("the app hands over its rules, words and colours, as on Android", () => {
    const module = file("PoseCameraModule.swift");
    expect(module).toContain('Prop("drawing") { (view: PoseCameraView, drawing: BodyDrawing) in view.setDrawing(drawing) }');
    expect(module).toContain('Prop("active") { (view: PoseCameraView, active: Bool) in view.setActive(active) }');
    expect(module).toContain('Events("onPose", "onProblem")');
    // The trial draws the app's own drawing (CameraSet.tsx's BODY_DRAWING), every value of it.
    const trial = file("Trial/CameraTrial.swift");
    expect(trial).toContain(`lines: [${BODY_RULES.lines.join(", ")}]`);
    expect(trial).toContain(`joints: [${BODY_RULES.joints.join(", ")}]`);
    expect(trial).toContain(`nose: ${String(BODY_RULES.nose)},\n    sure: ${String(BODY_RULES.sure)},\n    room: ${String(BODY_RULES.room)},`);
    const cameraSet = text(join(mobile, "src", "screens", "camera", "CameraSet.tsx"));
    const words = /export const TRACKING_WORDS = "([^"]+)";/.exec(cameraSet)?.[1] ?? "";
    expect(trial).toContain(`words: "${words.toUpperCase()}",`);
    expect(cameraSet).toContain("font: fonts.bold,");
    const look = text(join(mobile, "src", "look", "Txt.tsx"));
    expect(trial).toContain(`font: "${/\n\s+bold: "([^"]+)"/.exec(look)?.[1] ?? ""}",`);
    expect(cameraSet).toContain("wordsSize: TAG_WORDS.size,");
    expect(trial).toContain(`wordsSize: ${String(TAG_WORDS.size)},\n    wordsLine: ${String(TAG_WORDS.line)},\n    wordsSpacing: ${String(TAG_WORDS.spacing)},`);
    expect(trial).toContain(`wordsGrowth: ${String(MOST_TEXT_GROWTH)},`);
    // The body's own sizes, the same as Android's (questionPicture.test.ts holds those to `BODY_SIZES`), the tag's with them.
    const screenFile = file("PoseCameraScreen.swift");
    const size = (name: string): number => Number(new RegExp(`private let ${name}: CGFloat = ([\\d.]+)`).exec(screenFile)?.[1]);
    expect({ halo: size("haloWidth"), glow: size("glowWidth"), line: size("lineWidth"), ring: size("ringRadius"), ringLine: size("ringWidth"), dot: size("dotRadius"), corner: size("cornerWidth"), edge: size("cornerEdge"), arm: size("cornerArm"), turn: size("cornerTurn") }).toEqual(BODY_SIZES);
    const kotlin = text(join(mobile, "modules", "pose-camera", "android", "src", "main", "java", "expo", "modules", "posecamera", "PoseCameraView.kt"));
    for (const [swift, android] of [["tagAbove", "TAG_ABOVE_DP"], ["tagSide", "TAG_SIDE_DP"], ["tagEdge", "TAG_EDGE_DP"]] as const) {
      expect(kotlin).toContain(`private const val ${android} = ${String(size(swift))}f`);
    }
    expect(trial).toContain(`tagTop: 0,\n    tagLeft: ${String(TAG_LEFT)})`);
    expect(kotlin).toContain("val head = maxOf(d.tagTop.toFloat() * density, boxTop - TAG_ABOVE_DP * density - tagTall)");
    expect(kotlin).toContain("val from = maxOf(d.tagLeft.toFloat() * density, minOf(middle - tagWide / 2f, w - TAG_RIGHT_DP * density - tagWide))");
    expect(kotlin).toContain(`private const val TAG_RIGHT_DP = ${String(size("wordsEdge"))}f`);
    // Each colour as React Native's processColor hands it over (alpha, red, green, blue; alpha rounded from its share).
    const argb = (css: string): string => {
      const hex = /^#([0-9a-f]{6})$/i.exec(css);
      const rgba = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(css.replace(/\s/g, ""));
      const [a, r, g, b] = hex ? [255, ...[0, 2, 4].map((i) => parseInt(hex[1]?.slice(i, i + 2) ?? "", 16))] : rgba ? [Math.round(Number(rgba[4]) * 255), Number(rgba[1]), Number(rgba[2]), Number(rgba[3])] : [];
      const n = [a, r, g, b].map((v) => (v ?? 0).toString(16).toUpperCase().padStart(2, "0")).join("");
      return `0x${n.slice(0, 4)}_${n.slice(4)}`;
    };
    for (const [key, colour] of [["line", colours.bodyLine], ["glow", colours.bodyGlow], ["halo", colours.bodyHalo], ["joint", colours.bodyJoint], ["gold", colours.gold], ["box", colours.trackBox], ["boxEdge", colours.trackBoxEdge], ["onBox", colours.onTrackBox]] as const) {
      expect(cameraSet).toContain(`${key}: argb(colours.${{ line: "bodyLine", glow: "bodyGlow", halo: "bodyHalo", joint: "bodyJoint", gold: "gold", box: "trackBox", boxEdge: "trackBoxEdge", onBox: "onTrackBox" }[key]}),`);
      expect(trial).toMatch(new RegExp(`\\b${key}: ${argb(colour)}[,)]`));
    }
  });
});

// The check's two judgements (scripts/iphoneCameraChecks.mjs), on what GitHub's Mac printed on the line (run 49245565753,
// 2026-12-14): before-log.txt and before-lsof.txt are the app's own lines with Google's usage client still in the library
// (its log as `log show --info --debug` wrote it, each line cut at 240 characters; its connections as the line's sampler
// wrote them, lsof's own columns 8 to 10); shown.bmp the trial's own picture of the clip on the screen, made small.
const CHECKS = join(__dirname, "fixtures", "camera-checks");

describe("judging the app's connections while the camera reads", () => {
  it("names Google's usage report, as the app sent it with the library as Google builds it", () => {
    expect(outsideConnections(text(join(CHECKS, "before-log.txt")), text(join(CHECKS, "before-lsof.txt")))).toEqual([
      "began GTMSessionFetcher",
      "connected to 172.217.117.4:443",
      "looked up play.googleapis.com.",
    ]);
  });

  it("each sign of it alone is enough: a look-up, a connection, the upload helper's task", () => {
    expect(outsideConnections("nw_resolver_host_resolve_callback [C1.1.1] error=NoError(0) hostname=play.googleapis.com. addr=IPv4#1", "")).toHaveLength(1);
    expect(outsideConnections("", "Feature2 23922 runner 30u IPv4 0x1 0t0 TCP 192.168.64.6:55252->172.217.117.4:443 (ESTABLISHED)")).toHaveLength(1);
    expect(outsideConnections("Created background task <_UIBackgroundTaskInfo: 0x1>: taskID = 2, taskName = GTMSessionFetcher, creationTime = 3128", "")).toHaveLength(1);
  });

  it("passes what stays on the Mac, and nothing at all", () => {
    expect(outsideConnections("hostname=localhost. addr=IPv4#7f000001", "Feature2 1 runner 30u IPv4 0x1 0t0 TCP 127.0.0.1:55001->127.0.0.1:3001 (ESTABLISHED)\nFeature2 1 runner 31u IPv6 0x1 0t0 TCP [::1]:55002->[::1]:3001 (ESTABLISHED)")).toEqual([]);
    expect(outsideConnections("", "")).toEqual([]);
  });
});

/** A BMP of the size given, every point the colour given, as `sips -s format bmp` writes one (24 bits, rows from the foot). */
function plainBmp(width: number, height: number, value: number): Buffer {
  const row = Math.floor((24 * width + 31) / 32) * 4;
  const out = Buffer.alloc(54 + row * height, 0);
  out.write("BM", 0, "latin1");
  out.writeUInt32LE(out.length, 2);
  out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(width, 18);
  out.writeInt32LE(height, 22);
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  for (let y = 0; y < height; y++) out.fill(value, 54 + y * row, 54 + y * row + width * 3);
  return out;
}

describe("judging the still the iPhone keeps for its app switcher", () => {
  const shown = readFileSync(join(CHECKS, "shown.bmp"));

  it("knows the clip on the screen for bright, and a black still for dark", () => {
    expect(brightness(shown)).toBeGreaterThan(SHOWN_LEAST);
    expect(brightness(plainBmp(60, 130, 0))).toBe(0);
    expect(brightness(plainBmp(61, 3, 200))).toBe(200);
  });

  it("would fail a still with the person's picture on it", () => {
    expect(brightness(shown)).toBeGreaterThan(STILL_MOST);
  });

  it("refuses what it cannot read", () => {
    expect(() => brightness(Buffer.from("not a picture"))).toThrow(/Not a BMP/);
  });
});

// The camera trial's judging, tested here on every push; the iPhone's own answers are judged on GitHub's Mac, where the check
// hands this file their path (IPHONE_CAMERA_TRIAL).
const FIXTURE = join(__dirname, "fixtures", "pose-trial");
const laptop = JSON.parse(readFileSync(join(FIXTURE, "laptop.json"), "utf8")) as LaptopReading;
const pinned = { bytes: full?.bytes ?? 0, sha256: full?.sha256 ?? "" };

/** The iPhone's file as CameraTrial.swift writes it: the clip read live, twice and more, from the laptop's points. */
function iphoneFile(change: (answers: Record<string, unknown>[]) => void = () => undefined): unknown {
  const answers: Record<string, unknown>[] = [];
  for (let k = 0; k < ANSWERS + 6; k++) {
    const frame = k % laptop.frames.length;
    const points = laptop.frames[frame]?.points ?? [];
    answers.push({
      t: 1_000_000 + k * 70,
      width: CLIP.width,
      height: CLIP.height,
      gravity: [],
      turn: 0,
      spin: [],
      people: [{ points: points.flatMap(([x, y]) => [x, y, -0.1, 0.9, 0.99]), world: [] }],
      frame,
    });
  }
  change(answers);
  return { library: IPHONE_LIBRARY, model: { file: "pose_landmarker_full.task", ...pinned }, answers };
}

const moved = (dx: number, dy = 0) => (answers: Record<string, unknown>[]) => {
  for (const a of answers) {
    for (const person of a["people"] as { points: number[] }[]) {
      person.points = person.points.map((v, i) => (i % 5 === 0 ? v + dx : i % 5 === 1 ? v + dy : v));
    }
  }
};

describe("judging the iPhone camera's answers", () => {
  it("passes the laptop's own points, read live", () => {
    const verdict = judgeCameraTrial(laptop, pinned, iphoneFile());
    expect(verdict).toMatchObject({ ok: true, faults: [], answers: ANSWERS + 6, middle: 0, farthest: 0, framesSeen: 30 });
  });

  it("passes points a little apart, as live reading on another computer gives", () => {
    expect(judgeCameraTrial(laptop, pinned, iphoneFile(moved(MIDDLE_LIMIT * 0.9))).ok).toBe(true);
  });

  it.each([
    [
      "a mirrored picture: the person's left read as their right",
      iphoneFile((answers) => {
        for (const a of answers) for (const p of a["people"] as { points: number[] }[]) p.points = p.points.map((v, i) => (i % 5 === 0 ? 1 - v : v));
      }),
      /limit/,
    ],
    [
      "a picture turned a quarter turn",
      iphoneFile((answers) => {
        for (const a of answers) {
          for (const p of a["people"] as { points: number[] }[]) {
            const turned = [...p.points];
            for (let n = 0; n < 33; n++) {
              turned[n * 5] = 1 - (p.points[n * 5 + 1] ?? 0);
              turned[n * 5 + 1] = p.points[n * 5] ?? 0;
            }
            p.points = turned;
          }
        }
      }),
      /limit/,
    ],
    ["every point moved past the middle limit", iphoneFile(moved(MIDDLE_LIMIT * 1.5)), /middle answer/],
    [
      "one answer far off",
      iphoneFile((answers) => {
        const p = (answers[20]?.["people"] as { points: number[] }[] | undefined)?.[0];
        if (p) p.points = p.points.map((v, i) => (i % 5 === 1 ? v + ANSWER_LIMIT * 1.5 : v));
      }),
      /An answer's points/,
    ],
    [
      "a picture of another size",
      iphoneFile((answers) => {
        const a = answers[3];
        if (a) a["width"] = 480;
      }),
      /Answer 4's picture is 480 by 512/,
    ],
    [
      "the screen said turned",
      iphoneFile((answers) => {
        const a = answers[5];
        if (a) a["turn"] = 90;
      }),
      /turned 90/,
    ],
    [
      "an answer the app would not take",
      iphoneFile((answers) => {
        const a = answers[7];
        if (a) a["people"] = [{ points: [1, 2, 3], world: [] }];
      }),
      /Answer 8 is not an answer the app takes/,
    ],
    [
      "time going back",
      iphoneFile((answers) => {
        const a = answers[9];
        if (a) a["t"] = 0;
      }),
      /Answer 10 is not later/,
    ],
    [
      "nobody found in many answers",
      iphoneFile((answers) => {
        for (const a of answers.slice(10, 15)) a["people"] = [];
      }),
      /5 answers found nobody/,
    ],
    [
      "no frame named",
      iphoneFile((answers) => {
        const a = answers[2];
        if (a) delete a["frame"];
      }),
      /Answer 3 names no frame/,
    ],
    [
      "too few answers",
      iphoneFile((answers) => {
        answers.splice(ANSWERS - 1);
      }),
      /gave 59 answers/,
    ],
    ["another model in the app", { ...(iphoneFile() as object), model: { file: "pose_landmarker_lite.task", bytes: 5_777_746, sha256: "0" } }, /not the pinned one/],
    ["another library", { ...(iphoneFile() as object), library: "MediaPipeTasksVision 0.10.21" }, /not MediaPipeTasksVision 1\.0\.0/],
    ["the camera could not read the clip", { library: IPHONE_LIBRARY, error: "The camera stopped." }, /could not read the clip/],
    ["not an object", "[]", /not an object/],
  ])("fails %s", (_what, made, why) => {
    const verdict = judgeCameraTrial(laptop, pinned, made);
    expect(verdict.ok).toBe(false);
    expect(verdict.faults.join("\n")).toMatch(why);
  });
});

const fromTheIphone = setting("IPHONE_CAMERA_TRIAL");

// Inside the iPhone check this half is never skipped: a setting renamed on one side would otherwise leave the check green
// without judging anything.
it.runIf(insideTheIphoneCheck)("is handed its file by the iPhone check (IPHONE_CAMERA_TRIAL)", () => {
  expect(fromTheIphone).toBeDefined();
});

describe.runIf(fromTheIphone !== undefined)("the iPhone camera's own answers, in Apple's simulator", () => {
  it("are the app's own, of the clip's picture upright, and agree with the laptop's reading", () => {
    const verdict = judgeCameraTrial(laptop, pinned, JSON.parse(readFileSync(fromTheIphone ?? "", "utf8")));
    console.log(
      `The iPhone's camera gave ${String(verdict.answers)} answers from ${String(verdict.framesSeen)} of the clip's frames; ` +
        `the middle one's points are ${verdict.middle.toFixed(4)} of the picture from the laptop's (limit ${String(MIDDLE_LIMIT)}), ` +
        `the farthest ${verdict.farthest.toFixed(4)} (limit ${String(ANSWER_LIMIT)}).`,
    );
    expect(verdict.faults).toEqual([]);
  });
});
