import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { STORE, storeConfig } from "../app.config";
import { MODELS } from "../../../packages/movement/scripts/phoneRun";

// The camera screen's camera (ROADMAP Stage 5 53a), modules/pose-camera: this app's own Android code, in the store's app.
// The worst thing it could do to a person is keep or send their video or their body's points (Kd, 2026-10-18: "NOTHING
// SHOULD BE ONLINE ... EXCEPT THE END RESULT"). GitHub never builds the app, so its source is read here: it writes no file,
// opens nothing on the internet, records nothing, and logs no point; and the store's app takes away the pose library's
// own sender of usage reports.

const mobile = join(__dirname, "..");
const MODULE = join(mobile, "modules", "pose-camera", "android");
const text = (path: string): string => readFileSync(path, "utf8").replace(/\r\n/g, "\n");

function filesUnder(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

const sources = filesUnder(join(MODULE, "src")).filter((p) => /\.(kt|java)$/.test(p));
const code = sources.map(text).join("\n");
const view = text(join(MODULE, "src", "main", "java", "expo", "modules", "posecamera", "PoseCameraView.kt"));
const gradle = text(join(MODULE, "build.gradle"));

// 53p, measured on Kd's phone: a path is worked out by the main chip, the model's own, afresh under every picture.
describe("what the phone draws under every picture stays light", () => {
  it("of its drawing only the body's lines are a path, three strokes of one; no word or line has a soft shadow", () => {
    expect([...view.matchAll(/drawPath\((\w+)/g)].map((m) => m[1])).toEqual(["bones", "bones", "bones"]);
    expect(view).not.toMatch(/setShadowLayer|BlurMaskFilter|setMaskFilter/);
  });
});

describe("the worst thing first: the camera keeps and sends nothing of a person (53a)", () => {
  it("its code is these files, and only these", () => {
    expect(sources.map((p) => relative(MODULE, p).replace(/\\/g, "/")).sort()).toEqual([
      "src/main/java/com/google/mediapipe/tasks/vision/poselandmarker/PoseCameraCores.java",
      "src/main/java/expo/modules/posecamera/Ahead.kt",
      "src/main/java/expo/modules/posecamera/FastCores.kt",
      "src/main/java/expo/modules/posecamera/Handover.kt",
      "src/main/java/expo/modules/posecamera/PoseCameraModule.kt",
      "src/main/java/expo/modules/posecamera/PoseCameraView.kt",
    ]);
  });

  it("no file is written, no picture is made into one, nothing is recorded or kept", () => {
    // Its one file read besides the model: how strong each core is, from Android's own list of the phone's cores (53i),
    // these three lines exactly. Everything else is checked with them taken out.
    const coreReads = [
      "import java.io.File",
      'val cores = File("/sys/devices/system/cpu").listFiles { f -> f.name.matches(Regex("cpu[0-9]+")) } ?: return emptyList()',
      'File(core, "cpu_capacity").readText().trim().toIntOrNull()',
    ];
    const lines = view.split("\n").map((l) => l.trim());
    for (const read of coreReads) expect(lines.filter((l) => l === read)).toHaveLength(1);
    const rest = code
      .split("\n")
      .filter((l) => !coreReads.includes(l.trim()))
      .join("\n");
    expect(rest).not.toMatch(
      /\bFile\(|toFile\(|java\.io|java\.nio\.file|kotlin\.io|FileOutputStream|FileWriter|RandomAccessFile|openFileOutput|\.compress\(|MediaStore|MediaRecorder|VideoCapture|ImageCapture|Recorder\b|writeBytes|writeText|appendText|appendBytes|printWriter|outputStream\(|bufferedWriter|SharedPreferences|DataStore|SQLite|filesDir|cacheDir|externalCache|getExternal|contentResolver|ContentResolver|ParcelFileDescriptor/i,
    );
    // And the whole code, the core reads with it, writes nothing anywhere.
    expect(code).not.toMatch(/writeBytes|writeText|appendText|appendBytes|printWriter|outputStream\(|bufferedWriter|FileOutputStream|FileWriter|createNewFile|mkdirs?\(|\.delete\(|renameTo/i);
    // Its one read is the model the build put in the app.
    expect(code.match(/assets\.open\(/g)).toHaveLength(1);
    expect(view).toContain("context.assets.open(MODEL)");
  });

  it("nothing reaches the internet: no address, no socket, no web library", () => {
    expect(code).not.toMatch(/java\.net|okhttp|HttpURLConnection|URLConnection|Socket|Retrofit|Volley|DownloadManager|WebView|HttpEngine|Cronet|https?:\/\//i);
  });

  it("the phone's log is told counts and a failure's kind, never a point", () => {
    // Every way Kotlin or Java can write to the log, however the call is split across lines.
    expect(code).not.toMatch(/\bprintln\(|\bprint\(|System\.(out|err)|printStackTrace|Log\.(wtf|println)\b/);
    expect(code.match(/\bLog\.\w+\s*\(/g)).toHaveLength(3);
    const logs = code.split("\n").filter((l) => /\bLog\.\w+\s*\(/.test(l)).map((l) => l.trim());
    expect(logs).toEqual([
      "if (debuggable) Log.i(TAG, \"frames=${frames ?: \"the camera's own\"}\")",
      'Log.i(TAG, "answers=$a found=$f")',
      'Log.w(TAG, "The $reason stopped: ${e?.javaClass?.simpleName ?: "no picture"}")',
    ]);
    // The counts only while a folder's copy is measured: a debuggable build.
    expect(view).toMatch(/if \(debuggable\) \{\n\s+val \(a, f\)/);
  });

  it("each answer goes to the screen, with the picture it was read from, and nowhere else", () => {
    expect(view.match(/onPose\(/g)).toHaveLength(1);
    expect(view).toContain(
      "if (picture != null) shown.setImageBitmap(picture)\n        body.show(drawn, if (image.height > 0) image.width.toFloat() / image.height else 0f)\n        onPose(event)",
    );
  });

  it("each set and each Resume reads on a model of its own, made ahead while the person rests, and its answers go to it alone (53i)", () => {
    // The worst thing: at the second set or after Resume the camera shows the person and never counts again, or counts
    // from another set's model. GitHub runs no Kotlin, so Ahead.kt's rules are pinned here as AheadCheck.kt proves them.
    const ahead = text(join(MODULE, "src", "main", "java", "expo", "modules", "posecamera", "Ahead.kt"));
    expect(ahead).toContain("val ready = spare\n    spare = null\n    val model = ready ?: make()\n    inUse.add(model)");
    // Given back by the model itself (a model given back twice counts once), and the next made only once none is in use.
    expect(ahead).toContain("private val inUse: MutableSet<M> = Collections.newSetFromMap(IdentityHashMap())");
    expect(ahead).toContain("fun closed(model: M, shown: Boolean) {\n    if (!inUse.remove(model)) return\n    if (!shown || inUse.isNotEmpty() || spare != null) return");
    expect(ahead).toContain("fun unused(model: M) {\n    if (!inUse.remove(model)) return\n    if (spare == null) spare = model else close(model)");
    // The one kept ready is let go when the app is hidden or the phone is short of memory (round one's H2).
    expect(ahead).toContain("fun drop() {\n    val kept = spare ?: return\n    spare = null\n    close(kept)");
    expect(view).toContain("if (level >= ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN) maker.execute { made.drop() }");
    expect(view).toMatch(/override fun onLowMemory\(\) \{\n\s+maker\.execute \{ made\.drop\(\) \}/);
    expect(view).toContain(".setResultListener { result: PoseLandmarkerResult, image: MPImage -> made?.to?.answer(result, image) }");
    expect(view).toMatch(/if \(closed\) return@synchronized false\n\s+mine\.to = this\n\s+made = mine\n\s+landmarker = mine\.landmarker/);
    expect(view).toContain("if (!kept) models.unused(mine)");
    expect(view).toMatch(/val mine = synchronized\(taking\) \{\n\s+closed = true\n\s+made\n\s+\}/);
    expect(view).toContain("mine?.to = null");
    expect(view).toContain("val shown = owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)");
    expect(view).toContain("PoseModels.maker.execute { PoseModels.of(context).closed(mine, shown) }");
    // The camera starts at once, beside the model, and its pictures before the model is ready are let go unread.
    expect(view).toMatch(/main\.post \{ bind\(\) \}\n\s+val models = PoseModels\.of\(context\)\n\s+PoseModels\.maker\.execute \{/);
    expect(view).toMatch(/val model = landmarker \?: return/);
  });

  it("the module asks for no permission of its own: the camera's is the meal photo's", () => {
    expect(text(join(MODULE, "src", "main", "AndroidManifest.xml"))).not.toMatch(/uses-permission|activity|service|receiver|provider/);
  });

  it("the store's app takes away the pose library's sender of usage reports", () => {
    expect(storeConfig({ KWAZO_VERSION_CODE: "7" }, [STORE.applicationId]).plugins).toContain("./plugins/noUsageReports.js");
  });
});

describe("the camera let go when the screen says so, and no still of it kept (the camera's security pass, T1 and H1)", () => {
  it("taken off the screen (Follow along, Count this set myself, End) or resting (Pause), the view lets the phone's camera go", () => {
    // Taken off the screen: the session is stopped before the view goes.
    expect(view).toContain("override fun onDetachedFromWindow() {\n    stop()\n");
    // Paused: the session is stopped.
    expect(view).toContain("if (active && isAttachedToWindow) start() else if (!active) stop()");
    // Stopped: the session is closed and forgotten.
    expect(view).toContain("private fun stop() {\n    session?.close()\n    session = null\n");
    // Closed: the camera's uses are unbound from the phone's camera, once.
    expect(view).toMatch(/fun close\(\) \{\n\s+if \(closed\) return\n\s+val mine = synchronized\(taking\) \{\n\s+closed = true\n[^]*?provider\?\.unbind\(\*useCases\.toTypedArray\(\)\)/);
  });

  it("while the camera is on the screen, Android keeps no still of it for the app switcher (Android 13 and later)", () => {
    expect(view).toContain("override fun onAttachedToWindow() {\n    super.onAttachedToWindow()\n    keepOutOfRecents(true)\n");
    expect(view).toContain("    stop()\n    keepOutOfRecents(false)\n    super.onDetachedFromWindow()");
    expect(view).toContain("if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {\n      appContext.currentActivity?.setRecentsScreenshotEnabled(!out)\n      return\n    }");
  });

  it("on Android 12 and older, which have no such switch, the camera's window is marked secure while it is on it (Kd, 2026-11-28)", () => {
    // Marked on the window the view is in as it comes on the screen, and that same window unmarked as it goes.
    expect(view).toContain("val root = (if (out) rootView else secured) ?: return\n    secured = if (out) root else null\n");
    expect(view).toContain(
      "params.flags = if (out) params.flags or WindowManager.LayoutParams.FLAG_SECURE else params.flags and WindowManager.LayoutParams.FLAG_SECURE.inv()",
    );
    expect(view).toContain(".updateViewLayout(root, params)");
  });
});

describe("the body drawn by the phone, on the very picture it was read from (Kd at 53a's run: the lines lagging)", () => {
  it("drawn in the same moment as its picture, and on nothing once the camera rests", () => {
    // One message on the screen's thread sets both: they reach the screen in the same frame.
    expect(view).toMatch(/main\.post \{\n\s+if \(closed\) return@post\n[^}]*shown\.setImageBitmap\(picture\)\n\s+body\.show\(drawn/);
    expect(view).toContain("private fun stop() {\n    session?.close()\n    session = null\n    // Paused, or gone: no line is left on a picture the model no longer reads.\n    body.show(null, 0f)");
  });

  it("where the screen shows each point: the picture filling it, mirrored", () => {
    expect(view).toContain("val tall = maxOf(w / aspect, h)");
    expect(view).toContain("xs[k] = w - (left + x * wide)");
    expect(view).toContain("ys[k] = top + y * tall");
    expect(view).toContain("private val shown = Picture(context).apply {\n    scaleX = -1f");
    // The body lies over its picture, never beside it: Expo's own view lays its children out in a row.
    expect(view).toContain("stack.addView(shown, ");
    expect(view).toContain("stack.addView(body, ");
    expect(view).toContain("addView(stack, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))");
  });

  it("a phone on its side cuts the picture above and below to fill the screen, more from above, the body's points by the very same share; upright it is Android's own centred cut, as ever (53q-i)", () => {
    expect(view).toContain("private const val CUT_ABOVE = 0.75f");
    // Cut at its sides, or not at all: nothing of the wide way is touched.
    expect(view).toContain("if (down * scale <= height) {\n      if (scaleType != ScaleType.CENTER_CROP) scaleType = ScaleType.CENTER_CROP\n      return\n    }");
    expect(view).toContain("laid.setScale(scale, scale)\n    laid.postTranslate(0f, (height - down * scale) * CUT_ABOVE)\n    imageMatrix = laid");
    // The picture as tall as the view is cut nowhere above: (h - tall) is then nothing, whatever the share.
    expect(view).toContain("val left = (w - wide) / 2f\n    val top = (h - tall) * CUT_ABOVE");
    // Laid again whenever a picture or the view changes size.
    expect(view.match(/^ {4}lay\(\)$/gm)).toHaveLength(2);
  });

  it("a point drawn only when the model is sure enough of it, and only a real number", () => {
    expect(view).toContain("seen[k] = x.isFinite() && y.isFinite() && p[k * 4 + 2] >= sure && p[k * 4 + 3] >= sure");
  });

  it("the app hands over its rules, words and colours", () => {
    const module = text(join(MODULE, "src", "main", "java", "expo", "modules", "posecamera", "PoseCameraModule.kt"));
    expect(module).toContain('Prop("drawing") { view: PoseCameraView, drawing: BodyDrawing -> view.setDrawing(drawing) }');
  });
});

describe("which way is down: gravity, and how the screen is turned from the phone's own axes (round one)", () => {
  it("each answer says how the screen is turned, the very turn the camera turns its pictures by (re-check N2)", () => {
    expect(view).toContain('"turn" to screenTurn.toDouble(),');
    expect(view).toContain(
      "val rotation = display?.rotation ?: Surface.ROTATION_0\n          screenTurn = rotation * 90\n          val builder = ImageAnalysis.Builder()\n            .setTargetRotation(rotation)",
    );
    // Set in that one place, never read again on its own while the camera runs.
    expect(view.match(/^\s+screenTurn = /gm)).toHaveLength(1);
  });

  it("a gravity reading is timed on the clock it is judged by", () => {
    expect(view).toContain("gravityAt = SystemClock.elapsedRealtimeNanos()");
    expect(view).toContain("SystemClock.elapsedRealtimeNanos() - gravityAt <= GRAVITY_STALE_NS");
  });
});

describe("the camera as the phone test picked it (51b-ii)", () => {
  it("the model reads the picture as the camera took it, upright and never mirrored", () => {
    expect(view).toContain("val turn = proxy.imageInfo.rotationDegrees");
    expect(view).toContain("postRotate(turn.toFloat(), raw.width / 2f, raw.height / 2f)");
    expect(view).not.toMatch(/postScale\(-1/);
    expect(view).toContain("CameraSelector.DEFAULT_FRONT_CAMERA");
  });

  it("one stream, the model's: the screen shows the very picture the model read, at a steady speed no faster than it reads (53a's runs)", () => {
    expect(view).toContain("cameras.bindToLifecycle(owner, CameraSelector.DEFAULT_FRONT_CAMERA, analysis)");
    expect(view).not.toMatch(/PreviewView|Preview\.Builder/);
    expect(view).toContain("private const val FRAMES_MOST = 24");
    expect(view).toContain("?.filter { it.upper in FRAMES_LEAST..FRAMES_MOST }");
    expect(view).toContain("compareByDescending<Range<Int>> { it.lower >= FRAMES_LEAST }");
    expect(view).toContain("Camera2Interop.Extender(builder).setCaptureRequestOption(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, it)");
    // One picture read and one waiting, as the library's live mode keeps them (53f): a picture is held back before it is
    // copied while two are out, and one out half a second with no answer is lost, so the camera never stops for good
    // (modules/pose-camera/check/HandoverCheck.kt, run by tools/check-kotlin.ps1). Never one out: the graphics chip then
    // answered 11 a second where it can 20 (53a). And none handed over to wait while a newer one is sure to come before
    // the model is free (53i): Kd's hot phone showed the body 265 ms late with one waiting, 180 ms with none. Six turned
    // pictures, so none is drawn over while still read.
    expect(view).toContain("private const val OUT_MOST = 2");
    expect(view).toContain("private const val LOST_MS = 500L");
    expect(view).toContain("private val handover = Handover(OUT_MOST, LOST_MS)");
    expect(view).toMatch(/if \(closed \|\| failed\) return\n\s+if \(!handover\.mayHand\(SystemClock\.uptimeMillis\(\)\)\) return\n\s+val raw = rawOf\(proxy\)/);
    expect(view).toMatch(/handover\.handed\(timestamp\)\n\s+model\.detectAsync\(BitmapImageBuilder\(upright\)\.build\(\), timestamp\)/);
    expect(view).toMatch(/private fun answered\(result: PoseLandmarkerResult, image: MPImage\) \{\n\s+handover\.answered\(result\.timestampMs\(\), SystemClock\.uptimeMillis\(\)\)\n/);
    // The picture's time is on the clock mayHand is asked with: on one that runs on in sleep, a lost answer would never expire.
    expect(view).toContain("val ts = maxOf(SystemClock.uptimeMillis(), lastTimestamp + 1)");
    // GitHub runs no Kotlin, so Handover.kt's two rules are pinned here as HandoverCheck.kt proves them on the laptop.
    const handover = text(join(MODULE, "src", "main", "java", "expo", "modules", "posecamera", "Handover.kt"));
    expect(handover).toContain("while (out.isNotEmpty() && now - out.first() > lostMs) {");
    expect(handover).toContain("if (out.isEmpty()) return true\n    if (out.size >= most) return false");
    expect(handover).toContain("val read = reads.least() ?: return true\n    val gap = gaps.most() ?: return true\n    return readingSince + read - now < gap");
    expect(handover).toContain("while (out.isNotEmpty() && out.first() <= time) out.removeFirst()");
    expect(view).toContain("private const val TURNED = 6");
  });

  it("the full model, asked for one person, at the sureness every kept file was measured with, on the main chip's fast cores, at most 4", () => {
    // The pick the phone proof counts with (phoneCounts.ts CHOSEN_RUN, "cpu.t4"): the graphics chip has no proof row (round one).
    expect(view).not.toMatch(/Delegate\.GPU|Delegate\.NNAPI/);
    expect(view.match(/setDelegate\(/g)).toHaveLength(1);
    expect(view).toContain(".setDelegate(Delegate.CPU)");
    expect(view).toContain('private const val MODEL = "pose_landmarker_full.task"');
    expect(view).toContain(".setNumPoses(1)");
    expect(view).toContain("private const val SURE = 0.5f");
    expect(view).toContain("private const val CORES = 4");
    // On the fast cores only, at most 4 (53i, modules/pose-camera/check/FastCoresCheck.kt): a phone that does not say how
    // strong its cores are keeps 51b-ii's 4. Every point is the same on 1, 2 or 4 cores (51b-ii).
    expect(view).toContain("private val threads: Int by lazy { fastCores(strengths(), Runtime.getRuntime().availableProcessors(), CORES) }");
    expect(view).toContain("PoseCameraCores.onCores(options, threads)");
    const fast = text(join(MODULE, "src", "main", "java", "expo", "modules", "posecamera", "FastCores.kt"));
    expect(fast).toContain("if (strengths.isEmpty() || known.size != strengths.size) return before");
    expect(fast).toContain("val fast = known.count { it * 2 >= strongest }\n  return fast.coerceIn(1, most)");
    expect(view).toContain("RunningMode.LIVE_STREAM");
    const cores = text(join(MODULE, "src", "main", "java", "com", "google", "mediapipe", "tasks", "vision", "poselandmarker", "PoseCameraCores.java"));
    expect(cores).toContain("if (!base.getAcceleration().hasTflite()) throw");
    expect(cores.match(/setAcceleration\(/g)).toHaveLength(1);
  });

  it("the build fetches the very model the laptop measured with, and refuses any other", () => {
    const full = MODELS.find((m) => m.size === "full");
    expect(full).toBeDefined();
    expect(gradle).toContain(`file: '${String(full?.name)}.task'`);
    expect(gradle).toContain(`bytes: ${String(full?.bytes)}L`);
    expect(gradle).toContain(`sha256: '${String(full?.sha256)}'`);
    expect(gradle).toContain(`url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/${String(full?.name)}/float16/1/${String(full?.name)}.task'`);
    expect(gradle).toContain("if (!wholeModel(part))");
  });

  it("Google's pose library is the phone test's version, and the camera library and React Native the app's own", () => {
    const testGradle = text(join(mobile, "modules", "phone-test", "android", "build.gradle"));
    const tasks = /tasks-vision:([0-9.]+)"/.exec(testGradle)?.[1];
    expect(tasks).toBeDefined();
    const camera = text(join(mobile, "node_modules", "expo-camera", "android", "build.gradle"));
    const camerax = /def camerax_version = "([0-9.]+)"/.exec(camera)?.[1];
    expect(camerax).toBeDefined();
    expect(gradle.split("\n").filter((l) => /^\s*(implementation|api|debugImplementation) /.test(l)).map((l) => l.trim())).toEqual([
      `implementation "com.google.mediapipe:tasks-vision:${String(tasks)}"`,
      `implementation "androidx.camera:camera-core:${String(camerax)}"`,
      `implementation "androidx.camera:camera-camera2:${String(camerax)}"`,
      `implementation "androidx.camera:camera-lifecycle:${String(camerax)}"`,
      "implementation 'com.facebook.react:react-android'",
    ]);
  });
});
