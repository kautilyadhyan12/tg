// The form judge (spec Part 2 §12.2 stage 6, §12.1): runs only inside a counted rep, on the mistakes the exercise names
// (its camera file, §12.3), and marks each one made, fine, or not seen from where the phone stands. It reads only the
// picture: a part the picture does not show, or shows too little of, decides nothing, and a 3D reading alone never gives
// advice (advice is strict, §12.1: the 3D points' own angles lie up to 26 degrees from the picture's in 5 frames of 100,
// 50c-iii). It never names an exercise or a mistake: each is data.
//
// One rep's frames are the matcher's own (from the rep's start to where it came back up), with how far down each was;
// the bottom is the matcher's (the frames within a tenth of the deepest), so a mistake and the count read the same rep.
//
// A body turned from the phone shows a part shorter than it is, so the picture reads a mistake as smaller than it may
// be: a lean forward, read side on, shows only as much as the body's own forward line lies across the picture; a width,
// read facing the phone, only as much as its line from left to right does (the hips' share, "hips apart"). So a rep is
// "fine" only when even the largest the mistake could truly be, at that turn, stays inside its line; otherwise it is
// unseen. And it is "made" only when the truth is past the line at any turn: for a lean or a closing gap the truth lies
// further past than the picture, but feet that only look too narrow may be a wide stance seen turned (`madeAtAnyTurn`).
import type { CheckedMistake, ExerciseCamera, MistakeRead, Movement } from "@app/shared/movement";
import { MEASURE_LIST, type MeasureName, type MeasuredBody } from "../body/measures.js";

/** What the judge found of one mistake in one counted rep: made (the reading went past the mistake's line), fine, or
 *  unseen (the picture did not show it well enough from where the phone stands: "the camera cannot see this from
 *  here", for that rep). */
export type FormStatus = "made" | "fine" | "unseen";

export interface FormCheck {
  /** The mistake's id, its camera file's own. */
  readonly mistake: string;
  /** Its reading in this rep, in its measure's unit; null when the picture did not give it. A rep unseen at the body's
   *  turn keeps its reading, so a reading is never taken to mean the mistake was seen: `status` says that. */
  readonly reading: number | null;
  readonly status: FormStatus;
}

/** A frame of a rep as the judge reads it: its time, how far down it was (null when the drive was not seen), each
 *  checked mistake's reading in it (null where the picture does not give it), and how much of the body's own line from
 *  left to right, its hips, the picture shows (`turnOf`; null when not seen). */
export interface FormFrame {
  readonly t: number;
  readonly drop: number | null;
  readonly form: readonly (number | null)[];
  readonly turn: number | null;
}

/** The share of the frames a reading reads in which the picture must give it: below half, the camera saw it too little
 *  of the time to say anything (a part seen for a frame or two of the bottom is the model's guess). */
export const FORM_SEEN = 0.5;

/** Over the whole rep, a reading must be seen for at least this long, ms: from the front the bottom of a squat is never
 *  read for the knees' width (the thighs point at the phone), so a share of the rep's frames would turn on how long the
 *  person stayed down; 0.3 s is the matcher's own moment after a rep less its jump allowance, three frames at 8 a
 *  second, more than a part's flicker. */
export const FORM_SEEN_FOR = 300;

/** Side on: the body's own line from left to right, its hips, shows at most this share of itself on the picture.
 *  Measured at the bottom of the 23 squat sets (2026-11-22), where a mistake is read: side on they show 0.14 to 0.53 of
 *  it, from the front 0.61 to 1.00, half turned 0.19 to 0.93; the line lies between the two, turned about 55 degrees
 *  from the phone. */
export const SIDE_ON = 0.57;

/** The way up a mistake reads ends once the drive is back this share of the deepest. */
export const OUT_OF_BOTTOM = 0.5;

const KNOWN: ReadonlySet<string> = new Set(MEASURE_LIST.map((m) => m.name));

function isMeasure(name: string): name is MeasureName {
  return KNOWN.has(name);
}

function namesOf(read: MistakeRead): string[] {
  return read.kind === "value" ? read.measures : [...read.from, ...read.less];
}

/** The checked mistakes of an exercise, in its file's order. */
export function checkedOf(exercise: ExerciseCamera | null): CheckedMistake[] {
  return exercise === null ? [] : exercise.mistakes.flatMap((m) => (m.camera === "checked" ? [m] : []));
}

