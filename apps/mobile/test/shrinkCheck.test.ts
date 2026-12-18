import { describe, expect, it } from "vitest";
import {
  NEEDED_BY_NAME,
  keptResources,
  manifestClasses,
  namedClasses,
  readDex,
  removedClasses,
  renamedClasses,
  resourceFiles,
  shrinkFaults,
  standIn,
  type ShrinkFacts,
} from "../scripts/shrinkCheck.mjs";

/** A dex file holding these classes, methods and fields, laid out as the dex format has them (header, string ids, type
 *  ids, field ids, method ids, class definitions, then the strings), with only the parts readDex reads filled in. */
function dex(content: { classes: string[]; methods?: [string, string][]; fields?: [string, string][] }): Uint8Array {
  const descriptor = (name: string) => `L${name.replaceAll(".", "/")};`;
  const types = [...new Set([...content.classes, ...(content.methods ?? []).map(([c]) => c), ...(content.fields ?? []).map(([c]) => c)])];
  const strings = [...new Set([...types.map(descriptor), ...(content.methods ?? []).map(([, n]) => n), ...(content.fields ?? []).map(([, n]) => n)])];
  const stringIndex = (s: string) => strings.indexOf(s);
  const typeIndex = (c: string) => types.indexOf(c);
  const fields = content.fields ?? [];
  const methods = content.methods ?? [];
  const stringsAt = 0x70;
  const typesAt = stringsAt + 4 * strings.length;
  const fieldsAt = typesAt + 4 * types.length;
  const methodsAt = fieldsAt + 8 * fields.length;
  const classesAt = methodsAt + 8 * methods.length;
  const dataAt = classesAt + 32 * content.classes.length;
  const data = strings.map((s) => Buffer.concat([Buffer.from([s.length]), Buffer.from(s, "utf8"), Buffer.from([0])]));
  const b = Buffer.alloc(dataAt + data.reduce((n, d) => n + d.length, 0));
  b.write("dex\n035\0", 0, "latin1");
  b.writeUInt32LE(strings.length, 0x38);
  b.writeUInt32LE(stringsAt, 0x3c);
  b.writeUInt32LE(types.length, 0x40);
  b.writeUInt32LE(typesAt, 0x44);
  b.writeUInt32LE(fields.length, 0x50);
  b.writeUInt32LE(fieldsAt, 0x54);
  b.writeUInt32LE(methods.length, 0x58);
  b.writeUInt32LE(methodsAt, 0x5c);
  b.writeUInt32LE(content.classes.length, 0x60);
  b.writeUInt32LE(classesAt, 0x64);
  let at = dataAt;
  data.forEach((d, i) => {
    b.writeUInt32LE(at, stringsAt + 4 * i);
    d.copy(b, at);
    at += d.length;
  });
  types.forEach((t, i) => b.writeUInt32LE(stringIndex(descriptor(t)), typesAt + 4 * i));
  fields.forEach(([c, n], i) => {
    b.writeUInt16LE(typeIndex(c), fieldsAt + 8 * i);
    b.writeUInt32LE(stringIndex(n), fieldsAt + 8 * i + 4);
  });
  methods.forEach(([c, n], i) => {
    b.writeUInt16LE(typeIndex(c), methodsAt + 8 * i);
    b.writeUInt32LE(stringIndex(n), methodsAt + 8 * i + 4);
  });
  content.classes.forEach((c, i) => b.writeUInt32LE(typeIndex(c), classesAt + 32 * i));
  return b;
}

/** Everything NEEDED_BY_NAME asks for, as a store file shrunk with every keep rule holds it. */
const whole = {
  classes: NEEDED_BY_NAME.map((n) => n.name),
  members: NEEDED_BY_NAME.flatMap((n) => (n.members ?? []).map((m) => `${n.name}#${m}`)),
};

// The shrinking tool's own files, shortened, in the shape R8 8.x writes them.
const MAPPING = `# compiler: R8
# pg_map_id: 5b1c2d3
com.google.mediapipe.framework.Packet -> com.google.mediapipe.framework.Packet:
    long nativePacketHandle -> nativePacketHandle
com.horcrux.svg.SvgView -> com.horcrux.svg.SvgView:
androidx.core.app.CoreComponentFactory -> androidx.core.app.CoreComponentFactory:
com.example.lib.Helper -> a.b.c:
    void help() -> a
`;
const USAGE = `com.example.lib.Unused
com.example.lib.Partly:
    void unused()
    int count
org.maplibre.android.Gone
`;

