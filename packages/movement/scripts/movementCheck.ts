// What movement-check does (spec Part 2 §12.5; ROADMAP 52a): runs a movement over every video of MOVEMENT_VIDEOS, sets
// the movement's numbers from the videos that may set them, and builds the proof table: each video's reps by eye
// against the engine's count, each person's count with their own videos left out of the numbers, and every other
// movement's count, which must be 0.
//
// The rules that set the numbers, in words Kd can read. First every dip of the people the numbers are set from is found,
// in each of their videos as filmed and as each replay that changes only how the camera reads a body (replays.ts
// `fits`: nearer, farther, tilted, fewer or uneven pictures, shaky points, the chip's gap; 52a-ii-a), and read with no
// bound at all (only the drop that starts one, half of `MEASURING_DEPTH`), and of each video's dips
// the deepest, as many as a person counted by eye, are its reps (those the camera could not judge then left out, never
// replaced by a smaller dip); then, for each rule:
//   - a "count" rule (how far the rep goes) is placed a quarter of the way back towards standing from the shallowest
//     rep any of those people did: counting is a little forgiving (§12.1, principle 4);
//   - unless it is set from the exercise's form standard (`standard`, 52b-i): then it is placed at the standard's own
//     line, never by how shallow anybody went, moved the forgiving way by the camera's own room on that reading (room
//     "camera"): how much the same rep's reading changes between the video as filmed and each replay that changes only
//     how the camera reads a body, in 99 reps of 100 (`STANDARD_SHARE`); or used as it is (room "none"), a line that
//     is already the least the body allows;
//   - a "match" rule (what kind of movement) is placed beyond the furthest rep any of those people did, by half of how
//     far that rep lay from the middle rep (the middle of each person's own middle rep, each person counted once): a body
//     never seen is given room; the feet leaving the floor never above `LIFT_CEILING`; and never nearer another movement
//     than its own reps: where a rep of another movement's video, as filmed, that this rule alone keeps out lies within
//     that room, the rule sits half way between it and the furthest rep (`keptOut`, 54g);
// "standing" is the rule's own reading while the person stood ready (0 for a drop).
// Each video is played with its first picture held for a second before it, and its last picture for a second after it:
// the engine learns a body in its first half second, a live set starts with the person already in view (they walked
// back from the phone), and they are still in view after their last rep. A video that starts low gets no rep for that
// first rise, held or not; one that ends mid-air ends with the feet up. Then the set is finished. So the proof never
// tries a set that ends within 0.3 s of a rep coming up: `finish()` is tested for that on its own.
// Each number is rounded to a whole degree, a hundredth of a leg or a metre, or a twentieth of a second: a count rule
// the forgiving way, a match rule towards the reps. A person's videos are left out together: the numbers are set from all the people but one and tried on that
// one, in turn.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { exerciseCameraSchema, type ExerciseCamera, type Movement, type MovementFrame, type MovementRule } from "@app/shared/movement";
import {
  CAMERA_SETTINGS,
  CameraSet,
  FOOT_MEASURES,
  FOOT_ROOM,
  MATCH_LIMITS,
  MEASURE_LIST,
  MovementMatcher,
  NEVER_JUMP,
  SLOWEST_RATE,
  breakOf,
  parseExercise,
  parseMovement,
  type MatchLimits,
  type RepResult,
} from "../src/index.js";
import { lockAgrees, readKept, videoOf, type Video } from "./bodyCheck.js";
import { framesKey } from "./keptReadings.js";
import { runOf } from "./measureCheck.js";
import { median } from "./middle.js";
import { MOVEMENT_VIDEOS, forMovement, framesOf, isOther, labelOf, type MovementVideo } from "./movementVideos.js";
import { REPLAYS, type Replay } from "./replays.js";

const TEST = join(import.meta.dirname, "../test");
export const MOVEMENTS = join(import.meta.dirname, "../movements");
export const EXERCISES = join(import.meta.dirname, "../exercises");

/** While the reps are found to set the numbers from, a rep starts at half of this drop, in legs: about 7 cm. */
export const MEASURING_DEPTH = 0.15;
/** The same for a drive on an angle, degrees (52c-ii: the sit-up's trunk lean): a rep starts at half of it, 7.5 degrees,
 *  about what 0.075 of a leg moves the shoulders at the end of a trunk (0.6 of a leg long: 7.2 degrees). */
export const MEASURING_ANGLE = 15;

/** The same for a drive on a foot's own measure (54h: the heels' lift over the toes), legs: a rep starts at half of it,
 *  2 cm, and a dip under three quarters of it, 2.6 cm, is no rep. Kd's nine calf raisers lift their heels 4.3 to 15 cm
 *  over where they stood (2026-12-04); the shake of a still heel against its toes is under a centimetre. */
export const MEASURING_FOOT = 0.04;
/** The least a count line on a foot's own drive may be, legs (54h): a rep starts at half of it, 0.025, above the heel's
 *  resting place, which moves up to 0.022 of a leg from where it first stood between two calf raises (a woman side on, as
 *  filmed and under the phone chip's gap, measured 2026-12-04); and a rep that tried, three quarters of it, 0.0375, rises
 *  more than another movement's heels do (a barbell press, its heels 0.030 up as the bar goes overhead), so that one is
 *  never told "Rise higher". */
export const FOOT_LEAST = 0.05;

/** The same for a drive on the forearms' lean (54m-i, the curl), degrees: a rep starts at half of it, 20 degrees, and is back
 *  within 20 degrees of where the arm hung. Kd's curlers' forearms rise 65 to 168 degrees in a curl, and between curls one
 *  rests further up than he hung as his video began (his facing EZ-bar curler: 3 degrees ready, 16 to 24 between curls on the
 *  picture); measured with the trunk's 15, a rep was back only within 7.5 degrees of where his arm first hung, so two of his
 *  curls read as one, and a wobble of the bar between them, 20 degrees, was taken as his third. */
export const MEASURING_FOREARM = 40;

/** The same for a drive that lowers the upper arms from pointing up (54n-i, the bench press), degrees: Kd's bench pressers'
 *  upper arms drop 48 to 112 degrees in a press, and at the top they move as the hands slide along the bar (his flat bench
 *  video's first take, about 30 degrees) and as the picture's reading hands over to the 3D points' (a floor presser's arm
 *  pointing at the phone at each bottom); measured with the trunk's 15, a press read as two dips and a grip change as a rep.
 *  A drive that raises them (the front raise, the overhead press, 54d) keeps the trunk's 15, with which their numbers were set. */
export const MEASURING_UPPER_ARM = 40;