const UNIT: ReadonlyMap<string, string> = new Map(MEASURE_LIST.map((m) => [m.name, m.unit]));
/** A lean, from upright or from hanging: what a mistake read side on reads. */
const isLean = (name: string): boolean => UNIT.get(name) === "degrees" && name.endsWith(" lean");
/** A width across the body: what a mistake read facing the phone reads. */
const isWidth = (name: string): boolean => UNIT.get(name) === "trunks" && name.endsWith(" apart");
/** The arms' own leans, read facing the phone only as one against the other (54p, a reverse fly): the forearm against its own upper arm,
 *  both held out to the sides, across the picture. Never an arm's lean alone, which one reaching for the phone shows wrongly. */
const ARM_LEANS: ReadonlySet<string> = new Set(["upper arms lean", "left upper arm lean", "right upper arm lean", "forearms lean", "left forearm lean", "right forearm lean"]);
const isArmFold = (read: MistakeRead): boolean => read.kind === "gap" && namesOf(read).every((n) => ARM_LEANS.has(n));

/** Why a checked mistake may not name this rule as the one that refuses it past its line (`refused`), or null: the rule
 *  must be one of the movement's "match" rules, read where the mistake is read, the same measures read the same way (as
 *  they are, the mistake taken against nothing: the squat's chest past "chest up"; or as a change from where the person
 *  stood ready, the mistake taken against standing: the curl's upper arm past "upper arm stays", 54m-i-b), and its line
 *  further out the same way, so that a rep past the rule is past the mistake too. */
function refusedWrong(m: CheckedMistake, movement: Movement): string | null {
  const named = m.refused?.rule;
  if (named === undefined) return null;
  const rule = movement.rules.find((r) => r.name === named);
  if (rule === undefined) return `"${m.id}" is refused by the rule "${named}", which ${movement.name} does not have`;
  const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((x) => b.includes(x));
  const measures = m.read.kind === "value" && (rule.read.kind === "value" || rule.read.kind === "change") && same(rule.read.measures, m.read.measures);
  const reads = measures && ((rule.read.kind === "value" && m.against === "nothing") || (rule.read.kind === "change" && m.against === "standing"));
  const further =
    (m.atMost !== undefined && rule.atMost !== undefined && rule.atMost >= m.atMost) || (m.atLeast !== undefined && rule.atLeast !== undefined && rule.atLeast <= m.atLeast);
  if (rule.role !== "match" || rule.at !== m.at || !reads || !further) {
    return `"${m.id}" is refused by "${named}", which must be a match rule read as the mistake is read, its line further out`;
  }
  return null;
}

/** Refuses an exercise the engine cannot read rightly: on another movement, naming a measure the engine does not have,
 *  leaving a mistake to a rule the movement does not have, reading from a side what that side does not shorten as the
 *  judge allows for (side on, leans only, as they are, against the bottom or, since 54m-i-b, against standing; facing the
 *  phone, widths, and since 54p the forearm against its own upper arm), or naming as a mistake's refusing rule one that does not read it (`refusedWrong`); two mistakes
 *  refused by one rule. */
export function checkExercise(exercise: ExerciseCamera, movement: Movement): void {
  if (exercise.movement !== movement.name) throw new Error(`${exercise.id} uses the movement ${exercise.movement}, not ${movement.name}.`);
  const refusing = checkedOf(exercise).flatMap((m) => (m.refused === undefined ? [] : [m.refused.rule]));
  const twice = refusing.filter((r, k) => refusing.indexOf(r) !== k).map((r) => `two mistakes are refused by "${r}"`);
  const wrong = exercise.mistakes.flatMap((m) => {
    if (m.camera === "checked") {
      const names = namesOf(m.read);
      const unknown = names.filter((n) => !KNOWN.has(n)).map((n) => `"${m.id}" reads ${n}, which the engine does not have`);
      if (unknown.length > 0) return unknown;
      if (m.view === "side" && !names.every(isLean)) return [`"${m.id}" is read side on, which takes leans only`];
      if (m.view === "front" && !names.every(isWidth) && !isArmFold(m.read)) return [`"${m.id}" is read facing the phone, which takes widths, or the forearm against its upper arm`];
      const refused = refusedWrong(m, movement);
      return refused === null ? [] : [refused];
    }
    if (m.camera === "counting" && !movement.rules.some((r) => r.name === m.rule)) return [`"${m.id}" is left to the rule "${m.rule}", which ${movement.name} does not have`];
    return [];
  });
  wrong.push(...twice);
  if (wrong.length > 0) throw new Error(`${exercise.id}: ${wrong.join("; ")}.`);
}