const good: ShrinkFacts = {
  ...whole,
  libraries: [{ name: "base/lib/arm64-v8a/libmediapipe_tasks_jni.so", names: ["com.google.mediapipe.framework.Packet", "com.opencv.opencv.issues"] }],
  manifest: ["expo.modules.notifications.service.ExpoFirebaseMessagingService"],
  mapping: MAPPING,
  usage: USAGE,
  kept: ["drawable/assets_bands_c_food_days", "raw/assets_voice_coach_good_form"],
  resources: [
    { name: "drawable/assets_bands_c_food_days", files: [{ path: "res/V-.webp", standIn: false }, { path: "res/Q2.webp", standIn: false }] },
    { name: "raw/assets_voice_coach_good_form", files: [{ path: "res/k9.m4a", standIn: false }] },
  ],
};

/** A PNG's first 24 bytes, enough to say how many pixels wide and high it is. */
function png(width: number, height: number): Uint8Array {
  const b = Buffer.alloc(33);
  b.writeUInt32BE(0x89504e47, 0);
  b.writeUInt32BE(0x0d0a1a0a, 4);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12, "latin1");
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return b;
}

describe("the worst thing: a store file whose camera or sign-in lost a part it reaches by name", () => {
  it("passes a store file that keeps every one of them", () => {
    expect(shrinkFaults({ ...good, classes: [...good.classes, "com.google.mediapipe.framework.Packet"] })).toEqual([]);
  });

  it.each(NEEDED_BY_NAME.map((n) => [n.name, n.for]))("refuses one without %s", (name, need) => {
    const faults = shrinkFaults({ ...good, classes: good.classes.filter((c) => c !== name).concat("com.google.mediapipe.framework.Packet") });
    expect(faults).toEqual([`${name} is not in the app under its own name (${need}).`]);
  });

  it.each(NEEDED_BY_NAME.flatMap((n) => (n.members ?? []).map((m) => [n.name, m])))("refuses one whose %s lost %s", (name, member) => {
    const faults = shrinkFaults({
      ...good,
      classes: [...good.classes, "com.google.mediapipe.framework.Packet"],
      members: good.members.filter((m) => m !== `${name}#${member}`),
    });
    expect(faults).toHaveLength(1);
    expect(faults[0]).toContain(`${name}.${member} is not in the app under its own name`);
  });

  it("passes the web view's bridge under the short name the shrinking gave it, while its method keeps its own name", () => {
    const bridge = "com.reactnativecommunity.webview.RNCWebView$RNCWebViewBridge";
    // As build 506079 had it: the class renamed, postMessage kept by the JavascriptInterface rule.
    const renamedBridge = {
      ...good,
      classes: [...good.classes.filter((c) => c !== bridge), "com.reactnativecommunity.webview.d$e", "com.google.mediapipe.framework.Packet"],
      members: [...good.members.filter((m) => !m.startsWith(bridge)), "com.reactnativecommunity.webview.d$e#postMessage"],
      mapping: `${MAPPING}${bridge} -> com.reactnativecommunity.webview.d$e:\n`,
    };
    expect(shrinkFaults(renamedBridge)).toEqual([]);
    expect(shrinkFaults({ ...renamedBridge, members: renamedBridge.members.filter((m) => !m.endsWith("#postMessage")) })).toEqual([
      `${bridge}.postMessage is not in the app under its own name (Add card, the bank's check and the robot check: the page sends its answer to the app through it).`,
    ]);
    // Renamed in the deobfuscation file, but no such class in the app: refused.
    expect(shrinkFaults({ ...renamedBridge, classes: renamedBridge.classes.filter((c) => c !== "com.reactnativecommunity.webview.d$e") })).toHaveLength(1);
  });

  it("never lets a class that is reached by its own name go under another, however its members are", () => {
    const pose = "com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker";
    const faults = shrinkFaults({
      ...good,
      classes: [...good.classes.filter((c) => c !== pose), "a.b.c", "com.google.mediapipe.framework.Packet"],
      members: [...good.members, "a.b.c#createFromOptions", "a.b.c#detectAsync"],
      mapping: `${MAPPING}${pose} -> a.b.c:\n`,
    });
    expect(faults).toEqual([`${pose} is not in the app under its own name (the camera counting reps: the pose model).`]);
  });

  it("names the camera and Google's sign-in among what it checks", () => {
    const needs = NEEDED_BY_NAME.map((n) => n.for).join(" ");
    expect(needs).toContain("the camera counting reps");
    expect(needs).toContain("Continue with Google");
  });
});