/** The same for a drive on both hands' height (54t-ii, the cleans and the high pull), legs: a rep starts at half of it, 0.3, and
 *  is back within that of where the hands began. Kd's lifters raise the bar 0.63 to 2.39 of a leg, and between two pulls it rests
 *  on the floor a little higher or lower than it began; measured with the hips' 0.15, a woman's four high pulls done with no pause
 *  read as one, and her standing up with the bar before them, 0.34, as a pull (round one, L4). */
export const MEASURING_HANDS = 0.6;

/** The same for a drive on how far apart the hands are (54n-iii, a machine fly), trunks: a rep starts at half of it, 0.3, and is
 *  back within that of where the hands were wide open. Kd's machine flyer brings his hands 1.8 to 2 trunks nearer in a rep, and
 *  held open they read 0.2 apart from picture to picture, as the picture's reading and the 3D points' hand over to each other. */
export const MEASURING_WIDTH = 0.6;

/** The same for a drive on the shoulders' place on the picture (54u, the burpee), legs: a rep starts at half of it, 0.4. Kd's
 *  burpees lower the shoulders 1.07 to 1.42 of a leg, and between two of them a person bends over the bar, lands bent and turns. */
export const MEASURING_SHOULDERS = 0.8;
/** The same for a drive on both elbows closing (54o-i, the seated row), degrees: a rep starts at half of it, 20, and is back within
 *  20 of where the arm was held out. Kd's seated rowers close the elbow 58 to 132 degrees in a row, and with the arms out one settles
 *  back into his seat with his elbow moving 27 (his green machine, 9.2 to 10.4 s); measured with the trunk's 15, that was a row to set
 *  the depth from, and the elbow's reading handed from the picture to the 3D points and back (up to 30 degrees) another. The machine
 *  press, driven by the straighter elbow, keeps the 15 its numbers were set with. */
export const MEASURING_ELBOW = 40;

/** The same for a drive on the knees, each leg by itself (54r, the leg machines), degrees: a rep starts at half of it, 20, and is back
 *  within 20 of where the leg rested. Kd's people at the leg machines open or close the knee 40 to 113 degrees in a rep; measured with
 *  the trunk's 15, a man talking with his legs out at the leg press, his knees giving 28 degrees, was a rep to set the depth from. */
export const MEASURING_KNEE = 40;

/** The same for a drive on an arm's way round its shoulder (54p, the pass-through), degrees: a rep starts at half of it, 90, the pipe level in
 *  front. Kd's people go 288 to 348 round and back; with the trunk's 15, every settling of the arms at the thighs was a rep. */
export const MEASURING_ROUND = 180;

/** The same for a drive raising the higher arm whose own line is this or more (54p, the halo's 80), degrees: a rep starts at half of it. Between
 *  two circles the weight moves about at the chest, 30 degrees and more, and with the trunk's 15 each such move was a rep. The push press and
 *  the Sots press, whose line is 60, keep the 15 their numbers were set with. */
export const MEASURING_HIGHER_ARM = 75;

/** The same for a drive on the thighs going up, or on the hips folding over a bench (54q-i, the leg raises and the reverse crunch),
 *  degrees: a rep starts at half of it, 20, and is back within 20 of where the legs hung or the hips lay. Kd's leg raisers' thighs go up
 *  76 to 158 degrees and hang 0 to 31 between two raises, and his reverse crunchers' hips close 50 to 114; measured with the trunk's 15,
 *  legs that drift as they hang (his oblique raiser's, 9 to 18) were a rep to set the lines from. */
export const MEASURING_HIP = 40;

/** The measuring depth in the drive's own unit. */
export function measuringDepthOf(movement: Movement): number {
  if (FOREARM_DRIVES.has(movement.drive.measure)) return MEASURING_FOREARM;
  if (movement.drive.measure === "thighs lean" || (movement.drive.measure === "both hips" && movement.drive.toward === "lower")) return MEASURING_HIP;
  if (movement.drive.measure === "both elbows") return MEASURING_ELBOW;
  if (movement.drive.measure === "both knees" || movement.drive.measure === "more bent knee") return MEASURING_KNEE;
  if (UPPER_ARM_DRIVES.has(movement.drive.measure) && movement.drive.toward === "lower") return MEASURING_UPPER_ARM;
  if (movement.drive.measure === "arms round") return MEASURING_ROUND;
  if (movement.drive.measure === "higher upper arm lean" && movement.drive.toward === "higher" && movement.rules.some((r) => r.read.kind === "drop" && r.role === "count" && (r.standard?.at ?? 0) >= MEASURING_HIGHER_ARM)) return MEASURING_HIGHER_ARM;
  if (isAngleDrive(movement)) return MEASURING_ANGLE;
  if (movement.drive.measure === "wrists height") return MEASURING_HANDS;
  if (movement.drive.measure === "hands apart") return MEASURING_WIDTH;
  if (movement.drive.measure === "shoulders up the picture") return MEASURING_SHOULDERS;
  return footDrive(movement) ? MEASURING_FOOT : MEASURING_DEPTH;
}

/** Whether the drive is a foot's own small measure (54h: the heels' lift over the toes), whose reps are a tenth of a squat's.
 *  Not the hips' place on the picture (54k-iii, a step-up): it moves the hips as far as the box is high, 0.37 to 0.55 of a leg
 *  on Kd's two step-up videos, and found with a calf raise's step every sway of a person standing with a foot on the box
 *  would be a rep to set numbers from. */
export function footDrive(movement: Movement): boolean {
  return FOOT_MEASURES.has(movement.drive.measure) && movement.drive.measure !== "hips up the picture";
}

/** The drives on a forearm's lean (`MEASURING_FOREARM`). */
const FOREARM_DRIVES: ReadonlySet<string> = new Set(["forearms lean", "left forearm lean", "right forearm lean"]);

/** The drives on an upper arm's lean (`MEASURING_UPPER_ARM`). */
const UPPER_ARM_DRIVES: ReadonlySet<string> = new Set(["upper arms lean", "left upper arm lean", "right upper arm lean"]);

/** Whether the movement's drive is an angle (degrees), not a height. */
export function isAngleDrive(movement: Movement): boolean {
  return MEASURE_LIST.find((m) => m.name === movement.drive.measure)?.unit === "degrees";
}
/** A count rule is placed this share of the shallowest rep's way from standing. */
export const COUNT_SHARE = 0.75;
/** A match rule is placed beyond the furthest rep by this share of its distance from the middle rep. */
export const MATCH_SHARE = 0.5;
/** A count rule set from a form standard is moved by the camera's room: how much a rep's reading changes under the
 *  replays that set numbers, in this share of the reps (99 in 100). */
