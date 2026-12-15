// The iPhone's reading of Kd's proof videos (ROADMAP Stage 5 41h), judged against Android's kept reading of the very same
// pictures (packages/movement/test/phone-points, the phone's chosen set-up). What it holds to:
//   - pictures: every video read from the very pixels Android read (iphoneVideos.pixels.json);
//   - points: in the middle video, 95 in 100 of the iPhone's big joints lie no further from Android's than 95 in 100 of
//     Android's lie from the laptop's: the gap every exercise is already proven to withstand (replays.ts, "chip's gap");
//   - the eye: played whole under its own movement, the iPhone counts as a person counts by eye on at least as many
//     videos as Android;
//   - told: on every video, under every movement and every exercise, what an iPhone user is told against what an Android
//     user is told (phoneCounts.ts `differences`, the very judge Android's own reading passed against the laptop's): the
//     count, every rep that says something, the mistakes marked, the coach's words. The plan held this to every video;
//     Kd accepted the first clean reading with its 112 judgings on 21 videos told apart, shown to him by name
//     (2026-12-15): those, word for word, are the iPhone's known cases, as Android's against the laptop are written on
//     their videos (`phoneOpen`); any other judging told apart fails the proof and goes back to him.
// The work is shared between machines (`partOf`): the points, each movement and each exercise is a unit of its own.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { movementFrameSchema, type ExerciseCamera, type HoldMovement, type Movement, type MovementFrame } from "@app/shared/movement";
import { readKept } from "../../../packages/movement/scripts/bodyCheck";
import type { Video } from "../../../packages/movement/scripts/bodyCheck";
import { SCALE } from "../../../packages/movement/scripts/bodyPoints";
import { HOLD_ROOM, readMovementFile, runHold } from "../../../packages/movement/scripts/holdCheck";
import { readExercise, readMovement, runMovement } from "../../../packages/movement/scripts/movementCheck";
import { MOVEMENT_VIDEOS, forMovement, framesOf, labelOf, type MovementVideo } from "../../../packages/movement/scripts/movementVideos";
import { compareFrames } from "../../../packages/movement/scripts/phoneCheck";
import { differences } from "../../../packages/movement/scripts/phoneCounts";
import { ANDROID_RUN } from "../scripts/iphoneVideos.mjs";
import { IPHONE_LIBRARY } from "./poseTrial";

const MOVEMENT = join(__dirname, "..", "..", "..", "packages", "movement");
const TEST = join(MOVEMENT, "test");
/** Two frames are the same frame when their times are this close, ms (as phoneCounts.ts SAME_TIME). */
const SAME_TIME = 0.5;
/** The points rule's share: 95 in 100 big joints. */
export const POINTS_SHARE = 0.95;

/** The proof kept in the repository: the reading of 2026-12-15 Kd accepted, made with the pose library it names. */
export const KEPT_PROOF = join(__dirname, "fixtures", "iphone-videos", "proof.json");

