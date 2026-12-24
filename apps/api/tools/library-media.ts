// The clip line (job 62a): makes one exercise's clip and still picture small from Kd's finished `final` folder, keeps
// them in the server's media folder named by their sha256, and writes a picture sheet to look at. With --write it also
// names them in the exercise's file. Videos never go to git: the media folder is ignored. Every clip carries KWAZO in its
// bottom-left corner (62b); --mark-right puts it bottom-right, for a clip whose person reaches the bottom-left corner.
// The sides, foot and top of both melt into what the phone runs round them (65a): the colour of the picture's top above it,
// each side's wall colours down that side to its floor line and its floor's below, so the fill round them is never a box;
// the top only short of the person's highest row. --one-colour (65b) is for a picture whose edges show a machine, not a
// plain wall (Kd's Smith machine pictures): the phone runs one colour, the median round all four edges, round both, and
// their sides, foot and whole top melt into it; the terminal looks at the sheet to see the person's head stays below it.
// --own-room (65c) is for a clip that stands in another room than its picture (Kd's front squat: a mid-grey wall against the
// picture's near-white one): the clip keeps its own colours, and its own wall and floor run round it once it plays. --no-floor
// (65c) is for a floor too close in colour to its wall for its line to be read: each side's shading runs from top to foot.
// --cut-off (65c) is for a clip that cuts the person off at its top or foot (hair, feet): its whole top and foot melt all the same.
// --side-from <left|right> (65d) reads the wall and floor down that side alone and runs them down both, where a thing stands all down
// the other (the rack's post in Kd's rack pull, her hair in his weighted sit-up).
// --cut-off-picture (65e) is --cut-off for the picture: the rack's posts run off the top of Kd's incline bench press and his shins off its foot.
// --cut-off-side (65d) is for one that cuts the person off at a side (the hair at the right edge of Kd's weighted sit-up).
// --floor-at <picture's row>,<clip's row> (65d) gives the floor lines the command cannot find (one higher than 40 % down, or one with a
// mat's sharper edge below it), as rows of the made files, 1280 on their long side.
//
// Since 53m-i it also makes, in the same run, the picture small for the lists (its long side 432), and the picture the camera's
// question shows: one frame of final.mp4 at the movement's deepest moment, with no mark and no lines, and the body's 33 points in that
// very frame read by the phone's own pose model, which the phone draws as the camera's lines. A second sheet shows them drawn.
//
//   corepack pnpm --filter api exec tsx tools/library-media.ts "<Kd's exercise folder, or its final folder>" <exercise id> [--mark-right] [--one-colour | --own-room | --no-floor] [--floor-at <row>,<row>] [--side-from <left|right>] [--cut-off] [--cut-off-picture] [--cut-off-side] [--at <seconds>] [--word-at <share>] [--no-lines] [--replace] [--write]
//   corepack pnpm --filter api exec tsx tools/library-media.ts "<the same folder>" <exercise id> --keep [--from "<media folder>"] [--at <seconds>] [--word-at <share>] [--no-lines] [--write]
//
// --at: the question's frame at that moment of the clip, where the deepest moment chosen reads badly. --no-lines: the question's
// picture with no points, where the lines drawn on the second sheet read wrong. --replace: a picture or clip already published
// under another name is written over (every phone downloads it again); without it the command refuses. --keep: for an exercise
// published before 53m-i, its clip and picture are kept as published, and only the small picture and the question's picture are
// made, the small one from the published picture's own bytes, read from this folder's media or --from another folder's.
//
// Since 62d the word KWAZO is on the wall behind the person in the clip, the picture, the small picture and the question's (Kd,
// 2026-12-24), see-through, never over the body: the wall is found in every frame by its own colour, the body by the phone's own
// pose model, and the made files are read again and refused where a letter lies on the body. It is 38 % down, or higher where the
// person or a machine hides it there; --word-at <share> puts it at a height the terminal gives, where the sheet shows it badly.
//
// Look at both sheets (frames of the clip beside the picture; the question's frame with its lines, beside the small picture)
// before --write: an automatic check of the two against each other was measured and does not work (62a's plan), and a real
// person filmed in a real gym must never be published. Needs ffmpeg and ffprobe on PATH, and Python with mediapipe and cv2.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { exerciseFileSchema, exerciseIdSchema, type ExerciseClip, type ExerciseFloor, type ExercisePicture, type ExerciseTracked } from "@app/shared";
import { MEDIA_FOLDER } from "../src/modules/library/media.js";
import {
  borderColour,
  CUT_OFF_CLEAR,
  EDGE_MELT_TOP,
  EDGE_OFF_MOST,
  edgeOff,
  deepestFrame,
  type Fill,
  fillAt,
  finalFiles,
  floorOf,
  greyShift,
  greyShiftFilter,
  groundRows,
  isMp4,
  isPng,
  LONG_SIDE,
  madeSize,
  markPlace,
  meanColour,
  ownShareMask,
  personTop,
  POSE_MODEL,
  POSE_MODEL_SHA256,
  shifted,
  smallSize,
  topColour,
  topMelt,
  wallClear,
  trackedPoints,
  WALL_STOPS,
  wallFit,
  type WallFit,
  wallOf,
  wallOpen,
  withMedia,
  WORD_ON_BODY_MOST,
  WORD_SEEN,
  WORD_SHOWN_LEAST,
  wordHeight,
  wordHeights,
  wordOnBody,
  wordPlace,
  wordShown,
} from "./library-media-lib.js";