export const STANDARD_SHARE = 0.99;
/** The most a rule on the feet leaving the floor may be, metres (52a-ii-b-i): the smallest jump never counted, seen at the
 *  slowest the engine takes (its highest picture at most half a picture's time from its top: 1.9 cm lower at 8 a second),
 *  less the room a foot point is given under where the foot stands and a centimetre more. With a phone on the floor the
 *  feet of real squats read up to 3.9 cm lifted under the replays, so the usual room beyond the furthest rep would put it
 *  at 6 cm, where 22 of 270 jumps drawn on the three squat videos of 52a-ii-a were counted (none at 4). */
export const LIFT_CEILING = NEVER_JUMP - 0.5 * 9.81 * (0.5 / SLOWEST_RATE) ** 2 - FOOT_ROOM - 0.01;

/** Each video's first picture is held this long before it, and its last this long after it, ms. */
export const LEAD_IN = 1000;

export function readMovement(name: string): Movement {
  return parseMovement(JSON.parse(readFileSync(join(MOVEMENTS, `${name}.json`), "utf8")));
}

/** An exercise's camera file, checked against its movement: the one given, or the one the file names. */
export function readExercise(id: string, movement?: Movement): ExerciseCamera {
  const json: unknown = JSON.parse(readFileSync(join(EXERCISES, `${id}.json`), "utf8"));
  return parseExercise(json, movement ?? readMovement(exerciseCameraSchema.parse(json).movement));
}

export interface ProofVideo {
  readonly entry: MovementVideo;
  readonly video: Video;
}

/** Reads every listed file. A video sets numbers only when bodyCheck's `videoOf` agrees: its look names this very file,
 *  every frame holds one body whose size can be read, and the plain sign of a changed body finds nothing. */
export function proofVideos(entries: readonly MovementVideo[] = MOVEMENT_VIDEOS): ProofVideo[] {
  return entries.map((entry) => {
    const whole = readKept(new Uint8Array(readFileSync(join(TEST, `${entry.file}.bodypoints`))));
    const file = { ...whole, frames: framesOf(entry, whole.frames) };
    named.set(file.frames, `${whole.sha256} ${JSON.stringify(entry.cut ?? null)}`);
    const label = file.header.label;
    const seen = entry.sets && entry.sha256 !== undefined ? { [label]: { sets: true, sha256: entry.sha256, seen: entry.seen } } : {};
    return { entry, video: { ...videoOf(file, seen), label: labelOf(entry, label) } };
  });
}

/** A name for what a video's pictures hold (54v), so that the numbers set from the very same pictures are set once in a
 *  run (`fit`), whichever read of the proof list they came from: for a video read from its file, the file's own check
 *  number and the part of it played; for any other pictures (a replay, a drawn mistake), the key of every number in them
 *  (keptReadings.ts `framesKey`). Two names may stand for the same pictures (it is then set twice); one name never stands for two. */
const named = new WeakMap<readonly MovementFrame[], string>();
function nameOf(frames: readonly MovementFrame[]): string {
  const known = named.get(frames);
  if (known !== undefined) return known;
  const made = framesKey(frames);
  named.set(frames, made);
  return made;
}

/** The videos as a movement reads them: each entry's known cases kept only for the movement they are about. */
export function asRead(videos: readonly ProofVideo[], movement: Movement): ProofVideo[] {
  return videos.map((v) => ({ ...v, entry: forMovement(v.entry, movement.name) }));
}

export interface Run {
  readonly count: number;
  readonly reps: readonly RepResult[];
}

/** The video with its first picture held for `LEAD_IN` before it and its last for as long after, every time carried on. */
const held = new WeakMap<readonly MovementFrame[], Video>();
export function withLeadIn(video: Video): Video {
  const known = held.get(video.frames);
  if (known !== undefined) return known;
  const first = video.frames[0];
  const second = video.frames[1];
  if (first === undefined || second === undefined) return video;
  const step = second.t - first.t;
  const n = Math.round(LEAD_IN / step);
  const lead = Array.from({ length: n }, (_, k): MovementFrame => ({ ...first, t: first.t + k * step }));
  const body = video.frames.map((f) => ({ ...f, t: f.t + n * step }));
  const end = body[body.length - 1];
  const tail = end === undefined ? [] : Array.from({ length: n }, (_, k): MovementFrame => ({ ...end, t: end.t + (k + 1) * step }));
  const frames = [...lead, ...body, ...tail];
  const out = { ...video, frames };
  held.set(video.frames, out);
  return out;
}

/** `exercise`: its checked mistakes are judged in each counted rep (`RepResult.form`). The set as the camera runs it
 *  (`CameraSet`: one person locked on, and told once the set has counted). Made fast: the stages before the counting are
 *  run once for a video (`runOf`, the lock told nothing), and the set is run again whole only when the lock, told at its
 *  first counted rep, follows another body after it (`lockAgrees`); `movementCamera.test.ts` holds the two the same. */
export function runMovement(movement: Movement, video: Video, exercise: ExerciseCamera | null = null, limits: MatchLimits = MATCH_LIMITS): Run {
  const lead = withLeadIn(video);
  const { steady, measured } = runOf(lead);
  const matcher = new MovementMatcher(movement, limits, exercise);
  const reps: RepResult[] = [];
  let count = 0;
  let counted: number | null = null;
  for (let i = 0; i < steady.length; i++) {
    const body = steady[i];
    const m = measured[i];
    if (body === undefined || m === undefined) continue;
    const frame = matcher.next(body, m);
    count = frame.count;
    if (frame.rep !== null) reps.push(frame.rep);
    if (counted === null && frame.rep?.verdict === "counted") counted = i;
  }
  if (counted !== null && !lockAgrees(lead.frames, counted, movement.travels?.ms ?? 0)) return cameraRun(movement, lead, exercise, limits);
  for (let last = matcher.finish(); last !== null; last = matcher.finish()) {
    count = last.count;
    if (last.rep !== null) reps.push(last.rep);
  }
  return { count, reps };
}

/** The set run whole as the camera runs it, frame by frame (`CameraSet`). */
export function cameraRun(movement: Movement, video: Video, exercise: ExerciseCamera | null = null, limits: MatchLimits = MATCH_LIMITS): Run {
  const set = new CameraSet({ movement, exercise }, { ...CAMERA_SETTINGS, match: limits });
  const reps: RepResult[] = [];
  let count = 0;
  for (const f of video.frames) {
    const { match } = set.next(f);
    if (match === null) continue;
    count = match.count;
    if (match.rep !== null) reps.push(match.rep);
  }
  for (const last of set.finish().matches) {
    count = last.count;
    if (last.rep !== null) reps.push(last.rep);
  }
  return { count, reps };
}