function mean(values: readonly (number | null)[]): number | null {
  const seen = values.filter((v): v is number => v !== null);
  return seen.length === 0 ? null : seen.reduce((a, b) => a + b, 0) / seen.length;
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? (s[mid] ?? null) : ((s[mid - 1] ?? 0) + (s[mid] ?? 0)) / 2;
}

/** How much of the body's own line from left to right, its hips, the picture shows this frame: about 1 facing the phone,
 *  near 0 side on; null when not seen. */
export function turnOf(measured: MeasuredBody): number | null {
  return measured.readings.get("hips apart")?.shown ?? null;
}

/** Whether the body stands side on to the phone this frame (`SIDE_ON`); false when its hips are not seen. */
export function sideOn(measured: MeasuredBody): boolean {
  const shown = turnOf(measured);
  return shown !== null && shown <= SIDE_ON;
}

/** The largest a reading could truly be at this turn: side on, a lean whose forward line the picture shows √(1 − turn²)
 *  of (90 degrees when it shows none); facing the phone, a width shown `turn` of itself. Null when the turn is not
 *  known, or shows nothing of a width. */
function trueMost(view: CheckedMistake["view"], value: number, turn: number | null): number | null {
  if (turn === null) return null;
  if (view === "front") return turn > 0 ? value / Math.min(1, turn) : null;
  const shows = Math.sqrt(Math.max(0, 1 - Math.min(1, turn) ** 2));
  if (value >= 90 || value <= 0) return value;
  return shows > 0 ? (Math.atan(Math.tan((value * Math.PI) / 180) / shows) * 180) / Math.PI : 90;
}

/** One frame's reading of a mistake, on the picture only; null where the picture does not give it, or does not show
 *  it from where the phone stands (`view`). */
export function mistakeReading(mistake: CheckedMistake, measured: MeasuredBody): number | null {
  if (mistake.view === "side" && !sideOn(measured)) return null;
  const read: MistakeRead = mistake.read;
  const flat = (name: string): number | null => (isMeasure(name) ? (measured.readings.get(name)?.flat ?? null) : null);
  if (read.kind === "value") return mean(read.measures.map(flat));
  return mean(
    read.from.map((a, k) => {
      const x = flat(a);
      const b = read.less[k];
      const y = b === undefined ? null : flat(b);
      return x === null || y === null ? null : x - y;
    }),
  );
}

/** Whether readings at these times leave a break longer than `longest` anywhere from `from` to `to`. */
function breaks(times: readonly number[], from: number, to: number, longest: number): boolean {
  const marks = [from, ...times, to];
  return marks.slice(1).some((t, k) => t - (marks[k] ?? t) > longest);
}

/** How long a mistake was seen in these frames, ms: each frame that gives it counts until the next frame, never longer
 *  than a break may be. */
function seenFor(frames: readonly FormFrame[], k: number, longest: number): number {
  return frames.slice(0, -1).reduce((sum, f, i) => ((f.form[k] ?? null) === null ? sum : sum + Math.min(longest, (frames[i + 1]?.t ?? f.t) - f.t)), 0);
}

/** The readings of a mistake in these frames, where the picture gives it, with their times and the body's turn. */
function seenIn(frames: readonly FormFrame[], k: number): { t: number; v: number; turn: number | null }[] {
  return frames.flatMap((f) => {
    const v = f.form[k] ?? null;
    return v === null ? [] : [{ t: f.t, v, turn: f.turn }];
  });
}

/** One frame between two reps, as a mistake read at the top reads it: the drive, signed so that the top is its highest,
 *  each mistake's reading (null where it is not read at the top, or not seen) and how far from side on the body stood. */
export interface TopFrame {
  readonly t: number;
  readonly drive: number | null;
  readonly form: readonly (number | null)[];
  readonly turn: number | null;
}

/**
 * A mistake read at the top (`at` "top", 54l-ii): over the frames in the start position from where the rep before came back
 * up, or the set began (then only near where the person stood ready, the matcher's `topOf`), to where this rep began, those whose drive lies within `band` of its highest there, the middle of the mistake's readings,
 * at the middle of their turns, seen in at least `FORM_SEEN` of them; null when unseen. The top passed through is read as
 * well as one held still, and it is this rep's own top: never the standing the matcher remembers, which a lean back past a
 * straight line, once taken as the highest, held for every later rep (54l-ii's review, H1).
 */