const EXERCISES = fileURLToPath(new URL("../../../packages/shared/library/exercises/", import.meta.url));
const SHEETS = join(MEDIA_FOLDER, "..", "sheets");
const MARK = fileURLToPath(new URL("./library-mark.png", import.meta.url));
/** The mark's own sha256: a changed mark is made on purpose (library-mark.py), and this line changed with it. */
const MARK_SHA256 = "e33ad223888fe1ece018d951917b00b22f052ae64a4cfde7a117cc8550460498";
if (createHash("sha256").update(readFileSync(MARK)).digest("hex") !== MARK_SHA256) throw new Error(`${MARK} is not the KWAZO mark this command names`);
/** The word on the wall behind the person (62d), made by library-mark.py as the mark is, and its own sha256. */
const WORD = fileURLToPath(new URL("./library-word.png", import.meta.url));
const WORD_SHA256 = "9380d700aa200d8d9e943ed447c767148af425e62e8acba18c4e174ad5ef81d5";
if (createHash("sha256").update(readFileSync(WORD)).digest("hex") !== WORD_SHA256) throw new Error(`${WORD} is not the KWAZO word this command names`);
const MODEL = fileURLToPath(new URL(`../../../measured/phone-test/models/${POSE_MODEL}`, import.meta.url));
const POSE_PY = fileURLToPath(new URL("./library-pose.py", import.meta.url));

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(name);
/** A flag's own value, the word after it; null where the flag is not given. */
const valueOf = (name: string): string | null => {
  const at = args.indexOf(name);
  if (at === -1) return null;
  const value = args[at + 1];
  if (value === undefined || value.startsWith("--")) throw new Error(`${name} needs its value after it`);
  return value;
};
const atWord = valueOf("--at");
const atSeconds = atWord === null ? null : Number(atWord);
if (atSeconds !== null && !(atSeconds >= 0)) throw new Error("--at is a moment of the clip in seconds, such as --at 2.4");
const wordAtGiven = valueOf("--word-at");
const wordAt = wordAtGiven === null ? null : Number(wordAtGiven);
if (wordAt !== null && !(wordAt > 0 && wordAt < 1)) throw new Error("--word-at is how far down the word's middle is, as a share of the height, such as --word-at 0.2");
const floorAtGiven = valueOf("--floor-at");
const floorAt = floorAtGiven === null ? null : z.tuple([z.coerce.number().int().positive(), z.coerce.number().int().positive()]).parse(floorAtGiven.split(","));
const sideFrom = z.enum(["left", "right"]).nullable().parse(valueOf("--side-from"));
const keep = flag("--keep");
const publishedFrom = valueOf("--from") ?? MEDIA_FOLDER;
const valued = new Set(["--at", "--from", "--word-at", "--floor-at", "--side-from"].flatMap((name) => { const at = args.indexOf(name); return at === -1 ? [] : [at + 1]; }));
const write = flag("--write");
const corner = flag("--mark-right") ? "right" : "left";
const oneColour = flag("--one-colour");
const ownRoom = flag("--own-room");
const noFloor = flag("--no-floor");
const cutOff = flag("--cut-off");
const cutOffPicture = flag("--cut-off-picture");
const cutOffSide = flag("--cut-off-side");
const noLines = flag("--no-lines");
const replace = flag("--replace");
const [given, rawId] = args.filter((a, i) => !a.startsWith("--") && !valued.has(i));
if (given === undefined || rawId === undefined) throw new Error('usage: library-media.ts "<exercise folder>" <exercise id> [--keep [--from "<media folder>"]] [--mark-right] [--one-colour | --own-room | --no-floor] [--floor-at <row>,<row>] [--side-from <left|right>] [--cut-off] [--cut-off-picture] [--cut-off-side] [--at <seconds>] [--word-at <share>] [--no-lines] [--replace] [--write]');
if (keep && (flag("--mark-right") || oneColour || ownRoom || noFloor || floorAt !== null || sideFrom !== null || cutOff || cutOffPicture || cutOffSide || replace)) throw new Error("--keep makes no clip or picture: --mark-right, --one-colour, --own-room, --no-floor, --floor-at, --side-from, --cut-off, --cut-off-picture, --cut-off-side and --replace are for making them");
if (sideFrom !== null && oneColour) throw new Error("--side-from gives the side a wall is read from, and --one-colour has no wall");
if (floorAt !== null && (oneColour || noFloor)) throw new Error("--floor-at gives a floor line, and --one-colour and --no-floor have none");
if ([oneColour, ownRoom, noFloor].filter(Boolean).length > 1) throw new Error("--one-colour, --own-room and --no-floor are three ways to run a room round the clip: give one");
if (!existsSync(MODEL)) throw new Error(`${MODEL} is not there: the phone test fetches it (corepack pnpm --filter @app/movement phone-test)`);
if (createHash("sha256").update(readFileSync(MODEL)).digest("hex") !== POSE_MODEL_SHA256) throw new Error(`${MODEL} is not the phone's own pose model`);
const id = exerciseIdSchema.parse(rawId);
const exerciseFile = join(EXERCISES, `${id}.json`);
if (!existsSync(exerciseFile)) throw new Error(`no exercise file ${id}.json: write the exercise's page first`);

const { clip: clipIn, picture: pictureIn } = finalFiles(given);
for (const f of [clipIn, pictureIn]) if (!existsSync(f)) throw new Error(`${f} is not there: only a final folder's final.mp4 and final.png are read`);
if (!isMp4(readFileSync(clipIn).subarray(0, 16))) throw new Error(`${clipIn} is not an MP4`);
if (!isPng(readFileSync(pictureIn).subarray(0, 16))) throw new Error(`${pictureIn} is not a PNG`);

