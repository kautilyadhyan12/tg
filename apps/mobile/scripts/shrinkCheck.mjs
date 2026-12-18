// The store's code shrunk (ROADMAP Stage 5 21h-i): Android's shrinking tool, R8, removes the code nothing calls and gives
// what is left short names, but it reads only Java and Kotlin, so it cannot see code reached by its name from anywhere
// else: a native library's C++ calling Java, a page in the app's web view calling the app, a library finding a part of
// itself by name. keep-rules.pro keeps those; this check reads the built file and refuses it when one was lost anyway:
//   · every class and member in NEEDED_BY_NAME is in the app under its own name;
//   · every app class a 64-bit native library names (JNI finds a class by its name), or the app's manifest names, is
//     still there under that name: the shrinking tool's own lists say whether a name it lacks was renamed (mapping.txt)
//     or removed (usage.txt);
//   · the deobfuscation file is inside the store file (Google Play reads crash reports with it), and the list of what
//     was removed came with the build;
//   · every picture, font and sound Expo lists as the screens' own is in the phone file, none of them emptied by the
//     shrinking of resources (the screens find them by name too; the Android build of 2026-12 deletes what it removes, so
//     "not in the store file" is the case met there, and an empty stand-in is checked in case another way of shrinking
//     leaves one).
// What it does not check: a method or field a native library looks up by name (JNI's GetMethodID) inside a class it keeps.
// Those are kept by each library's own rules (React Native's and fbjni's @DoNotStrip, Expo's, MapLibre's); a name match
// alone cannot tell such a lookup from the hundreds of members those classes lose harmlessly. A screen that uses such a
// library is walked on the store file itself before testers get it (RUNBOOK/google-play.md).
// Pure functions; storeCheck.mjs gathers the files and calls shrinkFaults.

/** What the app reaches by name, each line with what a member would lose without it. A class is checked by its own
 *  name, so one that was renamed counts as missing, unless it is `renamable` (only its members are reached by name:
 *  then it must still be there under the name the deobfuscation file gives it). A member is checked as a method or field
 *  of that class. */
export const NEEDED_BY_NAME = [
  {
    name: "com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker",
    members: ["createFromOptions", "detectAsync"],
    for: "the camera counting reps: the pose model",
  },
  {
    name: "com.google.mediapipe.tasks.vision.poselandmarker.PoseCameraCores",
    members: ["onCores", "baseOptions"],
    for: "the camera counting reps: the pose model on four cores, the camera's own file in the pose library's package",
  },
  {
    name: "com.google.mediapipe.framework.PacketListCallback",
    members: ["process"],
    for: "the camera counting reps: the pose library's C++ hands each picture's body points back through it",
  },
  {
    name: "com.google.mediapipe.tasks.core.proto.BaseOptionsProto$BaseOptions",
    members: ["modelAsset_", "acceleration_"],
    for: "the camera counting reps: the pose model's settings, whose fields the protobuf library reads by name",
  },
  {
    name: "com.google.common.flogger.backend.system.DefaultPlatform",
    members: ["<init>"],
    for: "the camera counting reps: the pose library's logger finds it by name as the camera starts",
  },
  {
    name: "com.reactnativecommunity.webview.RNCWebView$RNCWebViewBridge",
    members: ["postMessage"],
    // The web view hands the page this object and the page calls its method by name; the class's own name is never read.
    renamable: true,
    for: "Add card, the bank's check and the robot check: the page sends its answer to the app through it",
  },
  {
    name: "androidx.credentials.playservices.CredentialProviderPlayServicesImpl",
    for: "Continue with Google: Android's sign-in finds Google's part by name",
  },
  {
    name: "expo.modules.ExpoModulesPackageList",
    members: ["<init>", "getPackageList"],
    for: "every part of the app written for the phone itself (the camera, the run, Health Connect, sign-in): Expo finds their list by name, and without it starts with none",
  },
  {
    name: "expo.modules.location.taskConsumers.LocationTaskConsumer",
    for: "a run with the screen locked: the location's background task is started by name",
  },
  {
    name: "com.google.firebase.messaging.FirebaseMessagingRegistrar",
    for: "notifications: Firebase starts its messaging part by name",
  },
];

// ── the dex format (source.android.com/docs/core/runtime/dex-format) ──────────

function uleb128(b, at) {
  let value = 0;
  let shift = 0;
  let byte;
  do {
    byte = b[at];
    at += 1;
    value |= (byte & 0x7f) << shift;
    shift += 7;
  } while ((byte & 0x80) !== 0 && shift < 35);
  return [value >>> 0, at];
}