/** The movement with no bound but the drop that starts a rep: every rep is read, none judged. */
export function measuringMovement(movement: Movement): Movement {
  return {
    ...movement,
    rules: movement.rules.map((rule): MovementRule => {
      // Every rep is read by every rule, one asked only of some reps (`MovementRule.only`) too.
      const r = { ...rule };
      delete r.only;
      if (r.read.kind === "drop" && r.role === "count") return { ...r, atLeast: measuringDepthOf(movement) };
      return r.atLeast !== undefined ? { ...r, atLeast: Number.NEGATIVE_INFINITY } : { ...r, atMost: Number.POSITIVE_INFINITY };
    }),
  };
}

/** The exercise with no line on any mistake: every one read, none made. */
export function measuringExercise(exercise: ExerciseCamera): ExerciseCamera {
  return {
    ...exercise,
    mistakes: exercise.mistakes.map((m) => {
      if (m.camera !== "checked") return m;
      return m.atLeast !== undefined ? { ...m, atLeast: Number.NEGATIVE_INFINITY } : { ...m, atMost: Number.POSITIVE_INFINITY };
    }),
  };
}

export interface RuleSeen {
  readonly rule: string;
  /** Every rep's reading, and the middle of the readings while standing ready. */
  readonly reps: readonly number[];
  readonly standing: number;
}

/** The reps a person counted in the videos given, read by every rule: in each video, of the dips the measuring run
 *  found, the deepest, as many as were counted by eye (a smaller dip is a sway, not a rep). Dips the camera could not
 *  judge are left out. */
const measured = new WeakMap<readonly MovementFrame[], Map<string, readonly RepResult[]>>();
/** Every dip of a video under the measuring movement, run once for each video and movement. `limits` carry the real
 *  movement's own break (`breakOf`): the measuring movement has no number on the feet, and with the matcher's plain 0.1 s
 *  break most squat sets gave no rep at all under uneven pictures or at 8 a second (52b-i), so those replays set nothing. */
function dipsOf(measuring: Movement, video: Video, exercise: ExerciseCamera | null, limits: MatchLimits): readonly RepResult[] {
  const key = JSON.stringify([measuring, exercise, limits]);
  const own = measured.get(video.frames) ?? new Map<string, readonly RepResult[]>();
  measured.set(video.frames, own);
  const known = own.get(key);
  if (known !== undefined) return known;
  const fresh = runMovement(measuring, video, exercise, limits).reps;
  own.set(key, fresh);
  return fresh;
}

const replayedOnce = new WeakMap<readonly MovementFrame[], readonly ProofVideo[]>();
/** The video as each replay that sets numbers would have it (replays.ts `fits`), each made once. */
export function asReplayed(v: ProofVideo, replays: readonly Replay[] = REPLAYS): readonly ProofVideo[] {
  const known = replayedOnce.get(v.video.frames);
  if (known !== undefined && replays === REPLAYS) return known;
  const made = replays
    .filter((r) => r.fits)
    .map((r): ProofVideo => ({ entry: v.entry, video: { ...v.video, label: `${v.video.label}, ${r.name}`, frames: r.edit(v.video.frames, seedOf(v.video.label, r.name), []) } }));
  if (replays === REPLAYS) replayedOnce.set(v.video.frames, made);
  return made;
}

/** `exercise`: read its mistakes in each of those reps too, with no line (`measuringExercise`). */
export function repsOf(movement: Movement, videos: readonly ProofVideo[], exercise: ExerciseCamera | null = null): RepResult[] {
  const measuring = measuringMovement(movement);
  const limits: MatchLimits = { ...MATCH_LIMITS, gap: breakOf(movement) };
  const depthRule = movement.rules.find((r) => r.read.kind === "drop" && r.role === "count");
  const depthOf = (r: RepResult): number => (depthRule === undefined ? 0 : (r.readings[depthRule.name] ?? 0));
  return videos.flatMap((v) => {
    // The deepest dips first, as many as were counted, and only then those the camera could not judge left out: a rep
    // that could not be judged is never replaced by a smaller dip.
    // A dip longer than any rep of its kind (`judgeLong`: another movement, with no rule) is no rep either (round one), nor
    // one that never went three quarters of the measuring depth (the only "other" a measuring run gives besides): where a
    // replay lost a real rep, such a dip was taken in its place (52c-i: a lunge's first step, 0.09 of a leg, its knees at
    // 174 degrees, set the lunge's depth at 0.06).
    const dips = dipsOf(measuring, v.video, exercise === null ? null : measuringExercise(exercise), limits).filter((r) => r.verdict !== "other");
    const deepest = [...dips].sort((a, b) => depthOf(b) - depthOf(a)).slice(0, v.entry.reps ?? 0);
    return dips.filter((r) => deepest.includes(r) && r.verdict !== "unseen");
  });
}

function step(rule: MovementRule, movement: Movement): number {
  const unit = (name: string): string | undefined => MEASURE_LIST.find((m) => m.name === name)?.unit;
  switch (rule.read.kind) {
    case "time":
    case "held":
      return 0.05;
    case "value":
    case "most":
    case "least":
    case "gap":
      return [...(rule.read.kind === "gap" ? [...rule.read.from, ...rule.read.less] : rule.read.measures)].every((n) => unit(n) === "degrees") ? 1 : 0.01;
    case "apart":
      // An angle to a whole degree; a height or a width to a hundredth (54d: the hands' heights, left against right, 0.12 of
      // a leg, were rounded to 0).
      return unit(rule.read.measure) === "degrees" ? 1 : 0.01;
    case "drop":
      // A foot's own drive to a half hundredth of a leg (54h): its reps are a tenth of a squat's.
      return isAngleDrive(movement) ? 1 : footDrive(movement) ? 0.005 : 0.01;
    case "travel":
      // The feet's travel to a half hundredth of a metre (54w), as a foot's own drive is (54h): its reps read 1 to 4.4 cm,
      // and rounded towards them by a whole hundredth the room beyond the furthest rep (1.5 cm) lost 0.9 cm of itself; a
      // man's proper side-on squat from his phone on the floor, which sets no number (his first set), read 5.4 cm against
      // a line of 5 there.
      return 0.005;
    case "change":
    case "fall":
    case "moved":
    case "sink":
      // A change of an angle (the sit-up's thighs; a push press's knees bending, 54s-i) to a whole degree, of a height or a
      // width to a hundredth.
      return rule.read.measures.every((n) => unit(n) === "degrees") ? 1 : 0.01;
    default:
      return 0.01;
  }
}

/** Rounded the forgiving way: further from what the rule asks. */
function rounded(value: number, size: number, up: boolean): number {
  const n = up ? Math.ceil(value / size - 1e-9) : Math.floor(value / size + 1e-9);
  return Math.round(n * size * 1e6) / 1e6;
}