const probeSchema = z.object({
  streams: z.array(z.object({ width: z.number().int(), height: z.number().int(), r_frame_rate: z.string().optional() })).min(1),
  format: z.object({ duration: z.string().optional() }),
});
const probe = (file: string) => {
  const out = execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,r_frame_rate:format=duration", "-of", "json", file], { encoding: "utf8" });
  const read = probeSchema.parse(JSON.parse(out));
  const stream = read.streams[0];
  if (stream === undefined) throw new Error(`${file} has no picture`);
  return { width: stream.width, height: stream.height, seconds: Number(read.format.duration ?? "0"), rate: stream.r_frame_rate ?? "25/1" };
};
const scaleFilter = `scale='if(gt(iw,ih),min(${String(LONG_SIDE)},iw),-2)':'if(gt(iw,ih),-2,min(${String(LONG_SIDE)},ih))'`;
/** A file's pixels at its made size, as red, green and blue bytes in rows (`fps` for a clip: frames a second). */
const pixels = (file: string, fps?: number) =>
  execFileSync("ffmpeg", ["-v", "error", "-i", file, "-vf", fps === undefined ? scaleFilter : `${scaleFilter},fps=${String(fps)}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 256 * 1024 * 1024 });
/** Each frame's bytes of a run of frames. */
const framesOf = (bytes: Buffer, size: { width: number; height: number }) => {
  const one = size.width * size.height * 3;
  const out: Uint8Array[] = [];
  for (let at = 0; at + one <= bytes.length; at += one) out.push(new Uint8Array(bytes.subarray(at, at + one)));
  return out;
};

/** Runs ffmpeg into a file of its own, then names that file by its sha256 in the media folder. */
function made(ext: "mp4" | "webp", ffmpegArgs: string[]): { file: string; bytes: number } {
  mkdirSync(MEDIA_FOLDER, { recursive: true });
  const temp = join(MEDIA_FOLDER, `making-${id}.${ext}`);
  rmSync(temp, { force: true });
  execFileSync("ffmpeg", ["-v", "error", "-y", ...ffmpegArgs, temp], { stdio: "inherit" });
  const bytes = readFileSync(temp);
  const file = `${createHash("sha256").update(bytes).digest("hex")}.${ext}`;
  renameSync(temp, join(MEDIA_FOLDER, file));
  return { file, bytes: bytes.length };
}

/** What the command writes, and which file is kept alongside: gone when it ends. */
const fills: string[] = [];
process.on("exit", () => {
  for (const file of fills) rmSync(file, { force: true });
});

/** A working file of the command's own, gone when it ends. */
const working = (name: string) => {
  mkdirSync(MEDIA_FOLDER, { recursive: true });
  const file = join(MEDIA_FOLDER, `making-${id}-${name}`);
  fills.push(file);
  return file;
};
/** One job of the Python half (library-pose.py), which reads by the phone's own pose model. */
const python = (job: string[]) => execFileSync("python", [POSE_PY, ...job, "--model", MODEL], { stdio: "inherit" });

type Size = { width: number; height: number };
/** A file of frames' bytes one after another, read a frame at a time: a whole clip's are some 500 MB. */
interface Frames {
  count: number;
  at: (n: number) => Uint8Array;
}
function framesIn(file: string, one: number): Frames {
  const bytes = statSync(file).size;
  if (bytes === 0 || bytes % one !== 0) throw new Error(`${file} is not whole frames`);
  const count = bytes / one;
  return {
    count,
    at: (n) => {
      if (n < 0 || n >= count) throw new Error(`${file} has no frame ${String(n)}`);
      const frame = new Uint8Array(one);
      const open = openSync(file, "r");
      try {
        if (readSync(open, frame, 0, one, n * one) !== one) throw new Error(`${file} ends in frame ${String(n)}`);
      } finally {
        closeSync(open);
      }
      return frame;
    },
  };
}
/** Every frame of a clip, or a picture's one, as red, green and blue bytes at its made size. */
function everyFrame(file: string, size: Size, name: string): Frames {
  const raw = working(`${name}.rgb`);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-i", file, "-vf", scaleFilter, "-vsync", "0", "-f", "rawvideo", "-pix_fmt", "rgb24", raw], { stdio: "inherit" });
  return framesIn(raw, size.width * size.height * 3);
}
/** Where the pose model sees the body in each of those frames, 0 to 255 for each pixel. */
function everyBody(file: string, kind: "picture" | "clip" | "each frame alone", size: Size, name: string): Frames & { nobody: number } {
  const raw = working(`${name}.body`);
  const said = execFileSync("python", [
    POSE_PY, "body", kind === "picture" ? "--picture" : "--video", file, ...(kind === "each frame alone" ? ["--each"] : []),
    "--width", String(size.width), "--height", String(size.height), "--out", raw, "--model", MODEL,
  ], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
  const { frames, nobody } = z.object({ frames: z.number().int(), nobody: z.number().int() }).parse(JSON.parse(said));
  const read = framesIn(raw, size.width * size.height);
  if (read.count !== frames) throw new Error(`the model read ${String(frames)} frames of ${file} and wrote ${String(read.count)}`);
  return { ...read, nobody };
}

/** The word on the wall of the clip and its picture (62d): how much of it is seen at each pixel of each frame, as a file of grey
 *  frames for ffmpeg to lay white by; its letters as though nobody stood there; and each frame before it, for the check. */
interface WordOnWall {
  size: Size;
  file: string;
  letters: Uint8Array;
  own: Frames;
}
function wordsOnTheWall(pictureSize: Size, clipSize: Size, pictureFloor: number | null, clipFloor: number | null): { picture: WordOnWall; clip: WordOnWall; said: string } {
  const word = probe(WORD);
  const parts = [
    { name: "picture", from: pictureIn, kind: "picture", size: pictureSize, floor: pictureFloor },
    { name: "clip", from: clipIn, kind: "clip", size: clipSize, floor: clipFloor },
  ] as const;
  // Each file's frames, its body in each, and each frame's own wall; a frame whose wall cannot be read takes the last that could be.
  const rooms = parts.map(({ name, from, kind, size, floor }) => {
    const own = everyFrame(from, size, `${name}-own`);
    const body = everyBody(from, kind, size, name);
    if (own.count !== body.count) throw new Error(`ffmpeg reads ${String(own.count)} frames of ${from} and the model ${String(body.count)}`);
    const fits: WallFit[] = [];
    let unread = 0;
    for (let n = 0; n < own.count; n++) {
      const now = wallFit(own.at(n), size, floor);
      if (now === null) unread += 1;
      const fit = now ?? fits[n - 1];
      if (fit === undefined) throw new Error(`no plain wall is found behind the person in ${from}: look at it`);
      fits.push(fit);
    }
    return { name, size, floor, own, body, fits, unread };
  });
  /** The wall round the word at these heights, and how much of the word shows at each, in every frame of both. */
  const tryAt = (heights: readonly number[]) => {
    const read = rooms.map((room) => {
      const { size } = room;
      const places = heights.map((at) => wordPlace(size, word, at));
      const top = Math.min(...places.map((p) => p.y));
      const first = places[0];
      if (first === undefined || top < 0) throw new Error("the word does not fit the file");
      const box = { x: first.x, y: top, width: first.width, height: Math.max(...places.map((p) => p.y + p.height)) - top };
      const letters = new Uint8Array(execFileSync("ffmpeg", ["-v", "error", "-i", WORD, "-vf", `scale=${String(first.width)}:${String(first.height)}:flags=area,format=gray`, "-f", "rawvideo", "-"]));
      if (letters.length !== first.width * first.height) throw new Error("the word was not read at its size");
      const opens = room.fits.map((fit, n) => wallOpen(room.own.at(n), room.body.at(n), size, fit, room.floor, box));
      const shown = places.map((place) => opens.map((open) => wordShown(letters, open.subarray((place.y - box.y) * box.width, (place.y - box.y + place.height) * box.width))));
      return { ...room, box, places, letters, opens, shown };
    });
    return { read, least: heights.map((at, k) => ({ at, least: Math.min(...read.flatMap((r) => r.shown[k] ?? [])) })) };
  };
  // Where Kd saw it first; the heights above only where it is hidden there.
  const [usual, ...higher] = wordAt === null ? wordHeights(clipSize, word) : [wordAt];
  if (usual === undefined) throw new Error("the word has no height to try");
  const seenThere = tryAt([usual]);
  const usualLeast = seenThere.least[0]?.least ?? 0;
  const { read, least } = higher.length === 0 || usualLeast >= WORD_SHOWN_LEAST ? seenThere : tryAt([usual, ...higher]);
  const at = wordHeight(least);
  const k = least.findIndex((one) => one.at === at);
  const [picture, clip] = read.map(({ name, size, own, box, places, letters, opens }): WordOnWall => {
    const place = places[k];
    if (place === undefined) throw new Error("the word has no place");
    const whole = new Uint8Array(size.width * size.height);
    for (let y = 0; y < place.height; y++) whole.set(letters.subarray(y * place.width, (y + 1) * place.width), (place.y + y) * size.width + place.x);
    const file = working(`${name}-word.gray`);
    const out = openSync(file, "w");
    try {
      for (const open of opens) {
        const frame = new Uint8Array(size.width * size.height);
        for (let y = 0; y < place.height; y++) {
          for (let x = 0; x < place.width; x++) {
            frame[(place.y + y) * size.width + place.x + x] = Math.round(((letters[y * place.width + x] ?? 0) * (open[(place.y - box.y + y) * box.width + x] ?? 0) * WORD_SEEN) / 255);
          }
        }
        writeFileSync(out, frame);
      }
    } finally {
      closeSync(out);
    }
    return { size, file, letters: whole, own };
  });
  if (picture === undefined || clip === undefined) throw new Error("the word is laid on a picture and a clip");
  const share = (v: number) => `${String(Math.round(v * 100))} %`;
  const seen = read.map((r) => {
    const all = r.shown[k] ?? [];
    const notes = [...(r.unread === 0 ? [] : [`${String(r.unread)} frames' wall as the frame before`]), ...(r.body.nobody === 0 ? [] : [`nobody seen in ${String(r.body.nobody)} frames`])];
    return `the ${r.name} ${share(all.reduce((a, b) => a + b, 0) / all.length)}${all.length === 1 ? "" : `, ${share(Math.min(...all))} at its least`}${notes.length === 0 ? "" : ` (${notes.join(", ")})`}`;
  });
  const why = wordAt !== null ? " (--word-at)" : k === 0 ? "" : `, up from ${share(usual)} where ${share(usualLeast)} showed at its least (under ${share(WORD_SHOWN_LEAST)})`;
  return { picture, clip, said: `  word     KWAZO on the wall, ${share(at)} down${why}; shown: ${seen.join("; ")}` };
}
/** The filter that lays the word on the wall, from `[input]` and its grey frames `[word]` to `[output]`. */
const layWord = (size: Size, clip: { rate: string; seconds: number } | null, input: string, word: string, output: string) =>
  `color=c=white:s=${String(size.width)}x${String(size.height)}${clip === null ? ":d=1" : `:r=${clip.rate}:d=${clip.seconds.toFixed(3)}`},format=rgb24[white];[${word}]format=gray[seen];[white][seen]alphamerge[laid];[${input}][laid]overlay=shortest=1:format=rgb,format=rgb24[${output}]`;