// ── The iPhone's file ───────────────────────────────────────────────────────────────
export interface IphoneReading {
  readonly label: string;
  readonly frames: readonly MovementFrame[];
  /** Each frame's number in the video, as the plan gave it. */
  readonly numbers: readonly number[];
  readonly width: number;
  readonly height: number;
  /** Milliseconds the model took for a picture, at the middle. */
  readonly detectMs: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function middle(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? Number.NaN;
}

/** Rounded once, as every kept file is (bodyPoints.ts SCALE): the iPhone's numbers kept to Android's own steps. */
const step = (value: number, perUnit: number): number => Math.round(value * perUnit) / perUnit;
function asKept(frame: MovementFrame): MovementFrame {
  return {
    ...frame,
    t: step(frame.t, SCALE.time),
    people: frame.people.map((p) => ({
      points: p.points.map(([x, y, z, v, pr]) => [step(x, SCALE.picture), step(y, SCALE.picture), step(z, SCALE.depth), step(v, SCALE.sure), step(pr, SCALE.sure)] as const),
      world: p.world === null ? null : p.world.map(([x, y, z]) => [step(x, SCALE.world), step(y, SCALE.world), step(z, SCALE.world)] as const),
    })),
  };
}

/** The iPhone's file as PoseVideos.swift writes it, every frame through the engine's own schema (as phoneRun.ts
 *  phoneFrames reads Android's: the picture's own shape, "down" not known); a file that is not whole is refused. */
export function readIphone(text: string, label: string): IphoneReading {
  const lines = text.split("\n").filter((l) => l.trim() !== "");
  const no = (why: string): never => {
    throw new Error(`${label}: ${why}`);
  };
  const parsed = lines.map((line, k): unknown => {
    try {
      return JSON.parse(line);
    } catch {
      return no(`line ${String(k + 1)} is not JSON`);
    }
  });
  const header = parsed[0];
  const end = parsed.at(-1);
  if (!isRecord(header) || header["kind"] !== "iphone-run" || header["version"] !== 1) return no("its first line is not the iPhone's header");
  if (header["label"] !== label) return no(`it is labelled ${JSON.stringify(header["label"])}`);
  if (header["library"] !== IPHONE_LIBRARY) return no(`it was read with ${JSON.stringify(header["library"])}, not ${IPHONE_LIBRARY}`);
  const picture = header["picture"];
  if (!isRecord(picture) || !finite(picture["width"]) || !finite(picture["height"]) || picture["height"] <= 0) return no("its header gives no picture size");
  const width = picture["width"];
  const height = picture["height"];
  if (!isRecord(end) || end["kind"] !== "end" || !finite(end["frames"])) return no("it does not end as a finished reading");
  const body = parsed.slice(1, -1);
  if (end["frames"] !== body.length) return no(`it says ${String(end["frames"])} frames and holds ${String(body.length)}`);
  const numbers: number[] = [];
  const took: number[] = [];
  const frames = body.map((line, k): MovementFrame => {
    if (!isRecord(line) || !finite(line["i"]) || !finite(line["detectMs"])) return no(`frame ${String(k + 1)} is not a frame`);
    numbers.push(line["i"]);
    took.push(line["detectMs"]);
    const frame = movementFrameSchema.safeParse({ t: line["t"], aspect: width / height, down: [0, 1, 0], people: line["people"] });
    if (!frame.success) return no(`frame ${String(k + 1)} is not a frame: ${frame.error.issues[0]?.message ?? ""}`);
    return asKept(frame.data);
  });
  return { label, frames, numbers, width, height, detectMs: middle(took) };
}

// ── The files judged ────────────────────────────────────────────────────────────────
/** A kept file's frames by its place under packages/movement/test (no ending). */
const kept = new Map<string, readonly MovementFrame[]>();
function keptFrames(file: string): readonly MovementFrame[] {
  const known = kept.get(file);
  if (known !== undefined) return known;
  const frames = readKept(new Uint8Array(readFileSync(join(TEST, `${file}.bodypoints`)))).frames;
  kept.set(file, frames);
  return frames;
}

const androidFile = (label: string): string => `phone-points/${label}.${ANDROID_RUN}`;
const laptopFile = (label: string): string => (existsSync(join(TEST, "movement-points", `${label}.bodypoints`)) ? `movement-points/${label}` : `body-points/${label}`);

/** Why the iPhone's reading is not of the very frames Android's kept reading holds, or null when it is. */
export function framesRefusal(android: readonly MovementFrame[], iphone: IphoneReading): string | null {
  if (iphone.frames.length !== android.length) return `the iPhone read ${String(iphone.frames.length)} frames, Android ${String(android.length)}`;
  const off = iphone.frames.findIndex((f, k) => Math.abs(f.t - (android[k]?.t ?? Number.NaN)) > SAME_TIME);
  if (off >= 0) return `the iPhone's frame ${String(off + 1)} is at another time than Android's`;
  const aspect = android[0]?.aspect ?? Number.NaN;
  if (Math.abs((iphone.frames[0]?.aspect ?? Number.NaN) - aspect) > 1e-9) return "the iPhone read pictures of another shape";
  return null;
}

/** The readings of one judging, read once: each video's iPhone frames, or why there are none. */
export interface Readings {
  readonly iphone: ReadonlyMap<string, IphoneReading>;
  readonly refused: ReadonlyMap<string, string>;
}

export function readReadings(folder: string, labels: readonly string[]): Readings {
  const iphone = new Map<string, IphoneReading>();
  const refused = new Map<string, string>();
  for (const label of labels) {
    const path = join(folder, `${label}.jsonl`);
    if (!existsSync(path)) {
      refused.set(label, "the iPhone has no reading of it");
      continue;
    }
    try {
      const reading = readIphone(readFileSync(path, "utf8"), label);
      const why = framesRefusal(keptFrames(androidFile(label)), reading);
      if (why === null) iphone.set(label, reading);
      else refused.set(label, why);
    } catch (e) {
      refused.set(label, e instanceof Error ? e.message : String(e));
    }
  }
  return { iphone, refused };
}

/** Every kept video, by label: the movements' proof videos and the reference videos. */
export function keptLabels(): string[] {
  const listed = (dir: string): string[] => readdirSync(join(TEST, dir)).filter((f) => f.endsWith(".bodypoints")).map((f) => f.slice(0, -".bodypoints".length));
  return [...listed("movement-points"), ...listed("body-points")].sort();
}

// ── The units of work ───────────────────────────────────────────────────────────────
export type Unit =
  | { readonly kind: "points" }
  | { readonly kind: "movement"; readonly name: string }
  | { readonly kind: "hold"; readonly name: string }
  | { readonly kind: "exercise"; readonly id: string };
export const unitName = (u: Unit): string => (u.kind === "points" ? "points" : u.kind === "exercise" ? `exercise ${u.id}` : `${u.kind} ${u.name}`);

/** The points, every movement the camera counts, every hold it times, and every exercise, in a fixed order. A movement
 *  timed only (the support hold) is a plain timer the camera judges nothing in: it has nothing to tell apart. */
export function allUnits(): Unit[] {
  const names = (dir: string): string[] => readdirSync(join(MOVEMENT, dir)).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -".json".length)).sort();
  const movements = names("movements").flatMap((name): Unit[] => {
    const counting = readMovementFile(name).counting;
    return counting === "timed only" ? [] : [counting === "hold" ? { kind: "hold", name } : { kind: "movement", name }];
  });
  return [{ kind: "points" }, ...movements, ...names("exercises").map((id): Unit => ({ kind: "exercise", id }))];
}