/** A dex file's classes (those it defines) and its methods' and fields' names, each "class#name", as dotted Java names.
 *  Null for anything that is not a dex file. */
export function readDex(bytes) {
  const b = Buffer.from(bytes);
  if (b.length < 0x70 || b.toString("latin1", 0, 4) !== "dex\n") return null;
  const u32 = (at) => b.readUInt32LE(at);
  const stringCount = u32(0x38);
  const stringsAt = u32(0x3c);
  const typesAt = u32(0x44);
  const fieldCount = u32(0x50);
  const fieldsAt = u32(0x54);
  const methodCount = u32(0x58);
  const methodsAt = u32(0x5c);
  const classCount = u32(0x60);
  const classesAt = u32(0x64);
  const strings = new Array(stringCount);
  const string = (i) => {
    if (strings[i] === undefined) {
      const [, start] = uleb128(b, u32(stringsAt + 4 * i));
      strings[i] = b.toString("utf8", start, b.indexOf(0, start));
    }
    return strings[i];
  };
  const type = (i) => {
    const descriptor = string(u32(typesAt + 4 * i));
    return descriptor.startsWith("L") && descriptor.endsWith(";") ? descriptor.slice(1, -1).replaceAll("/", ".") : descriptor;
  };
  const classes = [];
  for (let i = 0; i < classCount; i++) classes.push(type(u32(classesAt + 32 * i)));
  const members = [];
  for (let i = 0; i < methodCount; i++) members.push(`${type(b.readUInt16LE(methodsAt + 8 * i))}#${string(u32(methodsAt + 8 * i + 4))}`);
  for (let i = 0; i < fieldCount; i++) members.push(`${type(b.readUInt16LE(fieldsAt + 8 * i))}#${string(u32(fieldsAt + 8 * i + 4))}`);
  return { classes, members };
}

/** The class names a native library holds as text, as JNI's FindClass takes them ("com/google/mediapipe/framework/Packet"),
 *  dotted. Android's and Java's own classes are not the app's, so they are left out. Some matches are not classes at all
 *  (a web address's path): those are in no list of the app's and so are never a fault. */
export function namedClasses(bytes) {
  const text = Buffer.from(bytes).toString("latin1");
  const names = new Set();
  // A name stands alone ("com/a/B") or inside a method's signature ("(Lcom/a/B;)V"), where an L comes before it.
  for (const m of text.matchAll(/(?:(?<=[^A-Za-z0-9_/$]L)|(?<![A-Za-z0-9_/$]))([a-z][a-z0-9_]*(?:\/[A-Za-z0-9_$]+){2,})/g)) {
    const name = m[1];
    if (/^(java|javax|android|dalvik|sun|libcore)\//.test(name)) continue;
    names.add(name.replaceAll("/", "."));
  }
  return [...names].sort();
}

/** The class names the app's manifest holds as values, from `aapt2 dump xmltree --file AndroidManifest.xml`: a library
 *  may name a class there and find it by that name (Expo's background tasks name their loader in a meta-data's value;
 *  build 506079 removed it). Most values are not classes (an action, a permission, a meta-data's own key): those are in no
 *  list of the app's and so are never a fault. Android's and Java's own names are left out. */
export function manifestClasses(xmltree) {
  const names = new Set();
  // A value is a name alone, or a key and a name ("com.google.firebase.components:<class>", Firebase's and ML Kit's
  // starters, each started by that name): the part after the last colon is read too.
  for (const m of xmltree.matchAll(/="([^"]+)"/g)) {
    for (const part of new Set([m[1], m[1].slice(m[1].lastIndexOf(":") + 1)])) {
      if (!/^[a-z][a-z0-9_]*(?:\.[A-Za-z0-9_$]+){2,}$/.test(part)) continue;
      if (!/^(java|javax|android|dalvik|sun|libcore)\./.test(part)) names.add(part);
    }
  }
  return [...names].sort();
}

/** The classes the shrinking tool renamed, original name to new, from its mapping file ("a.b.C -> x.y:"). */
export function renamedClasses(mapping) {
  const renamed = new Map();
  for (const line of mapping.split(/\r?\n/)) {
    const m = /^(\S+) -> (\S+):$/.exec(line);
    if (m !== null && m[1] !== m[2]) renamed.set(m[1], m[2]);
  }
  return renamed;
}

/** The classes the shrinking tool removed whole, from its usage.txt: a class with some members removed is printed as
 *  "a.b.C:" over its members, a class removed whole as its name alone. */