export function topReading(frames: readonly TopFrame[], k: number, band: number): { reading: number; turn: number | null } | null {
  const driven = frames.flatMap((f) => (f.drive === null ? [] : [{ ...f, drive: f.drive }]));
  if (driven.length === 0) return null;
  const top = Math.max(...driven.map((f) => f.drive));
  const near = driven.filter((f) => f.drive >= top - band);
  const seen = near.flatMap((f) => {
    const v = f.form[k] ?? null;
    return v === null ? [] : [{ v, turn: f.turn }];
  });
  const reading = median(seen.map((x) => x.v));
  if (reading === null || seen.length < FORM_SEEN * near.length) return null;
  const turns = seen.flatMap((x) => (x.turn === null ? [] : [x.turn]));
  return { reading, turn: turns.length === seen.length ? median(turns) : null };
}

/**
 * One mistake in one counted rep. `frames` are the rep's, from its start to where it came back up; `k` the mistake's
 * place in each frame's `form`; `standing` its reading while the person stood ready before the rep (for a mistake taken
 * against standing); `band` the share of the deepest that is the bottom; `longest` the longest break in a reading that
 * decides nothing (the matcher's own). At the bottom and on the way up a reading must be seen in at least `FORM_SEEN` of
 * the frames it reads:
 *   - at the bottom: the middle of its readings in the bottom's frames, at the middle of their turns;
 *   - on the way up, against the bottom: from the deepest frame until the drive is back half way up (`OUT_OF_BOTTOM`),
 *     where hips that rise before the chest show (higher up, a person straightens and settles), the most its reading
 *     went past its reading at the bottom (the least, for a mistake with a lower line), never broken off for longer than
 *     a break;
 *   - over the rep: seen for at least `FORM_SEEN_FOR`, its furthest wherever the picture gives it (from the front, the
 *     bottom of a squat points the thighs at the phone and the picture shows too little of them to read the knees' width
 *     there; on the way down and up it shows them);
 *   - at the top: `standing` is then the rep's own top (`topReading`), at its own turn (`standingTurn`): a rep's frames
 *     end as soon as it is back up, before a hip extension leans back past a straight line there (54l-ii).
 * A lean read side on against standing (54m-i-b: the curl's upper arm, from where it hung) is a change of two leans, each
 * shown short of itself at its own turn: `standingTurn` is then the standing's.
 * Made when the reading passes the line, and passes it at whatever turn the body stood; fine only when the largest it
 * could truly be at the body's turn (`trueMost`) does not; otherwise unseen.
 */
export function formOf(mistake: CheckedMistake, k: number, frames: readonly FormFrame[], standing: number | null, band: number, longest: number, standingTurn: number | null = null): FormCheck {
  const read = readingIn(mistake, k, frames, standing, band, longest, standingTurn);
  const past = (v: number): boolean => (mistake.atLeast !== undefined && v < mistake.atLeast) || (mistake.atMost !== undefined && v > mistake.atMost);
  if (read === null) return { mistake: mistake.id, reading: null, status: "unseen" };
  // A change of two leans: past only when even its least true size is, and also its furthest (a line it must reach).
  const made =
    read.least === undefined
      ? past(read.reading) && madeAtAnyTurn(mistake, read.reading, read.could)
      : read.least !== null && past(read.least) && read.could !== null && past(read.could);
  if (made) return { mistake: mistake.id, reading: read.reading, status: "made" };
  if (past(read.reading) || read.least === null || (read.least !== undefined && past(read.least))) return { mistake: mistake.id, reading: read.reading, status: "unseen" };
  if (read.could === null || past(read.could)) return { mistake: mistake.id, reading: read.reading, status: "unseen" };
  return { mistake: mistake.id, reading: read.reading, status: "fine" };
}

/** Whether a reading past its line is past it whatever the body's turn: the truth lies from the reading out to the
 *  furthest it could be at that turn (`trueMost`: further from nothing, the same way), so both must be past. Where the
 *  turn is not known, only a reading whose truth, further from nothing, can only go further past: a lean past "at most"
 *  (a turned body shows less of a lean), a gap that closed past a line below nothing (knees caving in). A width past an
 *  "at least" line above nothing (feet too narrow) is never made by a turned body that only shows it narrower. */