/** One machine's units: every n-th, from its own place, so each holds a share of the movements, the heaviest units. */
export function partOf<T>(units: readonly T[], part: number, parts: number): T[] {
  if (!Number.isInteger(parts) || parts < 1 || !Number.isInteger(part) || part < 1 || part > parts) throw new Error(`No part ${String(part)} of ${String(parts)}.`);
  return units.filter((_, k) => k % parts === part - 1);
}

// ── Told ────────────────────────────────────────────────────────────────────────────
export type Verdict = "same" | "differs" | "no reading";
export interface Row {
  readonly unit: string;
  readonly label: string;
  readonly verdict: Verdict;
  readonly why: readonly string[];
  /** A video played whole under its own movement, its reps counted by eye: what each phone counts. */
  readonly counts?: { readonly eye: number; readonly android: number; readonly iphone: number };
}

/** phoneCounts.ts names its two runs the laptop and the phone; here they are Android and the iPhone. */
export const inOurWords = (why: string): string =>
  why
    .replaceAll("on the laptop", "on Android")
    .replaceAll("on the phone", "on the iPhone")
    .replaceAll("the laptop", "Android")
    .replaceAll("the phone", "the iPhone");

/** A video as the engine is given it: the same frames object every time, so a video is measured once for all movements.
 *  Android's by its label and the part played; the iPhone's by the very reading it was made from and the part played. */
const androidVideos = new Map<string, Video>();
const iphoneVideos = new WeakMap<IphoneReading, Map<string, Video>>();
function videoOf(kept: Map<string, Video>, key: string, frames: () => readonly MovementFrame[]): Video {
  const known = kept.get(key);
  if (known !== undefined) return known;
  const video: Video = { label: key, frames: frames(), sets: false, why: "judged, never setting a number" };
  kept.set(key, video);
  return video;
}
function iphoneVideosOf(reading: IphoneReading): Map<string, Video> {
  const known = iphoneVideos.get(reading);
  if (known !== undefined) return known;
  const made = new Map<string, Video>();
  iphoneVideos.set(reading, made);
  return made;
}

const labelOfEntry = (entry: MovementVideo): string => entry.file.split("/").pop() ?? entry.file;

