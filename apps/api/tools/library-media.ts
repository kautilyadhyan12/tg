// The clip line (job 62a): makes one exercise's clip and still picture small from Kd's finished `final` folder, keeps
// them in the server's media folder named by their sha256, and writes a picture sheet to look at. With --write it also
// names them in the exercise's file. Videos never go to git: the media folder is ignored. Every clip carries KWAZO in its
// bottom-left corner (62b); --mark-right puts it bottom-right, for a clip whose person reaches the bottom-left corner.
// The sides, foot and top of both melt into what the phone runs round them (65a): the colour of the picture's top above it,
// each side's wall colours down that side to its floor line and its floor's below, so the fill round them is never a box;
// the top only short of the person's highest row. --one-colour (65b) is for a picture whose edges show a machine, not a
// plain wall (Kd's Smith machine pictures): the phone runs one colour, the median round all four edges, round both, and
// their sides, foot and whole top melt into it; the terminal looks at the sheet to see the person's head stays below it.
//
//   corepack pnpm --filter api exec tsx tools/library-media.ts "<Kd's exercise folder, or its final folder>" <exercise id> [--mark-right] [--one-colour] [--write]
//
// Look at the sheet (frames of the clip beside the picture) before --write: an automatic check of the two against each
// other was measured and does not work (62a's plan), and a real person filmed in a real gym must never be published.
// Needs ffmpeg and ffprobe on PATH.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { exerciseIdSchema, type ExerciseClip, type ExerciseFloor, type ExercisePicture } from "@app/shared";
import { MEDIA_FOLDER } from "../src/modules/library/media.js";
import {
  borderColour,
  EDGE_MELT_TOP,
  EDGE_OFF_MOST,
  edgeOff,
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
  shifted,
  topColour,
  topMelt,
  WALL_STOPS,
  wallOf,
  withMedia,
} from "./library-media-lib.js";

const EXERCISES = fileURLToPath(new URL("../../../packages/shared/library/exercises/", import.meta.url));
const SHEETS = join(MEDIA_FOLDER, "..", "sheets");
const MARK = fileURLToPath(new URL("./library-mark.png", import.meta.url));
/** The mark's own sha256: a changed mark is made on purpose (library-mark.py), and this line changed with it. */
const MARK_SHA256 = "e33ad223888fe1ece018d951917b00b22f052ae64a4cfde7a117cc8550460498";
if (createHash("sha256").update(readFileSync(MARK)).digest("hex") !== MARK_SHA256) throw new Error(`${MARK} is not the KWAZO mark this command names`);

const args = process.argv.slice(2);
const write = args.includes("--write");
const corner = args.includes("--mark-right") ? "right" : "left";
const oneColour = args.includes("--one-colour");
const [given, rawId] = args.filter((a) => a !== "--write" && a !== "--mark-right" && a !== "--one-colour");
if (given === undefined || rawId === undefined) throw new Error('usage: library-media.ts "<exercise folder>" <exercise id> [--mark-right] [--one-colour] [--write]');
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
const pictureFloor = oneColour ? null : floorOf(pictureRgb, pictureSize.width, pictureSize.height);
const pictureWall = oneColour ? null : wallOf(pictureRgb, pictureSize.width, pictureSize.height, ground, pictureFloor?.at ?? null);
const pictureFill = groundRows(ground, pictureWall, pictureFloor, pictureSize.height);
// Its top melts only short of the person: the prisoner squat's hair reaches row 11.
const pictureTop = oneColour ? Math.round(EDGE_MELT_TOP * pictureSize.height) : topMelt(personTop(pictureRgb, pictureSize.width, pictureSize.height, pictureFill), pictureSize.height);

/** The fill as a picture of its own, for ffmpeg to lay the file over: a file of its own, gone when the command ends. */
const fills: string[] = [];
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
process.on("exit", () => {
  for (const file of fills) rmSync(file, { force: true });
});
/** ffmpeg's input for a fill: for a clip, its one frame again and again at the clip's own rate, ended with the clip. */
const fillInput = (file: string, size: { width: number; height: number }, rate: string | null) => [
  ...(rate === null ? [] : ["-stream_loop", "-1", "-framerate", rate]),
  "-f", "rawvideo", "-pix_fmt", "rgb24", "-video_size", `${String(size.width)}x${String(size.height)}`, "-i", file,
];
/** The filter that melts a picture's or clip's sides, foot and `top` rows of its top into its fill (`ownShare`), from
 *  `[input]` to `[output]`. */