describe("a class a native library calls by name", () => {
  const libraries = [{ name: "base/lib/arm64-v8a/libmaplibre.so", names: ["com.example.lib.Helper", "com.example.lib.Unused", "com.example.lib.Partly", "org.web.address.path"] }];

  it("is refused once the shrinking renamed it, and says to what", () => {
    expect(shrinkFaults({ ...good, libraries: [{ name: "libmaplibre.so", names: ["com.example.lib.Helper"] }] })).toEqual([
      "libmaplibre.so calls com.example.lib.Helper by name, and the shrinking renamed it a.b.c.",
    ]);
  });

  it("is refused once the shrinking removed it whole, never for one only some of whose members went", () => {
    expect(shrinkFaults({ ...good, libraries })).toEqual([
      "base/lib/arm64-v8a/libmaplibre.so calls com.example.lib.Helper by name, and the shrinking renamed it a.b.c.",
      "base/lib/arm64-v8a/libmaplibre.so calls com.example.lib.Unused by name, and the shrinking removed it.",
    ]);
  });

  it("passes when it is still there under its name, or was never in the app (a web address's path)", () => {
    expect(shrinkFaults({ ...good, classes: [...good.classes, "com.example.lib.Helper", "com.example.lib.Unused"], libraries })).toEqual([]);
  });
});

describe("the screens' own pictures, fonts and sounds", () => {
  const withPacket = [...good.classes, "com.google.mediapipe.framework.Packet"];

  it("refuses a store file without one of them, or with one emptied by the shrinking, naming it", () => {
    expect(shrinkFaults({ ...good, classes: withPacket, resources: good.resources.slice(1) })).toEqual([
      "drawable/assets_bands_c_food_days, which a screen uses, is not in the store file.",
    ]);
    const emptied = good.resources.map((r) => ({ ...r, files: r.files.map((f) => ({ ...f, standIn: f.path === "res/Q2.webp" })) }));
    expect(shrinkFaults({ ...good, classes: withPacket, resources: emptied })).toEqual([
      "drawable/assets_bands_c_food_days, which a screen uses, was emptied by the shrinking (res/Q2.webp).",
    ]);
  });

  it("refuses a build that brought no list of them", () => {
    expect(shrinkFaults({ ...good, classes: withPacket, kept: null })).toEqual([
      "Expo's list of the pictures, fonts and sounds the screens use (keep.xml) did not come with the build.",
    ]);
  });

  it("reads Expo's list as the bundler writes it", () => {
    const xml = `<resources xmlns:tools="http://schemas.android.com/tools" tools:keep="@raw/__node_modules_pnpm_ex_ow2zuvu2phuqvatks6jwoxz74y_node_modules_expogooglefonts_inter_100thin_inter_100thin,@drawable/assets_bands_c_food_days" />`;
    expect(keptResources(xml)).toEqual([
      "raw/__node_modules_pnpm_ex_ow2zuvu2phuqvatks6jwoxz74y_node_modules_expogooglefonts_inter_100thin_inter_100thin",
      "drawable/assets_bands_c_food_days",
    ]);
    expect(keptResources("<resources />")).toBeNull();
  });

  it("reads each resource's files as aapt2 prints them, every screen size's", () => {
    // `aapt2 dump resources` of store version 489921, shortened.
    const dump = [
      "Package name=com.kwazo.app id=7f",
      "  type drawable id=08 entryCount=1500",
      "    resource 0x7f080081 drawable/assets_bands_c_food_days",
      "      (mdpi) (file) res/V-.webp",
      "      (xhdpi) (file) res/Q2.webp",
      "  type raw id=12 entryCount=99",
      "    resource 0x7f120000 raw/__node_modules_pnpm_ex_bf5yazft3g7crbvijkvbinge2e_node_modules_expogooglefonts_oswald_400regular_oswald_400regular",
      "      () (file) res/T5.ttf",
      "  type string id=13 entryCount=4",
      "    resource 0x7f130000 string/app_name",
      '      () "KWAZO"',
    ].join("\r\n");
    expect([...resourceFiles(dump)]).toEqual([
      ["drawable/assets_bands_c_food_days", ["res/V-.webp", "res/Q2.webp"]],
      ["raw/__node_modules_pnpm_ex_bf5yazft3g7crbvijkvbinge2e_node_modules_expogooglefonts_oswald_400regular_oswald_400regular", ["res/T5.ttf"]],
      ["string/app_name", []],
    ]);
  });

  it("tells the shrinking's stand-in, an empty file or a picture of one pixel, from a real file, the smallest included", () => {
    expect(standIn(Buffer.alloc(0))).toBe(true);
    expect(standIn(png(1, 1))).toBe(true);
    // React Navigation's back arrow, 100 bytes, the smallest picture in store version 489921.
    expect(standIn(png(24, 24))).toBe(false);
    expect(standIn(png(1, 24))).toBe(false);
    expect(standIn(Buffer.from("RIFF\0\0\0\0WEBPVP8 "))).toBe(false);
    expect(standIn(Buffer.from([0x00, 0x01, 0x00, 0x00, 0x00, 0x10]))).toBe(false);
  });
});