/** A proof video's two readings as the engine is given them, or why the iPhone has none. */
function videosOf(entry: MovementVideo, readings: Readings): { label: string; android: Video; iphone: Video } | { label: string; why: string } {
  const label = labelOfEntry(entry);
  const reading = readings.iphone.get(label);
  if (reading === undefined) return { label, why: readings.refused.get(label) ?? "the iPhone has no reading of it" };
  const cut = JSON.stringify(entry.cut ?? null);
  const android = videoOf(androidVideos, `${label} ${cut}`, () => framesOf(entry, keptFrames(androidFile(label))));
  const iphone = videoOf(iphoneVideosOf(reading), cut, () => framesOf(entry, reading.frames));
  return { label, android, iphone };
}

/** One proof video under one movement (and an exercise's mistakes, when one is given): Android's run against the iPhone's. */
export function judge(unit: string, movement: Movement, entry: MovementVideo, readings: Readings, exercise: ExerciseCamera | null): Row {
  const both = videosOf(entry, readings);
  const shown = labelOf(entry, both.label);
  if ("why" in both) return { unit, label: shown, verdict: "no reading", why: [both.why] };
  const a = runMovement(movement, both.android, exercise);
  const b = runMovement(movement, both.iphone, exercise);
  const why = differences(a, b, exercise).map(inOurWords);
  const eye = exercise === null && entry.movement === movement.name ? entry.reps : null;
  return { unit, label: shown, verdict: why.length === 0 ? "same" : "differs", why, ...(eye === null ? {} : { counts: { eye, android: a.count, iphone: b.count } }) };
}

/** One proof video timed by a hold: the same when the two clocks lie within `HOLD_ROOM`, as a person would see it, the
 *  very rule Android's reading passed against the laptop's (holdCheck.ts phoneHoldTable). */
export function judgeHold(unit: string, hold: HoldMovement, entry: MovementVideo, readings: Readings): Row {
  const both = videosOf(entry, readings);
  const shown = labelOf(entry, both.label);
  if ("why" in both) return { unit, label: shown, verdict: "no reading", why: [both.why] };
  const a = runHold(hold, both.android).heldMs;
  const b = runHold(hold, both.iphone).heldMs;
  const same = Math.abs(a - b) <= HOLD_ROOM;
  return { unit, label: shown, verdict: same ? "same" : "differs", why: same ? [] : [`Android's clock shows ${(a / 1000).toFixed(1)} s, the iPhone's ${(b / 1000).toFixed(1)} s`] };
}

/** Every proof video under a movement, or under an exercise's movement with its mistakes. */
export function rowsOf(unit: Unit, readings: Readings): Row[] {
  if (unit.kind === "points") return [];
  if (unit.kind === "hold") {
    const hold = readMovementFile(unit.name);
    if (hold.counting !== "hold") throw new Error(`${unit.name} is not a hold.`);
    return MOVEMENT_VIDEOS.map((e) => judgeHold(unitName(unit), hold, forMovement(e, unit.name), readings));
  }
  const exercise = unit.kind === "exercise" ? readExercise(unit.id) : null;
  const movement = readMovement(unit.kind === "movement" ? unit.name : (exercise?.movement ?? ""));
  // A movement is judged on every video (every other movement's must say nothing on it too); an exercise on its own
  // movement's videos, where its mistakes are marked.
  const entries = MOVEMENT_VIDEOS.filter((e) => unit.kind === "movement" || e.movement === movement.name).map((e) => forMovement(e, movement.name));
  return entries.map((e) => judge(unitName(unit), movement, e, readings, exercise));
}

// ── Points ──────────────────────────────────────────────────────────────────────────
export interface Gap {
  readonly median: number;
  readonly p95: number;
}
export interface PointsRow {
  readonly label: string;
  readonly frames: number;
  /** The iPhone's big joints from Android's, and Android's from the laptop's, on the picture in the body's trunks. */
  readonly iphoneAndroid: Gap | null;
  readonly androidLaptop: Gap;
  /** The first frame alone, before the model follows anybody: the two libraries on one picture, nothing carried. */
  readonly firstFrame: number | null;
  readonly detectMs: number | null;
}

const gapOf = (a: readonly MovementFrame[], b: readonly MovementFrame[]): Gap => {
  const flat = compareFrames(a, b).points.flat;
  return { median: flat.median, p95: flat.p95 };
};