export function removedClasses(usage) {
  const removed = new Set();
  for (const line of usage.split(/\r?\n/)) {
    if (/^[A-Za-z_$][\w$.]*$/.test(line)) removed.add(line);
  }
  return removed;
}

/** The resources Expo lists as the screens' own pictures, fonts and sounds (its raw/keep.xml, written by the bundler with
 *  the build, `tools:keep="@drawable/a,@raw/b"`), each as "drawable/a". The screens find them by name, so the shrinking of
 *  resources sees no use of them; the list is what keeps them. Null for a file that is not that list. */
export function keptResources(keepXml) {
  const m = /tools:keep="([^"]*)"/.exec(keepXml);
  if (m === null) return null;
  return m[1]
    .split(",")
    .map((s) => s.trim().replace(/^@/, ""))
    .filter((s) => s !== "");
}

/** Each resource's files, from `aapt2 dump resources` of the phone file: "drawable/a" → ["res/X5.webp", ...]. */
export function resourceFiles(dump) {
  const files = new Map();
  let current = null;
  for (const line of dump.split(/\r?\n/)) {
    const resource = /^\s+resource 0x[0-9a-f]+ (\S+)/.exec(line);
    if (resource !== null) {
      current = resource[1];
      if (!files.has(current)) files.set(current, []);
      continue;
    }
    const file = /\(file\) (\S+)/.exec(line);
    if (file !== null && current !== null) files.get(current).push(file[1]);
  }
  return files;
}

/** Whether a resource file is what the shrinking of resources leaves in place of one it took out: an empty file, or a
 *  picture of one pixel (a real picture in the app is never one pixel). */
export function standIn(bytes) {
  const b = Buffer.from(bytes);
  if (b.length === 0) return true;
  const png = b.length >= 24 && b.readUInt32BE(0) === 0x89504e47 && b.toString("latin1", 12, 16) === "IHDR";
  return png && b.readUInt32BE(16) === 1 && b.readUInt32BE(20) === 1;
}

/** Every fault in a shrunk store file; none means nothing the app reaches by name was lost. */
export function shrinkFaults(f) {
  const faults = [];
  // What was read is never empty in a real store file: an empty read is a fault, never a pass with nothing checked.
  if (f.classes.length === 0) faults.push("The store file's code could not be read.");
  if (f.libraries.length === 0 || f.libraries.every((l) => l.names.length === 0)) {
    faults.push("The class names the 64-bit native libraries hold could not be read.");
  }
  if (f.manifest.length === 0) faults.push("The class names the app's manifest holds could not be read.");
  if (f.kept === null) {
    faults.push("Expo's list of the pictures, fonts and sounds the screens use (keep.xml) did not come with the build.");
  } else {
    const present = new Map(f.resources.map((r) => [r.name, r.files]));
    for (const name of f.kept) {
      const files = present.get(name);
      if (files === undefined || files.length === 0) faults.push(`${name}, which a screen uses, is not in the store file.`);
      else for (const file of files.filter((x) => x.standIn)) faults.push(`${name}, which a screen uses, was emptied by the shrinking (${file.path}).`);
    }
  }
  if (f.mapping === null) {
    faults.push("The store file holds no deobfuscation file: its code was not shrunk, or Google Play could not read its crash reports.");
  }
  if (f.usage === null) faults.push("The shrinking tool's list of what it removed (usage.txt) did not come with the build.");
  const classes = new Set(f.classes);
  const members = new Set(f.members);
  const renamed = f.mapping === null ? new Map() : renamedClasses(f.mapping);
  const removed = f.usage === null ? new Set() : removedClasses(f.usage);
  for (const needed of NEEDED_BY_NAME) {
    const now = classes.has(needed.name) ? needed.name : needed.renamable === true ? renamed.get(needed.name) : undefined;
    if (now === undefined || !classes.has(now)) {
      faults.push(`${needed.name} is not in the app under its own name (${needed.for}).`);
      continue;
    }
    for (const member of needed.members ?? []) {
      if (!members.has(`${now}#${member}`)) faults.push(`${needed.name}.${member} is not in the app under its own name (${needed.for}).`);
    }
  }
  for (const library of [...f.libraries, { name: "The app's manifest", names: f.manifest }]) {
    for (const name of library.names) {
      if (classes.has(name)) continue;
      const now = renamed.get(name);
      if (now !== undefined) faults.push(`${library.name} calls ${name} by name, and the shrinking renamed it ${now}.`);
      else if (removed.has(name)) faults.push(`${library.name} calls ${name} by name, and the shrinking removed it.`);
    }
  }
  return faults;
}