export interface Fitted {
  readonly rule: string;
  readonly bound: number;
  /** The rep reading the bound was placed from, the readings while standing, and how many reps. */
  readonly from: number;
  readonly standing: number;
  readonly reps: number;
  /** Where another movement's rep that only this rule keeps out moved the line half way to it (54g): that rep's reading. */
  readonly keptOut?: number;
  /** For a rule set from a form standard: the camera's room the standard's line was moved by, and how many reps, as
   *  filmed and replayed, it was measured on. */
  readonly room?: { readonly size: number; readonly pairs: number };
}

/** How long two reps overlap in time, ms (0 when they do not). */
const overlap = (a: RepResult, b: RepResult): number => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));

/** How much one rule's reading of the same rep changes between each video as filmed and each replay that sets numbers,
 *  the way a rule's bound must move to keep it (up for "at most", down for "at least"), never below 0: the camera's room
 *  on that reading, in `STANDARD_SHARE` of the reps. The same rep is the one it overlaps most in time (every replay that
 *  sets numbers keeps the video's own clock), and a replayed rep that overlaps none, or no filmed rep that is its own
 *  best, is left out: never two different reps paired by their order (round one: a replay that lost one rep and gained
 *  another would have paired them). */
export function roomOf(movement: Movement, rule: MovementRule, videos: readonly ProofVideo[]): { size: number; pairs: number } {
  return roomOfReading(movement, videos, (r) => r.readings[rule.name] ?? null, rule.atMost !== undefined);
}

/** The camera's room on any reading of a rep (`get`), the way `up` (a line that is an upper bound) or down. `exercise`:
 *  the reps' mistakes are read too, for a reading of one. */
export function roomOfReading(
  movement: Movement,
  videos: readonly ProofVideo[],
  get: (r: RepResult) => number | null,
  up: boolean,
  exercise: ExerciseCamera | null = null,
): { size: number; pairs: number } {
  const best = (r: RepResult, among: readonly RepResult[]): RepResult | undefined =>
    among.reduce<RepResult | undefined>((top, x) => (overlap(r, x) > (top === undefined ? 0 : overlap(r, top)) ? x : top), undefined);
  const changes = videos.flatMap((v) => {
    const filmed = repsOf(movement, [v], exercise);
    return asReplayed(v).flatMap((replay) => {
      const again = repsOf(movement, [replay], exercise);
      return again.flatMap((r) => {
        const own = best(r, filmed);
        // Paired only both ways: the filmed rep's own best among the replayed reps is this one.
        if (own === undefined || best(own, again) !== r) return [];
        const a = get(r);
        const b = get(own);
        return a === null || b === null ? [] : [up ? a - b : b - a];
      });
    });
  });
  const sorted = [...changes].sort((a, b) => a - b);
  const at = sorted[Math.min(sorted.length - 1, Math.floor(STANDARD_SHARE * sorted.length))] ?? 0;
  return { size: Math.max(0, at), pairs: sorted.length };
}

/** The other movement whose people also set this one's shared "match" rules (`Movement.alsoFrom`), with its videos that
 *  set numbers; null for a movement that names none. */
export interface Also {
  readonly movement: Movement;
  readonly videos: readonly ProofVideo[];
}

export function alsoOf(movement: Movement, all: readonly ProofVideo[] = proofVideos()): Also | null {
  const name = movement.alsoFrom?.movement;
  if (name === undefined) return null;
  const other = readMovement(name);
  return { movement: other, videos: all.filter((v) => v.entry.movement === name && v.video.sets) };
}

/** Whether a rule is one the other movement has too, a "match" rule of the same name and reading. */
export const sharedWith = (also: Also | null, rule: MovementRule): boolean =>
  rule.role === "match" && also !== null && also.movement.rules.some((r) => r.name === rule.name && r.role === "match" && JSON.stringify(r.read) === JSON.stringify(rule.read));

/** Every rep of every other movement's video as filmed (no known open case under this movement), read with no line on any
 *  rule but the measuring depth, as the movement's own reps are (`repsOf`): kept for each movement read, since the lines do
 *  not change what the reps read. */
type Readings = RepResult["readings"];
const otherReps = new WeakMap<Movement, Map<string, readonly Readings[]>>();
function otherRepsOf(movement: Movement, all: readonly ProofVideo[]): readonly Readings[] {
  return otherRepsOfEach([movement], all)[0] ?? [];
}

/** `otherRepsOf` for several movements at once (54x): each video's body is read once and every movement given reads its
 *  reps off that one reading, where one movement after another read every video again for itself. Given one movement it is
 *  `otherRepsOf` as it always was; replayTables.test.ts holds the two the same. */
export function otherRepsOfEach(movements: readonly Movement[], all: readonly ProofVideo[]): readonly (readonly Readings[])[] {
  // Kept by the movement and by which videos were given (each read of the proof list is a new list of the same videos).
  const key = all.map((v) => v.video.label).join("|");
  const kept = (m: Movement): Map<string, readonly Readings[]> => {
    const byList = otherReps.get(m) ?? new Map<string, readonly Readings[]>();
    otherReps.set(m, byList);
    return byList;
  };
  const wanting = movements.filter((m, k) => kept(m).get(key) === undefined && movements.indexOf(m) === k);
  if (wanting.length > 0) {
    const measuring = wanting.map(measuringMovement);
    const made = wanting.map((): Readings[] => []);
    for (const v of all) {
      // Played from a copy of its pictures, so that the runs kept by the video (`withLeadIn`, `runOf`) are not kept for every
      // other video at once, and only each rep's readings are kept: the plate lunge's proof ran out of memory otherwise.
      // One copy for every movement here: its body is read once.
      const frames = [...v.video.frames];
      wanting.forEach((m, k) => {
        const entry = forMovement(v.entry, m.name);
        const own = made[k];
        const read = measuring[k];
        if (own === undefined || read === undefined || !isOther(entry, m.name) || entry.open !== undefined) return;
        for (const r of runMovement(read, { ...v.video, frames }).reps) if (r.verdict !== "unseen") own.push(r.readings);
      });
    }
    wanting.forEach((m, k) => kept(m).set(key, made[k] ?? []));
  }
  return movements.map((m) => kept(m).get(key) ?? []);
}

/** Whether a reading passes a rule's line. */
const passes = (rule: MovementRule, bound: number, value: number): boolean => (rule.atLeast !== undefined ? value >= bound : value <= bound);

/** For a match rule with these lines: the reading of the other movements' rep nearest it that every other rule lets
 *  through, so that only this rule keeps it out (null when none). Kd's floor-phone squat reads its shins 14.2 degrees apart
 *  as filmed, the lunge's "legs split" its only rule against it, and 54g's split squats read 36.6 at the least: the usual
 *  room put the line at 17, and played faster or with a passer-by the squat read 16.8. */