describe("a class the app's manifest names", () => {
  // As `aapt2 dump xmltree --file AndroidManifest.xml` printed store version 506079's manifest, shortened: Expo's background
  // tasks name their loader in a meta-data's value, and that build had removed it.
  const LOADER = "expo.modules.adapters.react.apploader.RNHeadlessAppLoader";
  const MANIFEST = [
    "        E: meta-data (line=78)",
    '          A: http://schemas.android.com/apk/res/android:name(0x01010003)="org.unimodules.core.AppLoader#react-native-headless" (Raw: "org.unimodules.core.AppLoader#react-native-headless")',
    `          A: http://schemas.android.com/apk/res/android:value(0x01010024)="${LOADER}" (Raw: "${LOADER}")`,
    "        E: service (line=82)",
    '          A: http://schemas.android.com/apk/res/android:name(0x01010003)="expo.modules.notifications.service.ExpoFirebaseMessagingService" (Raw: "expo.modules.notifications.service.ExpoFirebaseMessagingService")',
    '          A: http://schemas.android.com/apk/res/android:permission(0x01010006)="android.permission.BIND_JOB_SERVICE" (Raw: "android.permission.BIND_JOB_SERVICE")',
    "            E: action (line=86)",
    '              A: http://schemas.android.com/apk/res/android:name(0x01010003)="com.google.firebase.MESSAGING_EVENT" (Raw: "com.google.firebase.MESSAGING_EVENT")',
    "            E: meta-data (line=120)",
    '              A: http://schemas.android.com/apk/res/android:name(0x01010003)="com.google.firebase.components:com.google.mlkit.vision.barcode.internal.BarcodeRegistrar" (Raw: "com.google.firebase.components:com.google.mlkit.vision.barcode.internal.BarcodeRegistrar")',
    '              A: http://schemas.android.com/apk/res/android:value(0x01010024)="com.google.firebase.components.ComponentRegistrar" (Raw: "com.google.firebase.components.ComponentRegistrar")',
  ].join("\r\n");

  it("is refused once the shrinking removed it, as build 506079 removed Expo's background loader", () => {
    const withPacket = [...good.classes, "com.google.mediapipe.framework.Packet"];
    const manifest = manifestClasses(MANIFEST);
    expect(shrinkFaults({ ...good, classes: withPacket, manifest, usage: `${USAGE}${LOADER}\n` })).toEqual([
      `The app's manifest calls ${LOADER} by name, and the shrinking removed it.`,
    ]);
    expect(shrinkFaults({ ...good, classes: [...withPacket, LOADER], manifest, usage: USAGE })).toEqual([]);
  });

  it("refuses a Firebase or ML Kit starter the shrinking renamed: its name is the part after the key's colon", () => {
    const barcode = "com.google.mlkit.vision.barcode.internal.BarcodeRegistrar";
    const faults = shrinkFaults({
      ...good,
      classes: [...good.classes, "com.google.mediapipe.framework.Packet"],
      manifest: manifestClasses(MANIFEST),
      mapping: `${MAPPING}${barcode} -> q8.c:\n`,
    });
    expect(faults).toEqual([`The app's manifest calls ${barcode} by name, and the shrinking renamed it q8.c.`]);
  });

  it("reads every value that could be a class, never Android's own names", () => {
    expect(manifestClasses(MANIFEST)).toEqual([
      "com.google.firebase.MESSAGING_EVENT",
      "com.google.firebase.components.ComponentRegistrar",
      "com.google.mlkit.vision.barcode.internal.BarcodeRegistrar",
      "expo.modules.adapters.react.apploader.RNHeadlessAppLoader",
      "expo.modules.notifications.service.ExpoFirebaseMessagingService",
    ]);
  });
});