export function pointsRows(labels: readonly string[], readings: Readings): PointsRow[] {
  return labels.map((label) => {
    const android = keptFrames(androidFile(label));
    const reading = readings.iphone.get(label);
    const first = reading === undefined ? null : gapOf(android.slice(0, 1), reading.frames.slice(0, 1)).median;
    return {
      label,
      frames: android.length,
      iphoneAndroid: reading === undefined ? null : gapOf(android, reading.frames),
      // The laptop's reading is read for this alone and let go: only Android's are kept, for every movement.
      androidLaptop: gapOf(readKept(new Uint8Array(readFileSync(join(TEST, `${laptopFile(label)}.bodypoints`)))).frames, android),
      firstFrame: first === null || Number.isNaN(first) ? null : first,
      detectMs: reading?.detectMs ?? null,
    };
  });
}

/** The points rule: the middle video's 95-in-100 gap, the iPhone's from Android's against Android's from the laptop's. */
export function pointsRule(rows: readonly PointsRow[]): { iphone: number; android: number; holds: boolean } {
  const iphone = middle(rows.flatMap((r) => (r.iphoneAndroid === null || Number.isNaN(r.iphoneAndroid.p95) ? [] : [r.iphoneAndroid.p95])));
  const android = middle(rows.flatMap((r) => (Number.isNaN(r.androidLaptop.p95) ? [] : [r.androidLaptop.p95])));
  return { iphone, android, holds: Number.isFinite(iphone) && Number.isFinite(android) && iphone <= android };
}

// ── One machine's verdict, and the whole proof ──────────────────────────────────────
/** What a Mac's note says of each video it read (scripts/iphoneVideos.mjs). */
export interface MacNote {
  readonly label: string;
  readonly pictures?: "android" | "other";
  readonly frames?: number;
  readonly msAPicture?: number;
  readonly why?: string;
}

/** Every Mac's notes, from the readings' folder (part-<k>.json). */
export function macNotes(folder: string): MacNote[] {
  return readdirSync(folder)
    .filter((f) => /^part-\d+\.json$/.test(f))
    .sort()
    .flatMap((f) => {
      const note: unknown = JSON.parse(readFileSync(join(folder, f), "utf8"));
      const list = isRecord(note) ? note["videos"] : undefined;
      return Array.isArray(list) ? list.filter((v): v is MacNote => isRecord(v) && typeof v["label"] === "string") : [];
    });
}

export interface PartVerdict {
  readonly part: number;
  readonly parts: number;
  readonly units: readonly string[];
  readonly rows: readonly Row[];
  readonly points: readonly PointsRow[];
  /** The Macs' notes, carried by the part that judges the points. */
  readonly notes: readonly MacNote[];
}

export function judgePart(folder: string, part: number, parts: number): PartVerdict {
  const units = partOf(allUnits(), part, parts);
  const labels = keptLabels();
  const readings = readReadings(folder, labels);
  const rows = units.flatMap((u) => rowsOf(u, readings));
  const judgesPoints = units.some((u) => u.kind === "points");
  return { part, parts, units: units.map(unitName), rows, points: judgesPoints ? pointsRows(labels, readings) : [], notes: judgesPoints ? macNotes(folder) : [] };
}

export interface Proof {
  readonly library: string;
  readonly run: string | null;
  readonly commit: string | null;
  readonly videos: number;
  /** Videos the Mac read from Android's own pictures, from other pictures, and not at all (with why). */
  readonly androidPictures: number;
  readonly otherPictures: readonly string[];
  readonly notRead: readonly string[];
  readonly told: { readonly judged: number; readonly same: number; readonly differs: readonly string[]; readonly noReading: number };
  /** The videos played whole under their own movement with reps counted by eye: how many each phone counts as the eye does. */
  readonly eye: { readonly videos: number; readonly android: number; readonly iphone: number };
  readonly points: { readonly iphone: number; readonly android: number; readonly holds: boolean; readonly firstFrame: number };
  readonly msAPicture: number;
  readonly units: number;
}