/** ffmpeg's input for the word's grey frames: a clip's at its own rate. */
const wordInput = (word: { file: string; size: Size }, rate: string | null) => [
  ...(rate === null ? [] : ["-framerate", rate]), "-f", "rawvideo", "-pix_fmt", "gray", "-video_size", `${String(word.size.width)}x${String(word.size.height)}`, "-i", word.file,
];
/** A made file read again (62d's worst thing): refused where a letter lies on the body in any frame. The most pixels found. The
 *  body is read in Kd's own frames, each alone, never in the made ones: there the model took an O beside her hand for the hand
 *  (the goblet squat's, 2026-12-24). */
function wordOffTheBody(file: string, body: Frames, word: WordOnWall, shift: { r: number; g: number; b: number }, what: string): number {
  const made = everyFrame(file, word.size, `${what}-made`);
  if (made.count !== word.own.count || body.count !== made.count) throw new Error(`the made ${what} has ${String(made.count)} frames, its own ${String(word.own.count)}`);
  const move = [shift.r, shift.g, shift.b];
  let most = 0;
  for (let n = 0; n < made.count; n++) {
    const own = word.own.at(n).map((v, i) => Math.min(255, Math.max(0, v + (move[i % 3] ?? 0))));
    const found = wordOnBody(made.at(n), own, body.at(n), word.letters, word.size);
    if (found > WORD_ON_BODY_MOST) throw new Error(`KWAZO lies on the person in the made ${what}, frame ${String(n)}: ${String(found)} pixels of the body`);
    most = Math.max(most, found);
  }
  return most;
}