describe("an empty read, never a pass with nothing checked", () => {
  const withPacket = [...good.classes, "com.google.mediapipe.framework.Packet"];
  it.each<[string, Partial<ShrinkFacts>, string]>([
    ["no code", { classes: [] }, "The store file's code could not be read."],
    ["no native library", { libraries: [] }, "The class names the 64-bit native libraries hold could not be read."],
    ["libraries naming nothing", { libraries: [{ name: "base/lib/arm64-v8a/libreactnative.so", names: [] }] }, "The class names the 64-bit native libraries hold could not be read."],
    ["a manifest naming nothing", { manifest: [] }, "The class names the app's manifest holds could not be read."],
  ])("refuses a build where %s was read", (_case, change, said) => {
    expect(shrinkFaults({ ...good, classes: withPacket, ...change })).toContain(said);
  });
});

describe("the files the shrinking tool writes", () => {
  it("refuses a store file with no deobfuscation file in it, and a build that brought no list of what it removed", () => {
    expect(shrinkFaults({ ...good, classes: [...good.classes, "com.google.mediapipe.framework.Packet"], mapping: null })).toEqual([
      "The store file holds no deobfuscation file: its code was not shrunk, or Google Play could not read its crash reports.",
    ]);
    expect(shrinkFaults({ ...good, classes: [...good.classes, "com.google.mediapipe.framework.Packet"], usage: null })).toEqual([
      "The shrinking tool's list of what it removed (usage.txt) did not come with the build.",
    ]);
  });

  it("reads the classes it renamed, never one it kept under its name nor a member's line", () => {
    expect([...renamedClasses(MAPPING)]).toEqual([["com.example.lib.Helper", "a.b.c"]]);
    expect([...renamedClasses(MAPPING.replaceAll("\n", "\r\n"))]).toEqual([["com.example.lib.Helper", "a.b.c"]]);
  });

  it("reads the classes it removed whole, never one with only some members removed", () => {
    expect([...removedClasses(USAGE)].sort()).toEqual(["com.example.lib.Unused", "org.maplibre.android.Gone"]);
  });
});

describe("what the built files hold", () => {
  it("reads a dex file's classes, and its methods and fields by class", () => {
    const read = readDex(
      dex({
        classes: ["com.google.mediapipe.framework.PacketListCallback", "a.b"],
        methods: [["com.google.mediapipe.framework.PacketListCallback", "process"], ["java.lang.Object", "<init>"]],
        fields: [["a.b", "c"]],
      }),
    );
    expect(read).toEqual({
      classes: ["com.google.mediapipe.framework.PacketListCallback", "a.b"],
      members: ["com.google.mediapipe.framework.PacketListCallback#process", "java.lang.Object#<init>", "a.b#c"],
    });
  });

  it("gives nothing for a file that is not a dex file", () => {
    expect(readDex(Buffer.from("PK\x03\x04 not a dex file".padEnd(200, " ")))).toBeNull();
    expect(readDex(Buffer.from("dex\n035\0"))).toBeNull();
  });

  it("reads the classes a native library names, as JNI's FindClass takes them, and never Android's or Java's own", () => {
    const library = Buffer.concat([
      Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0, 0]),
      Buffer.from("com/google/mediapipe/framework/Packet\0(Lcom/google/mediapipe/framework/PacketCreator;)V\0"),
      Buffer.from("java/lang/String\0android/graphics/Bitmap\0org/maplibre/android/maps/NativeMapView\0"),
      Buffer.from("com/facebook/jni/HybridData$Destructor\0two/parts\0"),
    ]);
    expect(namedClasses(library)).toEqual([
      "com.facebook.jni.HybridData$Destructor",
      "com.google.mediapipe.framework.Packet",
      "com.google.mediapipe.framework.PacketCreator",
      "org.maplibre.android.maps.NativeMapView",
    ]);
  });
});
