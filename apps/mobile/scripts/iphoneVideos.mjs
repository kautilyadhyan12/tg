// The iPhone's reading of Kd's proof videos (ROADMAP Stage 5 41h), the Mac's half, run by .github/workflows/iphone.yml
// when asked (`what: videos`):
//   node apps/mobile/scripts/iphoneVideos.mjs read --part 1/3 --videos <folder> --documents <the app's Documents> --pid <app> --out <folder>
//   node apps/mobile/scripts/iphoneVideos.mjs kept <folder>
//
// read: for each video of its part, iphonePictures.py makes the very pictures Android's phone test was handed (the frames
// its list names, from the private place's frames/<label>.json), as raw pixels, straight into the pretend iPhone's own
// files; they are checked against the laptop's fingerprint of those pixels (iphoneVideos.pixels.json) and handed to the
// app (modules/phone-test/ios/PoseVideos.swift), which writes its reading; the reading alone is taken out, the pictures
// deleted. The next video's pictures are made while the app reads the one before.
//
// kept: the worst thing this check could do is publish Kd's videos, real people's faces, in a public download. The one
// folder that is uploaded must hold the iPhone's readings and the parts' notes alone: every file is read whole and
// refused unless it is JSON of a reading's own shape, with no picture or video in it.
import { spawn } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const REPO = resolve(import.meta.dirname, "../../..");
const PHONE_POINTS = join(REPO, "packages", "movement", "test", "phone-points");
const PICTURES_PY = join(import.meta.dirname, "iphonePictures.py");
/** Each video's pixels as Android's phone test read them, by the SHA-256 of their raw bytes (iphonePictures.py check, on
 *  the laptop, over the PNGs Android was handed). */
const PIXELS = join(import.meta.dirname, "iphoneVideos.pixels.json");

/** Android's chosen set-up (51b-ii), whose kept readings the iPhone's are judged against (phoneCounts.ts CHOSEN_RUN). */
export const ANDROID_RUN = "pose_landmarker_full.cpu.t4";
export const LABEL = /^[A-Za-z0-9_-]{1,80}$/;
/** The hand-over folder in the app's Documents (PoseVideos.swift folderName). */
export const HAND_OVER = "pose-videos";
/** The largest file the uploaded folder may hold: the longest reading is about 6 MB. */
export const MOST_BYTES = 64 * 1024 * 1024;

/** Every video Android read from the laptop's pictures, by label, with the fingerprint of those pictures' pixels (null
 *  when the laptop never measured it) and the size of Android's kept reading (how long the video is, for sharing the
 *  videos out between the Macs). */
export function androidReadings(folder = PHONE_POINTS, pixelsFile = PIXELS) {
  const manifest = JSON.parse(readFileSync(join(folder, "manifest.json"), "utf8"));
  // [label, "sha256:<sum>"] pairs: a label holding "sumo" beside a bare 64-letter sum reads to gitleaks as a Sumo Logic key.
  const pairs = JSON.parse(readFileSync(pixelsFile, "utf8"));
  const pixels = Object.fromEntries(
    (Array.isArray(pairs) ? pairs : []).filter((p) => Array.isArray(p) && p.length === 2 && typeof p[1] === "string").map(([label, sum]) => [label, sum.replace(/^sha256:/, "")]),
  );
  const end = `.${ANDROID_RUN}.bodypoints`;
  return Object.keys(manifest.files)
    .filter((name) => name.endsWith(end))
    .map((name) => {
      const label = name.slice(0, -end.length);
      return { label, pixels: typeof pixels[label] === "string" ? pixels[label] : null, size: statSync(join(folder, name)).size };
    })
    .sort((a, b) => (a.label < b.label ? -1 : 1));
}

/** The videos one Mac reads: the longest first, each to the Mac with the least so far, so the parts take about as long. */
export function partOf(videos, part, parts) {
  if (!Number.isInteger(parts) || parts < 1 || !Number.isInteger(part) || part < 1 || part > parts) throw new Error(`No part ${part} of ${parts}.`);
  const load = Array.from({ length: parts }, () => 0);
  const mine = [];
  const longestFirst = [...videos].sort((a, b) => b.size - a.size || (a.label < b.label ? -1 : 1));
  for (const video of longestFirst) {
    const k = load.indexOf(Math.min(...load));
    load[k] = (load[k] ?? 0) + video.size;
    if (k === part - 1) mine.push(video);
  }
  return mine;
}

const pictureNames = (folder) => readdirSync(folder).filter((name) => /^\d{5}\.bgr$/.test(name)).sort();