function madeAtAnyTurn(mistake: CheckedMistake, reading: number, could: number | null): boolean {
  const past = (v: number): boolean => (mistake.atLeast !== undefined && v < mistake.atLeast) || (mistake.atMost !== undefined && v > mistake.atMost);
  if (could !== null) return past(could);
  return mistake.atMost !== undefined ? reading >= 0 : reading <= 0;
}

/** A mistake's reading in a rep; the furthest it could truly be at the body's turn (`could`, null when the turn is not
 *  known); and, for a change of two leans read side on (`least`), the least it could truly be (null when the standing's
 *  turn is not known). Null when unseen. */
interface Read {
  readonly reading: number;
  readonly could: number | null;
  readonly least?: number | null;
}

function readingIn(mistake: CheckedMistake, k: number, frames: readonly FormFrame[], standing: number | null, band: number, longest: number, standingTurn: number | null): Read | null {
  const furthest = (values: readonly number[]): number => (mistake.atLeast !== undefined ? Math.min(...values) : Math.max(...values));
  const most = (values: readonly (number | null)[]): number | null => (values.some((v) => v === null) ? null : furthest(values.flatMap((v) => (v === null ? [] : [v]))));
  if (mistake.at === "top") return standing === null ? null : { reading: standing, could: trueMost(mistake.view, standing, standingTurn) };
  const against = mistake.against === "standing" ? standing : 0;
  // Side on against standing, a change of two leans: the picture shows each short of itself (`trueMost`), so the truth
  // lies from each reading less the furthest the standing could be (`least`) out to the furthest each reading could be
  // less the standing as read (`could`).
  const change = mistake.view === "side" && mistake.against === "standing" && standing !== null;
  const standingMost = change ? trueMost(mistake.view, standing, standingTurn) : null;
  const ofChange = (seen: readonly { v: number; turn: number | null }[], s: number): Read => ({
    reading: furthest(seen.map((x) => x.v - s)),
    could: most(
      seen.map((x) => {
        const v = trueMost(mistake.view, x.v, x.turn);
        return v === null ? null : v - s;
      }),
    ),
    least: standingMost === null ? null : furthest(seen.map((x) => x.v - standingMost)),
  });
  if (mistake.at === "rep") {
    const seen = seenIn(frames, k);
    if (against === null || seen.length === 0 || seenFor(frames, k, longest) < FORM_SEEN_FOR) return null;
    if (change) return ofChange(seen, against);
    return { reading: furthest(seen.map((s) => s.v - against)), could: most(seen.map((s) => trueMost(mistake.view, s.v - against, s.turn))) };
  }
  const deepest = Math.max(...frames.map((f) => f.drop ?? Number.NEGATIVE_INFINITY));
  if (!Number.isFinite(deepest)) return null;
  const bottom = frames.filter((f) => f.drop !== null && f.drop >= deepest * (1 - band));
  const seenAtBottom = seenIn(bottom, k);
  const atBottom = median(seenAtBottom.map((s) => s.v));
  if (atBottom === null || seenAtBottom.length < FORM_SEEN * bottom.length) return null;
  const turns = seenAtBottom.flatMap((s) => (s.turn === null ? [] : [s.turn]));
  const turn = turns.length === seenAtBottom.length ? median(turns) : null;
  if (mistake.at === "bottom" && change && against !== null) return ofChange([{ v: atBottom, turn }], against);
  if (mistake.at === "bottom") return against === null ? null : { reading: atBottom - against, could: trueMost(mistake.view, atBottom - against, turn) };
  const rest = frames.slice(frames.findIndex((f) => f.drop === deepest));
  const half = rest.findIndex((f) => f.drop !== null && f.drop < OUT_OF_BOTTOM * deepest);
  const up = half < 0 ? rest : rest.slice(0, half);
  const seen = seenIn(up, k);
  const first = up[0];
  const last = up[up.length - 1];
  if (first === undefined || last === undefined || seen.length === 0 || seen.length < FORM_SEEN * up.length) return null;
  if (breaks(seen.map((s) => s.t), first.t, last.t, longest)) return null;
  // The bottom is under-read too, so its own reading is the safe one to take the way up's truest reading from.
  const could = most(
    seen.map((s) => {
      const v = trueMost(mistake.view, s.v, s.turn);
      return v === null ? null : v - atBottom;
    }),
  );
  return { reading: furthest(seen.map((s) => s.v - atBottom)), could };
}