/** The clip and the picture, made or kept, the picture's file on this laptop, the sheet of them, and what is said of them. */
interface ClipAndPicture {
  picture: ExercisePicture;
  clip: ExerciseClip;
  pictureFile: string;
  /** The clip's word on the wall, laid on the question's frame too. */
  word: WordOnWall;
  said: string[];
}

/** Makes the clip and the picture from the final folder (62a, 62b, 65a, 65b), and the sheet of them. */
function makeClipAndPicture(): ClipAndPicture {
  const clipShape = probe(clipIn);
  const pictureShape = probe(pictureIn);
  if (clipShape.width > clipShape.height !== pictureShape.width > pictureShape.height) {
    throw new Error(`the clip (${String(clipShape.width)}×${String(clipShape.height)}) and the picture (${String(pictureShape.width)}×${String(pictureShape.height)}) are not the same shape`);
  }
  const pictureSize = madeSize(pictureShape.width, pictureShape.height);
  const clipSize = madeSize(clipShape.width, clipShape.height);

  // What the phone runs round the picture (65a): the colour of its top (its ground) above it, each side's wall colours down
  // that side to its floor line, and its floor's colour below; all at the size it is made. The sides, foot and top of both
  // files melt into these rows, so the phone's fill round them never reads as a box, whatever stands behind the person.
  // With --one-colour, the one colour round all four edges, no wall and no floor, and the whole top melted, the sheet looked at
  // to see the person's head stays below it or melts unseen into the colour. The person cannot be found by colour where a
  // machine stands: in Kd's four Smith machine files every rule tried took a piece of it for the person (the frame's outline
  // from row 2, a brace's highlight from row 13, a bolt at row 16, measured 2026-12-05) and melted the top too little or not
  // at all, leaving the frame cut off along it; the one head near the top, the calf raise's dark hair from about row 30 on its
  // near-black colour, is unchanged by the melt (looked at, 2026-12-05).
  const pictureRgb = new Uint8Array(pixels(pictureIn));
  const ground = (oneColour ? borderColour : topColour)(pictureRgb, pictureSize.width, pictureSize.height);
  const pictureFloor = oneColour || noFloor ? null : floorOf(pictureRgb, pictureSize.width, pictureSize.height, floorAt?.[0] ?? null, sideFrom);
  const seenWall = oneColour ? null : wallOf(pictureRgb, pictureSize.width, pictureSize.height, ground, pictureFloor?.at ?? null);
  const pictureWall = seenWall === null ? null : { left: wallClear(seenWall[sideFrom ?? "left"], pictureFloor !== null), right: wallClear(seenWall[sideFrom ?? "right"], pictureFloor !== null) };
  const pictureFill = groundRows(ground, pictureWall, pictureFloor, pictureSize.height);
  // Its top melts only short of the person: the prisoner squat's hair reaches row 11.
  const pictureTop = oneColour || cutOffPicture ? Math.round(EDGE_MELT_TOP * pictureSize.height) : topMelt(personTop(pictureRgb, pictureSize.width, pictureSize.height, pictureFill), pictureSize.height);

  /** The fill as a picture of its own, for ffmpeg to lay the file over: a file of its own, gone when the command ends. */
  function fillFile(fill: Fill, size: { width: number; height: number }, name: string): string {
    const bytes = Buffer.alloc(size.width * size.height * 3);
    for (let y = 0; y < size.height; y++) {
      for (let x = 0; x < size.width; x++) bytes.set(fillAt(fill, x, y, size.width), (y * size.width + x) * 3);
    }
    mkdirSync(MEDIA_FOLDER, { recursive: true });
    const file = join(MEDIA_FOLDER, `making-${id}-${name}.rgb`);
    writeFileSync(file, bytes);
    fills.push(file);
    return file;
  }
  /** ffmpeg's input for a fill: for a clip, its one frame again and again at the clip's own rate, ended with the clip. */
  const fillInput = (file: string, size: { width: number; height: number }, rate: string | null) => [
    ...(rate === null ? [] : ["-stream_loop", "-1", "-framerate", rate]),
    "-f", "rawvideo", "-pix_fmt", "rgb24", "-video_size", `${String(size.width)}x${String(size.height)}`, "-i", file,
  ];
  /** The filter that melts a picture's or clip's sides, foot and `top` rows of its top into its fill (`ownShare`), from
   *  `[input]` to `[output]`. */
  const melt = (size: { width: number; height: number }, top: number, clear: number, clip: { rate: string; seconds: number } | null, input: string, fill: string, output: string) => {
    // A clip's mask runs at its rate and ends with it; without an end, ffmpeg writes the clip for ever.
    const at = `s=${String(size.width)}x${String(size.height)}${clip === null ? ":d=1" : `:r=${clip.rate}:d=${clip.seconds.toFixed(3)}`}`;
    return `color=c=black:${at},format=gray,${ownShareMask(size.width, size.height, top, clear, cutOffSide ? CUT_OFF_CLEAR : 0)}[m];[${input}][m]alphamerge[own];[${fill}]format=rgb24[g];[g][own]overlay=shortest=1:format=rgb,format=rgb24[${output}]`;
  };

  // The clip's own grey at its top, the mean of five frames a second, at the size it is made, moved to meet the ground; its
  // own floor line and colour (a clip's floor is not where its picture's is), seen in every one of those frames; and its own
  // wall down each side, moved with its grey, its first colour the ground. With --one-colour the clip keeps its own colours
  // and only its edges melt into the picture's one colour (65b): Kd's Smith machine squat clip stands in another room than
  // its picture, 25 shades lighter round its edges, and he ruled his clips published as he made them.
  const CLIP_FRAMES_A_SECOND = 5;
  const clipFrames = framesOf(pixels(clipIn, CLIP_FRAMES_A_SECOND), clipSize);
  const clipGrey = meanColour(clipFrames.map((f) => (oneColour ? borderColour : topColour)(f, clipSize.width, clipSize.height)));
  // With --own-room the clip's colours are its own too, and its room's: its top's grey is its ground, never the picture's (65c).
  const shift = oneColour || ownRoom ? { r: 0, g: 0, b: 0 } : greyShift(clipGrey, ground);
  const clipGround = ownRoom ? clipGrey : ground;
  const clipFloors = oneColour || noFloor ? [] : clipFrames.map((f) => floorOf(f, clipSize.width, clipSize.height, floorAt?.[1] ?? null, sideFrom));
  const seenFloors = clipFloors.filter((f): f is ExerciseFloor => f !== null);
  if (seenFloors.length !== 0 && seenFloors.length !== clipFloors.length) throw new Error("the clip's floor is not seen in every frame: look at the clip");
  if (!ownRoom && (pictureFloor === null) !== (seenFloors.length === 0)) throw new Error(`the ${pictureFloor === null ? "clip" : "picture"} has a floor and the other has none: are they from one final folder?`);
  const ats = seenFloors.map((f) => f.at).sort((a, b) => a - b);
  const clipFloor: ExerciseFloor | null = seenFloors.length === 0 ? null : { at: ats[Math.floor(ats.length / 2)] ?? 0, colour: shifted(meanColour(seenFloors.map((f) => f.colour)), shift) };
  const frameWalls = oneColour ? [] : clipFrames.map((f) => wallOf(f, clipSize.width, clipSize.height, topColour(f, clipSize.width, clipSize.height), clipFloor?.at ?? null));
  const sideOf = (side: "left" | "right", grey: string, move: (c: string) => string) =>
    wallClear(Array.from({ length: WALL_STOPS }, (_, k) => (k === 0 ? grey : move(meanColour(frameWalls.map((w) => w[sideFrom ?? side][k] ?? grey))))), clipFloor !== null);
  const clipWall = oneColour ? null : { left: sideOf("left", clipGround, (c) => shifted(c, shift)), right: sideOf("right", clipGround, (c) => shifted(c, shift)) };
  const clipFill = groundRows(clipGround, clipWall, clipFloor, clipSize.height);
  // Its top melts short of the person's highest row in any of those frames, read against its own fill before the grey move.
  const clipOwnFill = oneColour
    ? groundRows(clipGrey, null, null, clipSize.height)
    : groundRows(clipGrey, { left: sideOf("left", clipGrey, (c) => c), right: sideOf("right", clipGrey, (c) => c) }, clipFloor === null ? null : { at: clipFloor.at, colour: meanColour(seenFloors.map((f) => f.colour)) }, clipSize.height);
  const clipTop = oneColour || cutOff ? Math.round(EDGE_MELT_TOP * clipSize.height) : topMelt(Math.min(...clipFrames.map((f) => personTop(f, clipSize.width, clipSize.height, clipOwnFill))), clipSize.height);

  // KWAZO on the wall behind the person (62d), at one height in both.
  const words = wordsOnTheWall(pictureSize, clipSize, pictureFloor?.at ?? null, clipFloor?.at ?? null);

  // The picture: WebP at quality 90, nothing of the original's own details, its edges melted into its fill,
  // and KWAZO on its wall (62d).
  const pictureMade = made("webp", [
    "-i", pictureIn, ...fillInput(fillFile(pictureFill, pictureSize, "picture-fill"), pictureSize, null), ...wordInput(words.picture, null), "-map_metadata", "-1",
    "-filter_complex", `[0:v]${scaleFilter},format=rgb24[p];${melt(pictureSize, pictureTop, cutOffPicture ? CUT_OFF_CLEAR : 0, null, "p", "1:v", "melted")};${layWord(pictureSize, null, "melted", "2:v", "out")}`,
    "-map", "[out]", "-frames:v", "1", "-c:v", "libwebp", "-quality", "90", "-compression_level", "6",
  ]);
  const pictureOut = probe(join(MEDIA_FOLDER, pictureMade.file));
  if (Math.abs(pictureOut.width - pictureSize.width) > 2 || Math.abs(pictureOut.height - pictureSize.height) > 2) throw new Error("the picture was not made at its expected size");

  // The clip: H.264 main, no sound, nothing of the original's own details (who made it, where, when), playable as it arrives,
  // its grey moved to meet its picture's, its edges melted into its own fill, KWAZO on its wall, and
  // KWAZO in its corner (last, so the mark keeps its own colours); as many frames as Kd's, or the word would be out of step with
  // them (his weight-plate forward lunge says 7.667 s for its 184 frames, and came out with 185).
  const markShape = probe(MARK);
  const place = markPlace(clipSize, markShape, corner);
  const clipMade = made("mp4", [
    "-i", clipIn, "-i", MARK, ...fillInput(fillFile(clipFill, clipSize, "clip-fill"), clipSize, clipShape.rate), ...wordInput(words.clip, clipShape.rate),
    "-filter_complex", `[0:v:0]${scaleFilter},${greyShiftFilter(shift)},format=rgb24[v];${melt(clipSize, clipTop, cutOff ? CUT_OFF_CLEAR : 0, clipShape, "v", "2:v", "melted")};${layWord(clipSize, clipShape, "melted", "3:v", "worded")};[1:v]scale=${String(place.width)}:${String(place.height)}[mk];[worded][mk]overlay=${String(place.x)}:${String(place.y)},format=yuv420p[out]`,
    "-map", "[out]", "-frames:v", String(words.clip.own.count), "-an", "-sn", "-dn", "-map_metadata", "-1",
    "-c:v", "libx264", "-profile:v", "main", "-pix_fmt", "yuv420p", "-crf", "28", "-preset", "slow", "-movflags", "+faststart",
  ]);
  const clipOut = probe(join(MEDIA_FOLDER, clipMade.file));
  if (Math.abs(clipOut.seconds - clipShape.seconds) > 0.25) throw new Error(`the clip came out ${String(clipOut.seconds)} s long, not ${String(clipShape.seconds)} s`);

  // Each made file's edges are what the phone runs round it, or the phone would show a box again: the picture, and the clip
  // five frames a second.
  const offs = [
    edgeOff(new Uint8Array(pixels(join(MEDIA_FOLDER, pictureMade.file))), pictureSize.width, pictureSize.height, pictureFill),
    ...framesOf(pixels(join(MEDIA_FOLDER, clipMade.file), CLIP_FRAMES_A_SECOND), clipSize).map((f) => edgeOff(f, clipSize.width, clipSize.height, clipFill)),
  ];
  const off = Math.max(...offs);
  if (off > EDGE_OFF_MOST) throw new Error(`a made file's edge (${offs[0] === off ? "the picture's" : `the clip's, ${String((offs.indexOf(off) - 1) / CLIP_FRAMES_A_SECOND)} s in`}) is ${off.toFixed(1)} shades off what the phone runs round it: the phone would show it as a box`);

  const onBody = [
    wordOffTheBody(join(MEDIA_FOLDER, pictureMade.file), everyBody(pictureIn, "picture", pictureSize, "picture-alone"), words.picture, { r: 0, g: 0, b: 0 }, "picture"),
    wordOffTheBody(join(MEDIA_FOLDER, clipMade.file), everyBody(clipIn, "each frame alone", clipSize, "clip-alone"), words.clip, shift, "clip"),
  ];

  const picture: ExercisePicture = {
    file: pictureMade.file,
    width: pictureOut.width,
    height: pictureOut.height,
    bytes: pictureMade.bytes,
    ground,
    ...(pictureWall === null ? {} : { wall: pictureWall }),
    ...(pictureFloor === null ? {} : { floor: pictureFloor }),
  };
  const clip: ExerciseClip = { file: clipMade.file, width: clipOut.width, height: clipOut.height, bytes: clipMade.bytes, seconds: Math.round(clipOut.seconds * 100) / 100, mark: corner, ...(clipWall === null ? {} : { wall: clipWall }), ...(clipFloor === null ? {} : { floor: clipFloor }) };

  // The sheet: the picture, then one frame of the clip a second, side by side, to be looked at before --write.
  mkdirSync(SHEETS, { recursive: true });
  const sheet = join(SHEETS, `${id}.png`);
  execFileSync("ffmpeg", [
    "-v", "error", "-y", "-i", join(MEDIA_FOLDER, pictureMade.file), "-i", join(MEDIA_FOLDER, clipMade.file),
    "-filter_complex", "[0:v]scale=-2:360[p];[1:v]fps=1,scale=-2:360,tile=4x1[f];[p][f]hstack=inputs=2", "-frames:v", "1", sheet,
  ], { stdio: "inherit" });

  const kb = (file: string) => `${String(Math.round(statSync(file).size / 1024))} KB`;
  const floorWords = (f: ExerciseFloor | null) => (f === null ? "no floor" : `floor ${f.colour} from row ${String(f.at)}`);
  const wallWords = (w: { left: readonly string[]; right: readonly string[] } | null) => (w === null ? `one colour ${ground} all round` : `wall left ${w.left.join(" ")}, right ${w.right.join(" ")}`);
  return {
    picture,
    clip,
    pictureFile: join(MEDIA_FOLDER, pictureMade.file),
    word: words.clip,
    said: [
      `  clip     ${kb(clipIn)} → ${String(Math.round(clip.bytes / 1024))} KB  ${String(clip.width)}×${String(clip.height)}  ${String(clip.seconds)} s  KWAZO bottom-${corner}  ${oneColour ? `its own colours kept (edges ${clipGrey}, melted into ${ground})` : ownRoom ? `its own room kept (top ${clipGrey}, its picture's ${ground})` : `grey ${clipGrey} moved to ${ground}`}  ${clip.file}`,
      `  edges    the picture's ${wallWords(pictureWall)}, ${floorWords(pictureFloor)}, its top ${String(pictureTop)} rows melted`,
      `           the clip's    ${wallWords(clipWall)}, ${floorWords(clipFloor)}, its top ${String(clipTop)} rows melted; at most ${off.toFixed(1)} shades off`,
      `  picture  ${kb(pictureIn)} → ${String(Math.round(picture.bytes / 1024))} KB  ${String(picture.width)}×${String(picture.height)}  edge ${picture.ground}  ${picture.file}`,
      words.said,
      `           read again: at most ${String(Math.max(...onBody))} pixels of a letter on the body in any frame (${String(WORD_ON_BODY_MOST)} refuse it)`,
      `  sheet    ${sheet}`,
    ],
  };
}

/** --keep (53m-i): the clip and the picture as the exercise's file already publishes them, untouched, and the picture's own
 *  bytes read by its name from this folder's media, or from --from (another exercise folder's media), checked by its sha256. */
function keptClipAndPicture(): ClipAndPicture {
  const published = exerciseFileSchema.parse(JSON.parse(readFileSync(exerciseFile, "utf8")));
  if (published.picture === null || published.clip === null) throw new Error(`${id}.json publishes no picture and clip to keep: make them, without --keep`);
  const picture = { ...published.picture };
  delete picture.small;
  const pictureFile = join(publishedFrom, picture.file);
  if (!existsSync(pictureFile)) throw new Error(`${pictureFile} is not there: name the folder that holds the published files, --from "<media folder>"`);
  if (createHash("sha256").update(readFileSync(pictureFile)).digest("hex") !== picture.file.slice(0, 64)) throw new Error(`${pictureFile} is not the file its name names`);
  const words = wordsOnTheWall(picture, published.clip, picture.floor?.at ?? null, published.clip.floor?.at ?? null);
  return {
    picture,
    clip: published.clip,
    pictureFile,
    word: words.clip,
    said: [`  clip     kept  ${published.clip.file}`, `  picture  kept  ${picture.file}  (read from ${publishedFrom})`],
  };
}

const made1 = keep ? keptClipAndPicture() : makeClipAndPicture();

// The picture made small for the lists (53m-i), from the picture as made, edges melted and all: the phone draws the picture's
// own wall and floor round it, at the picture's shape.
const small = smallSize(made1.picture.width, made1.picture.height);
const smallMade = made("webp", [
  "-i", made1.pictureFile, "-map_metadata", "-1",
  "-vf", `scale=${String(small.width)}:${String(small.height)}:flags=lanczos`, "-frames:v", "1", "-c:v", "libwebp", "-quality", "80", "-compression_level", "6",
]);
const smallOut = probe(join(MEDIA_FOLDER, smallMade.file));

// The camera question's picture (53m-i): the body's points in every frame of final.mp4, read by the phone's own model; the
// frame at the movement's deepest moment (or at --at), made at the clip's size with the word on its wall (62d), no mark in its
// corner and no lines; and its points read again in that very frame before the word is on it (the model takes a letter beside a hand
// for the hand).
const modelPoint = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const modelPoints = z.array(modelPoint).nullable();
const clipPointsFile = working("clip-points.json");
python(["clip", "--video", clipIn, "--out", clipPointsFile]);
const clipPoints = z
  .object({ fps: z.number().positive(), width: z.number().int(), height: z.number().int(), frames: z.array(z.object({ n: z.number().int().min(0), points: modelPoints })).min(2) })
  .parse(JSON.parse(readFileSync(clipPointsFile, "utf8")));
const frameAt = atSeconds === null ? deepestFrame(clipPoints.frames, clipPoints) : Math.round(atSeconds * clipPoints.fps);
if (frameAt === null) throw new Error("the body is not seen whole enough in the clip to find the movement's deepest moment: give the moment, --at <seconds>");
if (frameAt >= clipPoints.frames.length) throw new Error(`--at ${String(atSeconds)} is past the clip's end`);
const framePng = working("frame.png");
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", clipIn, "-vf", `select=eq(n\\,${String(frameAt)}),${scaleFilter}`, "-vsync", "0", "-frames:v", "1", framePng], { stdio: "inherit" });
const frameWord = { size: made1.word.size, file: working("frame-word.gray") };
const oneGrey = frameWord.size.width * frameWord.size.height;
const wordFrames = framesIn(made1.word.file, oneGrey);
if (wordFrames.count !== clipPoints.frames.length) throw new Error(`the word was laid on ${String(wordFrames.count)} frames of a clip of ${String(clipPoints.frames.length)}`);
writeFileSync(frameWord.file, wordFrames.at(frameAt));
const trackedMade = made("webp", [
  "-i", framePng, ...wordInput(frameWord, null), "-map_metadata", "-1",
  "-filter_complex", `[0:v]format=rgb24[frame];${layWord(frameWord.size, null, "frame", "1:v", "out")}`, "-map", "[out]", "-frames:v", "1", "-c:v", "libwebp", "-quality", "80", "-compression_level", "6",
]);
wordOffTheBody(join(MEDIA_FOLDER, trackedMade.file), everyBody(framePng, "picture", made1.word.size, "question-alone"), { ...made1.word, own: { count: 1, at: () => made1.word.own.at(frameAt) } }, { r: 0, g: 0, b: 0 }, "question");
const trackedPng = working("tracked.png");
execFileSync("ffmpeg", ["-v", "error", "-y", "-i", join(MEDIA_FOLDER, trackedMade.file), trackedPng], { stdio: "inherit" });
const stillFile = working("tracked-points.json");
python(["still", "--picture", framePng, "--out", stillFile]);
const still = z.object({ width: z.number().int(), height: z.number().int(), points: modelPoints }).parse(JSON.parse(readFileSync(stillFile, "utf8")));
const points = noLines ? null : trackedPoints(still.points);
if (still.width !== made1.clip.width || still.height !== made1.clip.height) throw new Error(`the question's picture came out ${String(still.width)}×${String(still.height)}, not the clip's ${String(made1.clip.width)}×${String(made1.clip.height)}`);
const tracked: ExerciseTracked = { file: trackedMade.file, width: still.width, height: still.height, bytes: trackedMade.bytes, points };

const picture: ExercisePicture = { ...made1.picture, small: { file: smallMade.file, width: smallOut.width, height: smallOut.height, bytes: smallMade.bytes } };
const clip = made1.clip;

// The second sheet (53m-i): the question's frame with its lines drawn as the camera draws them, beside the small picture as
// large, to be looked at before --write: lines that read wrong are published with none (--no-lines).
mkdirSync(SHEETS, { recursive: true });
const drawnPng = working("drawn.png");
const keptPointsFile = working("kept-points.json");
writeFileSync(keptPointsFile, JSON.stringify(points ?? Array.from({ length: 33 }, () => null)));
execFileSync("python", [POSE_PY, "draw", "--picture", trackedPng, "--points", keptPointsFile, "--out", drawnPng], { stdio: "inherit" });
const questionSheet = join(SHEETS, `${id}-question.png`);
execFileSync("ffmpeg", [
  "-v", "error", "-y", "-i", drawnPng, "-i", join(MEDIA_FOLDER, smallMade.file),
  "-filter_complex", "[0:v]scale=-2:640[q];[1:v]scale=-2:640[s];[q][s]hstack=inputs=2", "-frames:v", "1", questionSheet,
], { stdio: "inherit" });

console.log(id);
for (const line of made1.said) console.log(line);
console.log(`  small    ${String(Math.round(smallMade.bytes / 1024))} KB  ${String(smallOut.width)}×${String(smallOut.height)}  ${smallMade.file}`);
const seenPoints = points === null ? "no lines" : `${String(points.filter((p) => p !== null).length)} of 33 points seen`;
console.log(`  question ${String(Math.round(trackedMade.bytes / 1024))} KB  ${String(tracked.width)}×${String(tracked.height)}  frame ${String(frameAt)} at ${(frameAt / clipPoints.fps).toFixed(2)} s${atSeconds === null ? " (the deepest)" : " (--at)"}  ${seenPoints}  ${trackedMade.file}`);
console.log(`  sheet    ${questionSheet}`);
if (!write) {
  console.log("  Look at both sheets. When the clip and the pictures are this exercise's, no real person is in them, neither KWAZO covers anybody, and the lines lie on the body, run again with --write (--mark-right where the person reaches the bottom-left corner; --word-at where the word on the wall shows badly; --at or --no-lines where the lines read wrong).");
} else {
  writeFileSync(exerciseFile, withMedia(readFileSync(exerciseFile, "utf8"), id, picture, clip, { tracked, replace }));
  console.log(`  written into ${exerciseFile}`);
}