// ── What may leave the Mac ──────────────────────────────────────────────────────────
/** The first bytes of every picture and video kind a phone, a camera or OpenCV writes. */
const MAGIC = [
  ["a PNG picture", [0x89, 0x50, 0x4e, 0x47]],
  ["a JPEG picture", [0xff, 0xd8, 0xff]],
  ["a GIF picture", [0x47, 0x49, 0x46, 0x38]],
  ["a TIFF picture", [0x49, 0x49, 0x2a, 0x00]],
  ["a TIFF picture", [0x4d, 0x4d, 0x00, 0x2a]],
  ["a Matroska or WebM video", [0x1a, 0x45, 0xdf, 0xa3]],
  ["a RIFF file (AVI or WebP)", [0x52, 0x49, 0x46, 0x46]],
  ["a bitmap picture", [0x42, 0x4d]],
];

/** What a file's first bytes say it is, when it is a picture or a video. */
export function pictureOrVideo(bytes) {
  for (const [what, magic] of MAGIC) if (magic.every((b, k) => bytes[k] === b)) return what;
  // MP4, MOV, HEIC and AVIF: "ftyp" after the box's length.
  if (bytes.length >= 8 && String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]) === "ftyp") return "an MP4, MOV or HEIC file";
  return null;
}

const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v) => typeof v === "number" && Number.isFinite(v);
const numbers = (list, n) => Array.isArray(list) && list.length === n && list.every(finite);
/** How far a point may lie from the picture, in pictures, and in depth, and from the hips in metres: in every kept reading
 *  of the 255 videos, the laptop's and Android's, a point lay within -0.62 to 2.69 across, -1.05 to 4.60 down, -4.0 to 2.6
 *  deep, and 1.13 m (measured 2026-12-15). A picture's bytes, up to 255, never pass for a point. */
const PICTURE_MOST = 10;
const DEPTH_MOST = 20;
const WORLD_MOST = 5;
const seenPoint = ([x, y, z, visibility, presence]) =>
  Math.abs(x) <= PICTURE_MOST && Math.abs(y) <= PICTURE_MOST && Math.abs(z) <= DEPTH_MOST && visibility >= 0 && visibility <= 1 && presence >= 0 && presence <= 1;
const sameKeys = (o, keys) => Object.keys(o).length === keys.length && keys.every((k) => k in o);

/** Why a line of a reading is not one: null when it is a header, a frame or the end as PoseVideos.swift writes them. */
function readingLineRefusal(line) {
  let o;
  try {
    o = JSON.parse(line);
  } catch {
    return "a line is not JSON";
  }
  if (!isObject(o)) return "a line is not an object";
  if (o.kind === "iphone-run") {
    const ok = sameKeys(o, ["kind", "version", "label", "library", "picture", "createMs"]) && typeof o.label === "string" && LABEL.test(o.label) &&
      typeof o.library === "string" && o.library.length <= 80 && isObject(o.picture) && sameKeys(o.picture, ["width", "height"]) &&
      finite(o.picture.width) && finite(o.picture.height) && finite(o.createMs) && o.version === 1;
    return ok ? null : "its header is not a reading's";
  }
  if (o.kind === "end") return sameKeys(o, ["kind", "frames", "leftOut", "wallMs"]) && finite(o.frames) && finite(o.leftOut) && finite(o.wallMs) ? null : "its end is not a reading's";
  if (!sameKeys(o, ["i", "t", "decodeMs", "detectMs", "people"]) || ![o.i, o.t, o.decodeMs, o.detectMs].every(finite) || !Array.isArray(o.people)) return "a frame is not a reading's";
  // The model is asked for one person (PoseVideos.swift numPoses).
  if (o.people.length > 1) return "a frame holds more than one person";
  for (const person of o.people) {
    if (!isObject(person) || !sameKeys(person, ["points", "world"])) return "a person is not 33 points";
    if (!Array.isArray(person.points) || person.points.length !== 33 || !person.points.every((p) => numbers(p, 5) && seenPoint(p))) return "a person is not 33 points";
    if (person.world !== null && (!Array.isArray(person.world) || person.world.length !== 33 || !person.world.every((p) => numbers(p, 3) && p.every((v) => Math.abs(v) <= WORLD_MOST)))) {
      return "a person's 3D points are not 33";
    }
  }
  return null;
}

/** Why a part's note is not one: the videos it read, each by label, with numbers and a few known words. */
function noteRefusal(o) {
  if (!isObject(o) || !sameKeys(o, ["part", "parts", "videos"]) || !finite(o.part) || !finite(o.parts) || !Array.isArray(o.videos)) return "it is not a part's note";
  for (const v of o.videos) {
    if (!isObject(v) || typeof v.label !== "string" || !LABEL.test(v.label)) return "a video in it is not named by its label";
    for (const [key, value] of Object.entries(v)) {
      if (key === "label") continue;
      if (key === "pictures" && ["android", "other"].includes(value)) continue;
      if (key === "why" && typeof value === "string" && value.length <= 300 && !/[\r\n]/.test(value)) continue;
      if (["frames", "decodeS", "readS", "msAPicture"].includes(key) && finite(value)) continue;
      return `a video in it says ${JSON.stringify(key)}`;
    }
  }
  return null;
}