/** The parts' verdicts and the Macs' notes as one proof; throws when a unit is judged twice or not at all. */
export function wholeProof(parts: readonly PartVerdict[], env: { run?: string | undefined; commit?: string | undefined } = {}): Proof {
  const judged = parts.flatMap((p) => p.units);
  const expected = allUnits().map(unitName);
  if (judged.length !== expected.length || expected.some((u) => !judged.includes(u))) {
    throw new Error(`The parts judged ${String(judged.length)} units, not the ${String(expected.length)} there are.`);
  }
  const labels = keptLabels();
  const notes = parts.flatMap((p) => p.notes);
  const noteOf = new Map(notes.map((n) => [n.label, n]));
  const rows = parts.flatMap((p) => p.rows);
  const points = parts.flatMap((p) => p.points);
  const rule = pointsRule(points);
  return {
    library: IPHONE_LIBRARY,
    run: env.run ?? null,
    commit: env.commit ?? null,
    videos: labels.length,
    androidPictures: labels.filter((l) => noteOf.get(l)?.pictures === "android" && noteOf.get(l)?.why === undefined).length,
    otherPictures: labels.filter((l) => noteOf.get(l)?.pictures === "other"),
    notRead: labels.filter((l) => noteOf.get(l) === undefined || noteOf.get(l)?.why !== undefined).map((l) => `${l}: ${noteOf.get(l)?.why ?? "no Mac read it"}`),
    told: {
      judged: rows.length,
      same: rows.filter((r) => r.verdict === "same").length,
      differs: rows.filter((r) => r.verdict === "differs").map((r) => `${r.unit}, ${r.label}: ${r.why.join("; ")}`),
      noReading: rows.filter((r) => r.verdict === "no reading").length,
    },
    eye: {
      videos: rows.filter((r) => r.counts !== undefined).length,
      android: rows.filter((r) => r.counts !== undefined && r.counts.android === r.counts.eye).length,
      iphone: rows.filter((r) => r.counts !== undefined && r.counts.iphone === r.counts.eye).length,
    },
    points: { ...rule, firstFrame: middle(points.flatMap((r) => (r.firstFrame === null ? [] : [r.firstFrame]))) },
    msAPicture: middle(notes.flatMap((n) => (n.msAPicture === undefined ? [] : [n.msAPicture]))),
    units: judged.length,
  };
}

/** The judgings Kd accepted as told apart, word for word: the kept proof's. */
export function acceptedDifferences(): string[] {
  const kept: unknown = JSON.parse(readFileSync(KEPT_PROOF, "utf8"));
  const told = isRecord(kept) ? kept["told"] : undefined;
  const differs = isRecord(told) ? told["differs"] : undefined;
  return Array.isArray(differs) ? differs.filter((d): d is string => typeof d === "string") : [];
}

/** Why the proof does not hold, each in a line; empty when it does. `accepted`: the judgings Kd accepted as told apart. */
export function proofFaults(proof: Proof, accepted: readonly string[] = acceptedDifferences()): string[] {
  const faults: string[] = [];
  if (proof.library !== IPHONE_LIBRARY) faults.push(`It was read with ${proof.library}, not ${IPHONE_LIBRARY}: read the videos again.`);
  if (proof.notRead.length > 0) faults.push(`${String(proof.notRead.length)} videos were not read: ${proof.notRead.join("; ")}.`);
  if (proof.otherPictures.length > 0) faults.push(`${String(proof.otherPictures.length)} videos were read from other pictures than Android's: ${proof.otherPictures.join(", ")}.`);
  if (proof.told.noReading > 0) faults.push(`${String(proof.told.noReading)} judgings had no iPhone reading.`);
  // Kd, 2026-12-15, shown the first clean reading's 21 videos told apart by name (on another exercise's video the iPhone
  // the worse on 3 and the better on 4; on the person's own, against the eye, right on 5 where Android was wrong and
  // wrong on 3 where Android was right; the eye's count Android 194, the iPhone 196 of 208): "accept". Only those
  // judgings, word for word, may be told apart; and the iPhone must count as the eye does at least as often as Android.
  const fresh = proof.told.differs.filter((d) => !accepted.includes(d));
  if (fresh.length > 0) {
    faults.push(`The iPhone tells a person something else than Android in ${String(fresh.length)} judgings Kd has not seen: ${fresh.join(" | ")}.`);
  }
  if (proof.eye.videos === 0 || proof.eye.iphone < proof.eye.android) {
    faults.push(`The iPhone counts as the eye does on ${String(proof.eye.iphone)} of ${String(proof.eye.videos)} videos, fewer than Android's ${String(proof.eye.android)}.`);
  }
  if (!proof.points.holds) {
    faults.push(`In the middle video 95 in 100 of the iPhone's big joints lie ${proof.points.iphone.toFixed(4)} of a trunk from Android's, more than Android's own ${proof.points.android.toFixed(4)} from the laptop's.`);
  }
  return faults;
}