function keptOut(movement: Movement, rule: MovementRule, bounds: ReadonlyMap<string, number>, reps: readonly Readings[]): number | null {
  const near = reps.flatMap((readings) => {
    const v = readings[rule.name] ?? null;
    if (v === null) return [];
    const others = movement.rules.filter((o) => o.name !== rule.name);
    const through = others.every((o) => {
      const x = readings[o.name] ?? null;
      const b = bounds.get(o.name);
      return x !== null && b !== undefined && passes(o, b, x);
    });
    return through ? [v] : [];
  });
  if (near.length === 0) return null;
  return rule.atLeast !== undefined ? Math.max(...near) : Math.min(...near);
}

/** Sets every rule's number from the reps of the videos given, as filmed and as each replay that sets numbers, by the
 *  rules above; a "match" rule the movement shares with `also` (`Movement.alsoFrom`) from that movement's people as well,
 *  their dips read by this movement. `all`: every proof video, for the other movements' reps a match rule must keep out
 *  (`keptOut`); null sets the lines from the movement's own reps alone. `leftOut`: the videos are the movement's people but one
 *  (a fold), where a line set from its stated reason needs no rep of its own (54t-i); in the full fit every line must read one. */
export function fit(movement: Movement, videos: readonly ProofVideo[], also: Also | null = null, all: readonly ProofVideo[] | null = null, leftOut = false): Fitted[] {
  // Set once in a run for the very same movement and videos (54v): every proof file asks for the same folds again, and
  // each `replayTable` call read the proof list afresh, so its folds were set from cold every time.
  const one = (v: ProofVideo): unknown => [v.entry, v.video.label, v.video.sets, nameOf(v.video.frames)];
  const key = createHash("sha256")
    .update(JSON.stringify([movement, videos.map(one), also === null ? null : [also.movement, also.videos.map(one)], all === null ? null : all.map(one), leftOut], (_k, v: unknown) => (typeof v === "number" && !Number.isFinite(v) ? String(v) : v)))
    .digest("hex");
  const known = fits.get(key);
  if (known !== undefined) return [...known];
  const fresh = fitAfresh(movement, videos, also, all, leftOut);
  fits.set(key, fresh);
  return [...fresh];
}
const fits = new Map<string, readonly Fitted[]>();

/** `fit` as it was before 54v, never remembered: for its test. */
export function fitAfresh(movement: Movement, videos: readonly ProofVideo[], also: Also | null, all: readonly ProofVideo[] | null, leftOut = false): Fitted[] {
  const ownReps = repsOf(movement, videos.flatMap((v) => [v, ...asReplayed(v)]));
  const alsoReps = also === null ? [] : repsOf(movement, also.videos.flatMap((v) => [v, ...asReplayed(v)]));
  // Each person's own reps, for the middle rep: each person counts once there, as each is left out once (52a-ii-b-i).
  const peopleOf = (list: readonly ProofVideo[]): RepResult[][] =>
    [...new Set(list.map((v) => v.entry.person))].map((person) =>
      repsOf(
        movement,
        list.filter((v) => v.entry.person === person).flatMap((v) => [v, ...asReplayed(v)]),
      ),
    );
  const ownPeople = peopleOf(videos);
  const alsoPeople = also === null ? [] : peopleOf(also.videos);
  const usual = movement.rules.map((rule) => {
    const shared = sharedWith(also, rule);
    const reps = shared ? [...ownReps, ...alsoReps] : ownReps;
    const people = shared ? [...ownPeople, ...alsoPeople] : ownPeople;
    const values = reps.flatMap((r) => {
      const v = r.readings[rule.name] ?? null;
      return v === null ? [] : [v];
    });
    const standing = median(reps.flatMap((r) => {
      const v = r.standing[rule.name] ?? null;
      return v === null ? [] : [v];
    }));
    // With a person left out, a line set from its stated reason, used as it is, needs no rep to be set (54t-i: the kettlebell
    // snatch's one setting person left out); any other line, and every line of the full fit, needs reps to be placed from.
    if (values.length === 0 && leftOut && rule.standard?.room === "none") {
      return { rule: rule.name, bound: rule.standard.at, from: Number.NaN, standing: Number.NaN, reps: 0 };
    }
    if (values.length === 0) throw new Error(`No rep of ${movement.name} read "${rule.name}": nothing to set it from.`);
    const atLeast = rule.atLeast !== undefined;
    // The rep furthest the way the rule refuses: for a count rule the shallowest, for a match rule the furthest out.
    const extreme = atLeast ? Math.min(...values) : Math.max(...values);
    // The middle rep: the middle of the people's own middles. Counted rep by rep, one person's many sets would move it: a
    // man's own floor squats, 42 in 100 of the reps, open the hips more than the knees, and the room they gave on the
    // other side let a kettlebell swing through.
    const own = people.flatMap((personReps) => {
      const mine = personReps.flatMap((r) => {
        const v = r.readings[rule.name] ?? null;
        return v === null ? [] : [v];
      });
      return mine.length === 0 ? [] : [median(mine)];
    });
    // A count rule set from the form standard: the standard's line, moved the forgiving way by the camera's own room.
    const room = rule.standard === undefined ? undefined : rule.standard.room === "none" ? { size: 0, pairs: 0 } : roomOf(movement, rule, videos);
    const fromStandard = rule.standard === undefined || room === undefined ? null : rule.standard.at + (atLeast ? -room.size : room.size);
    const raw = fromStandard ?? (rule.role === "count" ? standing + COUNT_SHARE * (extreme - standing) : extreme + MATCH_SHARE * (extreme - median(own)));
    // A count rule is rounded the forgiving way (counting is a little forgiving, §12.1); a match rule towards the reps, its
    // room already given (what kind of movement it was is strict): rounded outward, a kettlebell swing read 34.07 with
    // pictures skipped where "hips and knees together" was 34.24, and was counted (52a-ii-b-i).
    const bound = rounded(raw, step(rule, movement), rule.role === "count" ? !atLeast : atLeast);
    // On a foot's own measure the drive's count line is never under `FOOT_LEAST`.
    const footLeast = rule.role === "count" && rule.read.kind === "drop" && footDrive(movement) ? Math.max(bound, FOOT_LEAST) : bound;
    return {
      rule: rule.name,
      bound: rule.read.kind === "lift" && !atLeast ? Math.min(bound, rounded(LIFT_CEILING, step(rule, movement), false)) : footLeast,
      from: extreme,
      standing,
      reps: values.length,
      ...(room === undefined ? {} : { room }),
    };
  });
  if (all === null) return usual;
  // A match rule's room never reaches nearer another movement's rep that only it keeps out than its own furthest rep: it
  // sits half way between the two, rounded towards the reps. Where that rep lies beyond the furthest rep, no line on this
  // rule could keep it out, and the rule stays as placed.
  const bounds = new Map(usual.map((f) => [f.rule, f.bound]));
  const reps = otherRepsOf(movement, all);
  return usual.map((f) => {
    const rule = movement.rules.find((r) => r.name === f.rule);
    if (rule === undefined || rule.role !== "match" || rule.standard !== undefined) return f;
    const near = keptOut(movement, rule, bounds, reps);
    if (near === null || !passes(rule, near, f.from) || near === f.from) return f;
    const atLeast = rule.atLeast !== undefined;
    const half = rounded((f.from + near) / 2, step(rule, movement), atLeast);
    const bound = atLeast ? Math.max(f.bound, half) : Math.min(f.bound, half);
    return bound === f.bound ? f : { ...f, bound, keptOut: near };
  });
}