/** Every reason the folder may not leave the Mac; empty when it holds the readings and the parts' notes alone. */
export function keptRefusals(folder) {
  const refusals = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const name = entry.name;
    const path = join(folder, name);
    if (!entry.isFile() || lstatSync(path).isSymbolicLink()) {
      refusals.push(`${name} is not a plain file`);
      continue;
    }
    const reading = name.endsWith(".jsonl") && LABEL.test(name.slice(0, -".jsonl".length));
    const note = /^part-[1-9]\d?\.json$/.test(name);
    if (!reading && !note) {
      refusals.push(`${name} is neither a reading nor a part's note`);
      continue;
    }
    if (statSync(path).size > MOST_BYTES) {
      refusals.push(`${name} is larger than any reading`);
      continue;
    }
    const bytes = readFileSync(path);
    const kind = pictureOrVideo(bytes);
    if (kind !== null) {
      refusals.push(`${name} is ${kind}`);
      continue;
    }
    const text = bytes.toString("utf8");
    if (note) {
      let o;
      try {
        o = JSON.parse(text);
      } catch {
        refusals.push(`${name} is not JSON`);
        continue;
      }
      const why = noteRefusal(o);
      if (why !== null) refusals.push(`${name}: ${why}`);
      continue;
    }
    const lines = text.split("\n").filter((l) => l !== "");
    const first = lines.length === 0 ? "it is empty" : null;
    const why = first ?? lines.map(readingLineRefusal).find((r) => r !== null) ?? null;
    if (why !== null) refusals.push(`${name}: ${why}`);
  }
  return refusals;
}

// ── Reading ─────────────────────────────────────────────────────────────────────────
const seconds = (since) => Math.round((Date.now() - since) / 100) / 10;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

function run(command, args) {
  return new Promise((done) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let said = "";
    let printed = "";
    child.stdout.on("data", (d) => (printed = (printed + String(d)).slice(-600)));
    child.stderr.on("data", (d) => (said = (said + String(d)).slice(-600)));
    child.on("error", (e) => done({ status: -1, said: e.message, printed }));
    child.on("close", (status) => done({ status, said, printed }));
  });
}

/** A video's pictures made in the hand-over folder, under a name the app does not look at until they are handed over. */
async function prepare(video, { videos, lists, folder, python, decoder }) {
  const file = join(videos, `${video.label}.mp4`);
  const list = join(lists, `${video.label}.json`);
  if (!existsSync(file) || !existsSync(list)) return { video, why: "no video or frame list of that name in the private place" };
  const listed = JSON.parse(readFileSync(list, "utf8"));
  const frames = listed.frames;
  const width = listed.picture?.width;
  const height = listed.picture?.height;
  if (!Array.isArray(frames) || !Number.isInteger(width) || !Number.isInteger(height)) return { video, why: "its frame list is not a list of frames and a picture size" };
  const pictures = join(folder, `making-${video.label}`);
  rmSync(pictures, { recursive: true, force: true });
  mkdirSync(pictures, { recursive: true });
  const started = Date.now();
  const made = await run(python, [decoder, "frames", "--video", file, "--frames", list, "--out", pictures]);
  if (made.status !== 0) {
    rmSync(pictures, { recursive: true, force: true });
    return { video, why: `its pictures could not be made: ${(made.said.trim().split("\n").pop() ?? "").slice(0, 200)}` };
  }
  const count = pictureNames(pictures).length;
  if (frames.length !== count) {
    rmSync(pictures, { recursive: true, force: true });
    return { video, why: `its list names ${frames.length} frames and ${count} pictures were made` };
  }
  const sum = made.printed.trim().split("\n").pop() ?? "";
  const same = video.pixels !== null && sum === video.pixels;
  return { video, pictures, frames, width, height, same, decodeS: seconds(started) };
}

/** The app's reading of hand-over `n`, waited for while the app lives. */
async function readingOf(n, frames, { folder, pid }) {
  const done = join(folder, `${n}.jsonl`);
  const failed = join(folder, `${n}.failed.json`);
  const limit = Date.now() + 60_000 + frames * 1000;
  for (;;) {
    if (existsSync(done)) return { file: done };
    if (existsSync(failed)) {
      const said = JSON.parse(readFileSync(failed, "utf8"));
      rmSync(failed, { force: true });
      return { why: `the iPhone could not read it: ${String(said.reason ?? "")}`.slice(0, 300) };
    }
    if (pid !== null) {
      try {
        process.kill(pid, 0);
      } catch {
        return { why: "the app closed while reading it", stop: true };
      }
    }
    if (Date.now() > limit) return { why: "the iPhone took longer than a second a picture", stop: true };
    await sleep(200);
  }
}