const melt = (size: { width: number; height: number }, top: number, clip: { rate: string; seconds: number } | null, input: string, fill: string, output: string) => {
  // A clip's mask runs at its rate and ends with it; without an end, ffmpeg writes the clip for ever.
  const at = `s=${String(size.width)}x${String(size.height)}${clip === null ? ":d=1" : `:r=${clip.rate}:d=${clip.seconds.toFixed(3)}`}`;
  return `color=c=black:${at},format=gray,${ownShareMask(size.width, size.height, top)}[m];[${input}][m]alphamerge[own];[${fill}]format=rgb24[g];[g][own]overlay=shortest=1:format=rgb,format=rgb24[${output}]`;
};

// The picture: WebP at quality 90, nothing of the original's own details, its edges melted into its fill.
const pictureMade = made("webp", [
  "-i", pictureIn, ...fillInput(fillFile(pictureFill, pictureSize, "picture-fill"), pictureSize, null), "-map_metadata", "-1",
  "-filter_complex", `[0:v]${scaleFilter},format=rgb24[p];${melt(pictureSize, pictureTop, null, "p", "1:v", "out")}`,
  "-map", "[out]", "-frames:v", "1", "-c:v", "libwebp", "-quality", "90", "-compression_level", "6",
]);
const pictureOut = probe(join(MEDIA_FOLDER, pictureMade.file));
if (Math.abs(pictureOut.width - pictureSize.width) > 2 || Math.abs(pictureOut.height - pictureSize.height) > 2) throw new Error("the picture was not made at its expected size");

// The clip's own grey at its top, the mean of five frames a second, at the size it is made, moved to meet the ground; its
// own floor line and colour (a clip's floor is not where its picture's is), seen in every one of those frames; and its own
// wall down each side, moved with its grey, its first colour the ground. With --one-colour the clip keeps its own colours
// and only its edges melt into the picture's one colour (65b): Kd's Smith machine squat clip stands in another room than
// its picture, 25 shades lighter round its edges, and he ruled his clips published as he made them.
const CLIP_FRAMES_A_SECOND = 5;
const clipFrames = framesOf(pixels(clipIn, CLIP_FRAMES_A_SECOND), clipSize);
const clipGrey = meanColour(clipFrames.map((f) => (oneColour ? borderColour : topColour)(f, clipSize.width, clipSize.height)));
const shift = oneColour ? { r: 0, g: 0, b: 0 } : greyShift(clipGrey, ground);
const clipFloors = oneColour ? [] : clipFrames.map((f) => floorOf(f, clipSize.width, clipSize.height));
const seenFloors = clipFloors.filter((f): f is ExerciseFloor => f !== null);
if (seenFloors.length !== 0 && seenFloors.length !== clipFloors.length) throw new Error("the clip's floor is not seen in every frame: look at the clip");
if ((pictureFloor === null) !== (seenFloors.length === 0)) throw new Error(`the ${pictureFloor === null ? "clip" : "picture"} has a floor and the other has none: are they from one final folder?`);
const ats = seenFloors.map((f) => f.at).sort((a, b) => a - b);
const clipFloor: ExerciseFloor | null = seenFloors.length === 0 ? null : { at: ats[Math.floor(ats.length / 2)] ?? 0, colour: shifted(meanColour(seenFloors.map((f) => f.colour)), shift) };
const frameWalls = oneColour ? [] : clipFrames.map((f) => wallOf(f, clipSize.width, clipSize.height, topColour(f, clipSize.width, clipSize.height), clipFloor?.at ?? null));
const sideOf = (side: "left" | "right", grey: string, move: (c: string) => string) =>
  Array.from({ length: WALL_STOPS }, (_, k) => (k === 0 ? grey : move(meanColour(frameWalls.map((w) => w[side][k] ?? grey)))));
const clipWall = oneColour ? null : { left: sideOf("left", ground, (c) => shifted(c, shift)), right: sideOf("right", ground, (c) => shifted(c, shift)) };
const clipFill = groundRows(ground, clipWall, clipFloor, clipSize.height);
// Its top melts short of the person's highest row in any of those frames, read against its own fill before the grey move.
const clipOwnFill = oneColour
  ? groundRows(clipGrey, null, null, clipSize.height)
  : groundRows(clipGrey, { left: sideOf("left", clipGrey, (c) => c), right: sideOf("right", clipGrey, (c) => c) }, clipFloor === null ? null : { at: clipFloor.at, colour: meanColour(seenFloors.map((f) => f.colour)) }, clipSize.height);