export function withNumbers(movement: Movement, fitted: readonly Fitted[]): Movement {
  return {
    ...movement,
    rules: movement.rules.map((r) => {
      const f = fitted.find((x) => x.rule === r.name);
      if (f === undefined) return r;
      return r.atLeast !== undefined ? { ...r, atLeast: f.bound } : { ...r, atMost: f.bound };
    }),
  };
}

export interface ProofRow {
  readonly label: string;
  readonly entry: MovementVideo;
  readonly sets: boolean;
  /** With the numbers set from every person who may set them. */
  readonly count: number;
  /** With the numbers set from everybody but this video's person: for a video that sets numbers. */
  readonly leftOut: number | null;
  readonly reps: readonly RepResult[];
}

/** The proof table of one movement: every listed video, with the movement's own numbers, and each video that sets
 *  numbers also with its person left out. Other movements are run with every fold's numbers too: `worstOther` is the
 *  most any of those numbers counted on any other movement's video. */
export function proofTable(movement: Movement, all: readonly ProofVideo[] = proofVideos()): {
  readonly rows: readonly ProofRow[];
  readonly fitted: readonly Fitted[];
  readonly folds: readonly { readonly person: string; readonly fitted: readonly Fitted[] }[];
  readonly worstOther: number;
} {
  const videos = asRead(all, movement);
  const own = videos.filter((v) => v.entry.movement === movement.name);
  const setting = own.filter((v) => v.video.sets);
  const also = alsoOf(movement, videos);
  const fitted = fit(movement, setting, also, all);
  const full = withNumbers(movement, fitted);
  const people = [...new Set(setting.map((v) => v.entry.person))];
  const folds = people.map((person) => ({ person, fitted: fit(movement, setting.filter((v) => v.entry.person !== person), also, all, true) }));
  // A known open case is left out of the worst count, and kept in the table, in plain sight.
  const left = folds.map((f) => ({ person: f.person, movement: withNumbers(movement, f.fitted) }));
  let worstOther = 0;
  const rows = videos.map((v): ProofRow => {
    // Another movement's video is played from a copy of its pictures, every set of numbers in turn, so that the runs kept by the
    // video are let go with its row (as `otherRepsOfEach`): kept for all of them at once they filled a test's 4 GB (54n-ii).
    const other = isOther(v.entry, movement.name);
    const video = other ? { ...v.video, frames: [...v.video.frames] } : v.video;
    const run = runMovement(full, video);
    if (other && v.entry.open === undefined) for (const f of left) worstOther = Math.max(worstOther, runMovement(f.movement, video).count);
    // A row whose person sets the numbers is run with that person's fold too, whether or not this video sets any (52e).
    const fold = left.find((f) => f.person === v.entry.person);
    const leftOut = fold === undefined ? null : runMovement(fold.movement, video).count;
    return { label: v.video.label, entry: v.entry, sets: v.video.sets, count: run.count, leftOut, reps: run.reps };
  });
  return { rows, fitted, folds, worstOther };
}

// ── Each video replayed the ways the world changes it (52a-ii-a; replays.ts says each) ──────────────────────────────
export interface ReplayRow {
  readonly replay: Replay;
  readonly label: string;
  readonly entry: MovementVideo;
  /** What it must count: the reps by eye (the fewest, for a replay that hides reps), or 0 for another movement. */
  readonly least: number;
  readonly most: number;
  readonly count: number;
  /** For a video that sets numbers, its count under the replay with its person left out of the numbers; else null. */
  readonly leftOut: number | null;
  /** The replay changed this video (`Replay.tried`); a row it did not change proves nothing. */
  readonly tried: boolean;
  readonly reps: readonly RepResult[];
}