/** `videos`: the private place's videos folder, its frame lists beside it (`frames`); `decoder`: iphonePictures.py, but
 *  in the tests, where a stand-in plays it. */
export async function read({ part, parts, videos, documents, pid, out, python, decoder = PICTURES_PY }) {
  const mine = partOf(androidReadings(), part, parts);
  const folder = join(documents, HAND_OVER);
  for (const dir of [folder, out]) mkdirSync(dir, { recursive: true });
  const notes = [];
  const where = { videos, lists: join(videos, "..", "frames"), folder, python, decoder };
  console.log(`Part ${part} of ${parts}: ${mine.length} videos.`);
  let next = mine.length > 0 ? prepare(mine[0], where) : null;
  let n = 0;
  for (let k = 0; k < mine.length; k++) {
    const ready = await next;
    next = k + 1 < mine.length ? prepare(mine[k + 1], where) : null;
    const { video } = ready;
    if (ready.why !== undefined) {
      notes.push({ label: video.label, why: ready.why });
      console.log(`${video.label}: not read, ${ready.why}.`);
      continue;
    }
    n += 1;
    const started = Date.now();
    renameSync(ready.pictures, join(folder, String(n)));
    const plan = { label: video.label, width: ready.width, height: ready.height, frames: ready.frames.map(([i, t]) => [i, t, Math.trunc(t)]) };
    writeFileSync(join(folder, `${n}.plan.json.part`), JSON.stringify(plan));
    renameSync(join(folder, `${n}.plan.json.part`), join(folder, `${n}.plan.json`));
    const got = await readingOf(n, plan.frames.length, { folder, pid });
    rmSync(join(folder, String(n)), { recursive: true, force: true });
    rmSync(join(folder, `${n}.plan.json`), { force: true });
    const pictures = ready.same ? "android" : "other";
    if (got.file === undefined) {
      notes.push({ label: video.label, pictures, frames: plan.frames.length, why: got.why });
      console.log(`${video.label}: not read, ${got.why}.`);
      if (got.stop === true) break;
      continue;
    }
    renameSync(got.file, join(out, `${video.label}.jsonl`));
    const readS = seconds(started);
    const msAPicture = Math.round((readS * 1000) / plan.frames.length);
    notes.push({ label: video.label, pictures, frames: plan.frames.length, decodeS: ready.decodeS, readS, msAPicture });
    console.log(`${video.label}: ${plan.frames.length} pictures, ${ready.same ? "Android's" : "OTHER than Android's"}, made in ${ready.decodeS} s, read in ${readS} s (${msAPicture} ms a picture).`);
  }
  // Whatever is left of a video not handed over: its pictures never stay.
  const left = await next;
  if (left?.pictures !== undefined) rmSync(left.pictures, { recursive: true, force: true });
  writeFileSync(join(folder, "done"), "");
  writeFileSync(join(out, `part-${part}.json`), JSON.stringify({ part, parts, videos: notes }));
  const readCount = notes.filter((v) => v.why === undefined).length;
  console.log(`Part ${part} of ${parts}: ${readCount} of ${mine.length} videos read.`);
  return readCount === mine.length;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...rest] = process.argv.slice(2);
  if (command === "kept") {
    const refusals = keptRefusals(rest[0] ?? ".");
    for (const r of refusals) console.log(`Refused: ${r}.`);
    if (refusals.length > 0) process.exit(1);
    console.log("Only the iPhone's readings and the parts' notes are in the folder.");
  } else if (command === "read") {
    const { values } = parseArgs({
      args: rest,
      options: {
        part: { type: "string" },
        videos: { type: "string" },
        documents: { type: "string" },
        pid: { type: "string" },
        out: { type: "string" },
        python: { type: "string", default: "python3" },
      },
    });
    const [part, parts] = (values.part ?? "").split("/").map(Number);
    if (values.videos === undefined || values.documents === undefined || values.out === undefined) {
      console.log("Usage: iphoneVideos.mjs read --part k/n --videos <folder> --documents <folder> --pid <app> --out <folder>");
      process.exit(1);
    }
    const pid = values.pid === undefined ? null : Number(values.pid);
    const all = await read({ part: part ?? 0, parts: parts ?? 0, videos: values.videos, documents: values.documents, pid, out: values.out, python: values.python });
    if (!all) process.exit(1);
  } else {
    console.log("Usage: iphoneVideos.mjs read ... | kept <folder>");
    process.exit(1);
  }
}