const clipTop = oneColour ? Math.round(EDGE_MELT_TOP * clipSize.height) : topMelt(Math.min(...clipFrames.map((f) => personTop(f, clipSize.width, clipSize.height, clipOwnFill))), clipSize.height);

// The clip: H.264 main, no sound, nothing of the original's own details (who made it, where, when), playable as it arrives,
// its grey moved to meet its picture's, its edges melted into its own fill, with KWAZO in its corner (last, so the
// mark keeps its own colours).
const markShape = probe(MARK);
const place = markPlace(clipSize, markShape, corner);
const clipMade = made("mp4", [
  "-i", clipIn, "-i", MARK, ...fillInput(fillFile(clipFill, clipSize, "clip-fill"), clipSize, clipShape.rate),
  "-filter_complex", `[0:v:0]${scaleFilter},${greyShiftFilter(shift)},format=rgb24[v];${melt(clipSize, clipTop, clipShape, "v", "2:v", "melted")};[1:v]scale=${String(place.width)}:${String(place.height)}[mk];[melted][mk]overlay=${String(place.x)}:${String(place.y)},format=yuv420p[out]`,
  "-map", "[out]", "-an", "-sn", "-dn", "-map_metadata", "-1",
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
if (off > EDGE_OFF_MOST) throw new Error(`a made file's edge is ${off.toFixed(1)} shades off what the phone runs round it: the phone would show it as a box`);

const picture: ExercisePicture = { file: pictureMade.file, width: pictureOut.width, height: pictureOut.height, bytes: pictureMade.bytes, ground, ...(pictureWall === null ? {} : { wall: pictureWall }), ...(pictureFloor === null ? {} : { floor: pictureFloor }) };
const clip: ExerciseClip = { file: clipMade.file, width: clipOut.width, height: clipOut.height, bytes: clipMade.bytes, seconds: Math.round(clipOut.seconds * 100) / 100, mark: corner, ...(clipWall === null ? {} : { wall: clipWall }), ...(clipFloor === null ? {} : { floor: clipFloor }) };

// The sheet: the picture, then one frame of the clip a second, side by side, to be looked at before --write.
mkdirSync(SHEETS, { recursive: true });
const sheet = join(SHEETS, `${id}.png`);
execFileSync("ffmpeg", [
  "-v", "error", "-y", "-i", join(MEDIA_FOLDER, pictureMade.file), "-i", join(MEDIA_FOLDER, clipMade.file),
  "-filter_complex", "[0:v]scale=-2:360[p];[1:v]fps=1,scale=-2:360,tile=4x1[f];[p][f]hstack=inputs=2", "-frames:v", "1", sheet,
], { stdio: "inherit" });

const kb = (file: string) => `${String(Math.round(statSync(file).size / 1024))} KB`;
console.log(id);
console.log(`  clip     ${kb(clipIn)} → ${String(Math.round(clip.bytes / 1024))} KB  ${String(clip.width)}×${String(clip.height)}  ${String(clip.seconds)} s  KWAZO bottom-${corner}  ${oneColour ? `its own colours kept (edges ${clipGrey}, melted into ${ground})` : `grey ${clipGrey} moved to ${ground}`}  ${clip.file}`);
const floorWords = (f: ExerciseFloor | null) => (f === null ? "no floor" : `floor ${f.colour} from row ${String(f.at)}`);
const wallWords = (w: { left: readonly string[]; right: readonly string[] } | null) => (w === null ? `one colour ${ground} all round` : `wall left ${w.left.join(" ")}, right ${w.right.join(" ")}`);
console.log(`  edges    the picture's ${wallWords(pictureWall)}, ${floorWords(pictureFloor)}, its top ${String(pictureTop)} rows melted`);
console.log(`           the clip's    ${wallWords(clipWall)}, ${floorWords(clipFloor)}, its top ${String(clipTop)} rows melted; at most ${off.toFixed(1)} shades off`);
console.log(`  picture  ${kb(pictureIn)} → ${String(Math.round(picture.bytes / 1024))} KB  ${String(picture.width)}×${String(picture.height)}  edge ${picture.ground}  ${picture.file}`);
console.log(`  sheet    ${sheet}`);
if (!write) {
  console.log("  Look at the sheet. When the clip and the picture are this exercise's, no real person is in them, and KWAZO covers nobody, run again with --write (--mark-right where the person reaches the bottom-left corner).");
} else {
  writeFileSync(exerciseFile, withMedia(readFileSync(exerciseFile, "utf8"), id, picture, clip));
  console.log(`  written into ${exerciseFile}`);
}