/** The same seed for the same video and replay, every run. */
export function seedOf(label: string, replay: string): number {
  let h = 2166136261;
  for (const ch of `${label}|${replay}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** The reps the movement counted on the video as it is, in the video's own clock (a run holds a lead-in first). */
export function countedTimes(movement: Movement, video: Video): { start: number; end: number }[] {
  return runMovement(movement, video)
    .reps.filter((r) => r.verdict === "counted")
    .map((r) => ({ start: r.start - LEAD_IN, end: r.end - LEAD_IN }));
}

/** One video under one replay; `leftOutOf`, for a video that sets numbers, the movement with its person left out. */
/** `exercise`: its mistakes judged too, and a rep refused for one told its words (the squat's "Keep your chest up."). */
export function replayed(movement: Movement, v: ProofVideo, replay: Replay, leftOutOf: Movement | null = null, exercise: ExerciseCamera | null = null): ReplayRow {
  return rowOf(movement, v, replay, replay.edit(v.video.frames, seedOf(v.video.label, replay.name), countedTimes(movement, v.video)), leftOutOf, exercise);
}

/** The row of one video under one replay, from the replay's pictures already made (`frames`). */
function rowOf(movement: Movement, v: ProofVideo, replay: Replay, frames: readonly MovementFrame[], leftOutOf: Movement | null, exercise: ExerciseCamera | null): ReplayRow {
  const edited = { ...v.video, frames };
  const run = runMovement(movement, edited, exercise);
  const mine = v.entry.movement === movement.name;
  const eye = mine ? (v.entry.reps ?? 0) : 0;
  return {
    replay,
    label: v.video.label,
    entry: v.entry,
    least: Math.max(0, eye - (mine ? (replay.hides ?? 0) : 0)),
    most: eye,
    count: run.count,
    leftOut: leftOutOf === null ? null : runMovement(leftOutOf, edited).count,
    tried: replay.tried?.(v.video.frames, v.entry) ?? true,
    reps: run.reps,
  };
}

/** Every judged video (a count by eye, no open case) under every replay given; each of the movement's videos whose person
 *  sets numbers also with that person left out of them, so a replay is never judged only by numbers set from the replay
 *  itself. */
export function replayTable(movement: Movement, videos: readonly ProofVideo[] = proofList(), replays: readonly Replay[] = REPLAYS, exercise: ExerciseCamera | null = null): ReplayRow[] {
  return replayTables([{ movement, exercise }], videos, replays)[0] ?? [];
}

/** One movement's table among several worked out together (`replayTables`). */
export interface TableOf {
  readonly movement: Movement;
  readonly exercise?: ExerciseCamera | null;
  /** Its own replays, of those given; every one of them where left out. */
  readonly replays?: readonly Replay[];
  /** The videos it is played on, of those given; every one of them where left out. */
  readonly on?: (v: ProofVideo) => boolean;
}

/** The proof list read once a run (54x): every table's numbers are set from it. Read afresh it is 14 s and 0.9 GB of the
 *  run's memory each time (measured 2026-12-12), which every `replayTable` call paid. */
let whole: readonly ProofVideo[] | null = null;
export function proofList(): readonly ProofVideo[] {
  whole ??= proofVideos();
  return whole;
}

/** The replay tables of several movements at once (54x), each exactly `replayTable`'s (the same rows in the same order):
 *  video by video, each replay's pictures are made once and their body read once, and every movement counts on that one
 *  reading. Reading the body is 95 in 100 of a row's time and is the same whatever the movement (measured 2026-12-12), so a
 *  table worked out alone reads every video again for itself. Only a replay placed by the counted reps (`Replay.byReps`)
 *  is made again, for each different set of reps the movements counted; where none counted, once. */
export function replayTables(tables: readonly TableOf[], videos: readonly ProofVideo[] = proofList(), replays: readonly Replay[] = REPLAYS): ReplayRow[][] {
  // A table's own replays are some of those given, in their order: one not given would never be played, and its rows
  // would be missing with nothing said.
  for (const t of tables) {
    const own = t.replays;
    if (own !== undefined && (own.some((r) => !replays.includes(r)) || own.some((r, k) => k > 0 && replays.indexOf(r) < replays.indexOf(own[k - 1] ?? r)))) {
      throw new Error(`replayTables: the replays of ${t.movement.name}'s table (${own.map((r) => r.name).join(", ")}) are not some of the replays given, in their order`);
    }
  }
  const every = proofList();
  const judgedBy = (t: TableOf, v: ProofVideo): ProofVideo | null => {
    if (t.on !== undefined && !t.on(v)) return null;
    const entry = forMovement(v.entry, t.movement.name);
    return entry.reps !== null && entry.open === undefined ? { entry, video: v.video } : null;
  };
  // A video whose person sets the numbers is run with that person's fold, whether or not this video sets any itself (the
  // engine's bug hunt, 2026-11-29, C3: the floor man's first set, floor_phone_test 0-12, was judged under the replays only
  // by numbers his seven other sets had helped to make).
  const sets = tables.map((t) => {
    const setting = every.filter((v) => v.entry.movement === t.movement.name && v.video.sets);
    const people = new Set(setting.map((v) => v.entry.person));
    const left = [...new Set(videos.flatMap((v) => (judgedBy(t, v) !== null && v.entry.movement === t.movement.name && people.has(v.entry.person) ? [v.entry.person] : [])))];
    return { setting, left, also: left.length > 0 ? alsoOf(t.movement, every) : null };
  });
  // The numbers with each such person left out, set before any row. The other movements' reps they are kept clear of are
  // read for all of these movements off one reading of each video. What a movement's numbers were set from (each of its
  // videos as every replay that sets numbers, read: 5 MB each, measured) is let go once they are set, but the people another
  // movement here shares (`alsoFrom`), kept until the last of them is: several movements' at once ran past a run's 4 GB.
  otherRepsOfEach(
    tables.flatMap((t, k) => ((sets[k]?.left.length ?? 0) > 0 ? [t.movement] : [])),
    every,
  );
  const had = new Set(every.flatMap((v) => (replayedOnce.has(v.video.frames) ? [v.video.frames] : [])));
  const letGo = (list: readonly ProofVideo[]): void => {
    for (const v of list) if (!had.has(v.video.frames)) replayedOnce.delete(v.video.frames);
  };
  const shared = new Set(sets.flatMap((s) => (s.also === null ? [] : [s.also.movement.name])));
  const folds = tables.map((t, k) => {
    const mine = sets[k];
    if (mine === undefined) return new Map<string, Movement>();
    const made = new Map(mine.left.map((person) => [person, withNumbers(t.movement, fit(t.movement, mine.setting.filter((v) => v.entry.person !== person), mine.also, every, true))]));
    if (!shared.has(t.movement.name)) letGo(mine.setting);
    return made;
  });
  for (const s of sets) letGo([...s.setting, ...(s.also?.videos ?? [])]);
  const none: readonly { start: number; end: number }[] = [];
  const rows = tables.map(() => replays.map((): ReplayRow[] => []));
  for (const v of videos) {
    const wanting = tables.flatMap((t, k) => {
      const read = judgedBy(t, v);
      return read === null ? [] : [{ t, k, read }];
    });
    if (wanting.length === 0) continue;
    const counted = new Map<number, readonly { start: number; end: number }[]>();
    const countedBy = (k: number, movement: Movement): readonly { start: number; end: number }[] => {
      const known = counted.get(k) ?? countedTimes(movement, v.video);
      counted.set(k, known);
      return known;
    };
    replays.forEach((replay, at) => {
      const made = new Map<string, readonly MovementFrame[]>();
      for (const { t, k, read } of wanting) {
        if (t.replays !== undefined && !t.replays.includes(replay)) continue;
        const reps = replay.byReps === true ? countedBy(k, t.movement) : none;
        const key = replay.byReps === true ? JSON.stringify(reps) : "";
        const frames = made.get(key) ?? replay.edit(v.video.frames, seedOf(v.video.label, replay.name), reps);
        made.set(key, frames);
        const fold = read.entry.movement === t.movement.name ? (folds[k]?.get(read.entry.person) ?? null) : null;
        rows[k]?.[at]?.push(rowOf(t.movement, read, replay, frames, fold, t.exercise ?? null));
      }
    });
  }
  return rows.map((byReplay) => byReplay.flat());
}

export const holds = (r: ReplayRow): boolean =>
  r.count >= r.least &&
  r.count <= r.most &&
  (r.leftOut === null ||
    (r.leftOut >= r.least && r.leftOut <= r.most) ||
    (r.leftOut === r.entry.leftOutOpen?.count && r.entry.leftOutOpen.replays?.includes(r.replay.name) === true) ||
    (r.entry.leftOutOpen?.fewer === true && r.leftOut <= r.most));
/** A row the video's own entry names as a known wrong count under this replay (`replayOpen`). */
export const openRow = (r: ReplayRow): boolean => r.entry.replayOpen?.replays.includes(r.replay.name) === true;
