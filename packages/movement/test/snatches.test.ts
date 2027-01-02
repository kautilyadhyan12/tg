// The snatches (ROADMAP 54t-iii; spec Part 2 §12.5 "As built, the snatches"): Kd's Barbell Power Snatch folder, one movement (the
// weight lifted from the thighs or the floor to straight arms overhead in one lift, the hips dropping under it), his Barbell Squat
// Snatch and Dumbbell Squat Snatch folders, another (the same caught in a full squat, each arm read by itself), and his Barbell
// Snatch Balance folder, a third (begun with the bar on the upper back, caught overhead at the bottom of a full squat). The worst
// thing: a proper snatch not counted, or wrongly told to change its form; or a snatch counted as another lift, as the clean and
// jerk counted three of his four squat snatch videos until this job. The real videos first; then the reading the job added.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KP, movementSchema, type ExerciseCamera, type Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { forMovement } from "../scripts/movementVideos.js";
import { FLOOR_LENS, onTheFloor } from "../scripts/replays.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const SNATCH = readMovement("snatch");
const SQUAT_SNATCH = readMovement("squat-snatch");
const BALANCE = readMovement("snatch-balance");
const CLEAN_AND_JERK = readMovement("clean-and-jerk");
const VIDEOS = proofVideos();
/** Each exercise, its movement and the sets of its own folder, by their labels in the proof. */
const FILES = {
  barbell_power_snatch: [SNATCH, /^snatch_power_barbell_/],
  barbell_squat_snatch: [SQUAT_SNATCH, /^snatch_squat_barbell_/],
  dumbbell_squat_snatch: [SQUAT_SNATCH, /^snatch_squat_dumbbell_/],
  barbell_snatch_balance: [BALANCE, /^snatch_balance_barbell_/],
} as const;

const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judgedOf = (movement: Movement) => VIDEOS.filter((v) => v.entry.movement === movement.name && v.entry.reps !== null);
const sum = (vs: readonly { entry: { reps: number | null; person: string } }[]): [number, number, number] => [vs.length, new Set(vs.map((v) => v.entry.person)).size, vs.reduce((n, v) => n + (v.entry.reps ?? 0), 0)];

describe("the worst thing: a proper snatch or snatch balance is never miscounted, nor wrongly told to change its form", () => {
  it("every set Kd's four folders hold is tried: 2 power snatch sets of 2 people, 4 snatches; 7 squat snatch sets of 6, 10; 4 snatch balance sets of 3, 5", () => {
    expect([sum(judgedOf(SNATCH)), sum(judgedOf(SQUAT_SNATCH)), sum(judgedOf(BALANCE))]).toEqual([
      [2, 2, 4],
      [7, 6, 10],
      [4, 3, 5],
    ]);
    // Reported, never judged: two women holding the dumbbell in the hand away from the phone, the arm hidden behind the body.
    expect(VIDEOS.filter((v) => v.entry.movement === SQUAT_SNATCH.name && v.entry.reps === null).map((v) => v.video.label)).toEqual(["snatch_squat_dumbbell_2 1.5-10.28 s", "snatch_squat_dumbbell_5"]);
  });

  it.each(Object.entries(FILES))("%s: each of its sets counts every rep counted by eye, nothing marked, and the coach says only the count", (id, [movement, labels]) => {
    const file: ExerciseCamera = readExercise(id, movement);
    const rows = judgedOf(movement)
      .filter((v) => labels.test(v.video.label))
      .map((v) => {
        const run = runMovement(movement, v.video, file);
        return [v.video.label, v.entry.reps, run.count, made(run.reps), saidOf(run.reps, speaking(file, movement)).map((s) => s.words), told(run.reps)];
      });
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows.filter((r) => r[1] !== r[2] || (r[3] as string[]).length > 0 || (r[4] as string[]).length > 0 || (r[5] as string[]).length > 0)).toEqual([]);
  });

  it("the two squat snatches are twins, a bar or one dumbbell: each file counts the other's sets as its own, nothing marked, nothing said", () => {
    for (const [id, other] of [
      ["barbell_squat_snatch", FILES.dumbbell_squat_snatch[1]],
      ["dumbbell_squat_snatch", FILES.barbell_squat_snatch[1]],
    ] as const) {
      const file = readExercise(id, SQUAT_SNATCH);
      const rows = judgedOf(SQUAT_SNATCH)
        .filter((v) => other.test(v.video.label))
        .map((v) => {
          const run = runMovement(SQUAT_SNATCH, v.video, file);
          return [v.video.label, v.entry.reps, run.count, made(run.reps).length + saidOf(run.reps, speaking(file, SQUAT_SNATCH)).length + told(run.reps).length];
        });
      expect(rows.length).toBeGreaterThanOrEqual(3);
      expect(rows.filter((r) => r[1] !== r[2] || r[3] !== 0)).toEqual([]);
    }
  });
});

describe("the worst thing the other way: no snatch is counted by another movement, nor told anything, but the cases written on the videos", () => {
  const mine = VIDEOS.filter((v) => [SNATCH.name, SQUAT_SNATCH.name, BALANCE.name].includes(v.entry.movement ?? ""));
  it("no clean and jerk counts a snatch, the bar never resting on the shoulders: nothing of it is written as known", () => {
    const rows = mine.map((v) => [v, runMovement(CLEAN_AND_JERK, v.video)] as const);
    expect(rows.length).toBe(15);
    expect(rows.filter(([v, run]) => run.count !== 0 || told(run.reps).length > 0 || forMovement(v.entry, CLEAN_AND_JERK.name).open !== undefined).map(([v, run]) => [v.video.label, run.count, told(run.reps)])).toEqual([]);
  });

  /** Every wrong count and every word of another movement on the 15 videos as filmed: the movement, the video, how many it counts and
   *  what it says (round one, T1; measured 2026-12-28). */
  const KNOWN: readonly (readonly [string, string, number, readonly string[]])[] = [
    ["snatch", "snatch_squat_barbell_1 0-9.85 s", 2, []],
    ["snatch", "snatch_squat_barbell_2 0-12.2 s", 1, []],
    ["snatch", "snatch_squat_barbell_3", 2, []],
    ["snatch", "snatch_squat_barbell_4 3.6-7.2 s", 1, []],
    ["snatch", "snatch_squat_dumbbell_1 0.4-3.2 s", 1, []],
    ["snatch", "snatch_squat_dumbbell_3 0-6.2 s", 1, []],
    ["snatch", "snatch_squat_dumbbell_4 0-5.9 s", 1, []],
    ["squat-snatch", "snatch_power_barbell_2", 0, ["Catch it in a full squat to count.", "Catch it in a full squat to count."]],
    ["high-pull", "snatch_squat_dumbbell_5", 1, []],
    ["kettlebell-snatch", "snatch_squat_dumbbell_4 0-5.9 s", 1, []],
    ["swing", "snatch_squat_dumbbell_5", 1, []],
    ["push-press", "snatch_balance_barbell_1 0-7.9 s", 1, []],
    ["push-press", "snatch_balance_barbell_2 1.13-12 s", 1, []],
    ["push-press", "snatch_balance_barbell_3 0-14.5 s", 2, []],
    ["thruster", "snatch_squat_dumbbell_2 1.5-10.28 s", 1, []],
    ["squat", "snatch_power_barbell_1", 1, []],
    ["squat", "snatch_power_barbell_2", 3, []],
    ["squat", "snatch_squat_barbell_1 0-9.85 s", 2, []],
    ["squat", "snatch_squat_barbell_3", 1, []],
    ["squat", "snatch_squat_dumbbell_2 1.5-10.28 s", 4, []],
    ["squat", "snatch_squat_dumbbell_4 0-5.9 s", 1, []],
    ["squat", "snatch_squat_dumbbell_5", 1, []],
    ["squat", "snatch_balance_barbell_1 0-7.9 s", 2, ["Go lower to count."]],
    ["squat", "snatch_balance_barbell_3 0-14.5 s", 0, ["Go lower to count.", "Go lower to count."]],
    ["squat", "snatch_balance_barbell_4 0-13.6 s", 0, ["Go lower to count."]],
    ["calf-raise", "snatch_balance_barbell_4 0-13.6 s", 1, []],
  ];

  it.each(["snatch", "squat-snatch", "snatch-balance", "clean", "high-pull", "kettlebell-snatch", "swing", "deadlift", "good-morning", "curl", "lunge", "push-press", "overhead-press", "front-raise", "thruster", "sots-press", "squat", "squat-jump", "squat-jack", "calf-raise"])(
    "under the %s, as filmed",
    (name) => {
      const movement = readMovement(name);
      const rows = mine.filter((v) => v.entry.movement !== movement.name).map((v) => [v, runMovement(movement, v.video)] as const);
      expect(rows.length).toBeGreaterThanOrEqual(6);
      // Each wrong count and word exactly as here, and every one of them written on its video: a second count on a row, or a new word, is red.
      const seen = rows.filter(([, run]) => run.count !== 0 || told(run.reps).length > 0);
      expect(seen.filter(([v]) => forMovement(v.entry, movement.name).open === undefined && forMovement(v.entry, movement.name).told === undefined).map(([v]) => v.video.label)).toEqual([]);
      expect(seen.map(([v, run]) => [movement.name, v.video.label, run.count, told(run.reps)])).toEqual(KNOWN.filter(([under]) => under === movement.name));
    },
  );
});

// ── How long a position was held on the way to the bottom ("held"), drawn on its own ──────────────────────────────────
interface Body {
  wrists: number;
  shoulders: number;
  forearm: number;
  arm: number;
  elbow: number;
  knees: number;
  hips: number;
}
const ASPECT = 9 / 16;
const STEP = 1000 / 30;
const ramp = (t: number, from: number, to: number): number => (t <= from ? 0 : t >= to ? 1 : (t - from) / (to - from));
const between = (a: number, b: number, k: number): number => a + (b - a) * k;

/** One lift from the hang to overhead: at the hang until 1.5 s; the pull to the shoulders to 1.9 s; the weight resting there for
 *  `rest` ms (none for a snatch); overhead 0.2 s later, the hips dropped by `sink` legs under it (the knees by as much as the legs'
 *  own length gives) and stood up from; held overhead 0.8 s and lowered to the hang. */
const lift =
  (rest: number, sink: number) =>
  (t: number): Body => {
    const up = 1900 + rest;
    const top = up + 200;
    const stood = top + 900;
    const down = stood + 800;
    const lower = ramp(t, down, down + 500);
    const racked = ramp(t, 1500, 1900) * (1 - lower);
    const over = ramp(t, up, top) * (1 - lower);
    const caught = ramp(t, up, top + 200) * (1 - ramp(t, top + 200, stood));
    const leg = Math.max(0.2, 1 - sink * caught);
    return {
      wrists: between(between(1.0, 1.8, racked), 2.3, over) - sink * caught,
      shoulders: 1.8 - sink * caught,
      forearm: between(8, 150, Math.max(racked, over)),
      arm: between(between(8, 70, racked), 140, over),
      elbow: between(between(172, 70, racked), 172, over),
      knees: 2 * Math.asin(leg) * (180 / Math.PI) - 4,
      hips: 1.05 - sink * caught,
    };
  };

interface Rep {
  verdict: string;
  rule: string | null;
  held: number | null;
}
interface Seen {
  /** When the upper arms go unread, and when every height does (the feet hidden: no floor to read one from). */
  readonly arms?: (t: number) => boolean;
  readonly heights?: (t: number) => boolean;
  /** When the picture refuses the hips' height, and 3D alone gives it (a low phone, the hips going down fast). */
  readonly hipsIn3D?: (t: number) => boolean;
  /** One arm lifts, the other hidden. */
  readonly oneArm?: boolean;
}
function reps(shape: (t: number) => Body, movement: Movement, rule: string, until: number, seen: Seen = {}): Rep[] {
  const { oneArm = false } = seen;
  const m = new MovementMatcher(movement, MATCH_LIMITS, null);
  const out: Rep[] = [];
  const reading = (v: number | null): Reading => ({ flat: v, world: v, shown: v === null ? null : 1, off: v === null ? null : 0 });
  const take = (r: { verdict: string; rule: string | null; readings: Readonly<Record<string, number | null>> } | null | undefined): void => {
    if (r !== null && r !== undefined) out.push({ verdict: r.verdict, rule: r.rule, held: r.readings[rule] ?? null });
  };
  for (let n = 0; n * STEP <= until; n++) {
    const t = Math.round(n * STEP * 10) / 10;
    const d = shape(t);
    const arm = seen.arms?.(t) === true ? null : d.arm;
    const high = (v: number | null): Reading => reading(seen.heights?.(t) === true ? null : v);
    // One arm lifts: the other hangs by the side, or lies hidden.
    const other = (v: number): number | null => (oneArm ? null : v);
    const given = new Map<string, Reading>([
      ["left wrist height", high(d.wrists)],
      ["right wrist height", high(other(d.wrists))],
      ["wrists height", high(d.wrists)],
      ["shoulders height", high(d.shoulders)],
      ["left forearm lean", reading(d.forearm)],
      ["right forearm lean", reading(other(d.forearm))],
      ["forearms lean", reading(d.forearm)],
      ["left upper arm lean", reading(arm)],
      ["right upper arm lean", reading(arm === null ? null : other(arm))],
      ["upper arms lean", reading(arm)],
      ["higher upper arm lean", reading(arm)],
      ["left elbow", reading(d.elbow)],
      ["right elbow", reading(other(d.elbow))],
      ["both elbows", reading(d.elbow)],
      ["higher arm elbow", reading(d.elbow)],
      ["left knee", reading(d.knees)],
      ["right knee", reading(d.knees)],
      ["hips height", seen.hipsIn3D?.(t) === true ? { flat: null, world: d.hips, shown: null, off: 0.2 } : high(d.hips)],
      ["trunk lean", reading(4)],
    ]);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, given.get(name) ?? reading(null)]));
    const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) => {
      if (i === KP.left_hip || i === KP.right_hip) return { x: 0.5, y: 0.5, world: [0, 0, i === KP.left_hip ? 0.15 : -0.15], raw: { x: 0.5, y: 0.5 } };
      return { x: 0.5, y: 0.9, world: [0, 0, 0], raw: { x: 0.5, y: 0.9 } };
    });
    const body: SteadyBody = { t, aspect: ASPECT, down: [0, 1, 0], size: 0.45, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: 0.8, trunk: 0.5, onFloor: true, readings, fresh: false };
    take(m.next(body, measured).rep);
  }
  for (let last = m.finish(); last !== null; last = m.finish()) take(last.rep);
  return out;
}

describe("how long the bar rested on the shoulders tells a snatch from a clean and jerk (\"held\", 54t-iii)", () => {
  const verdicts = (rs: readonly Rep[]): (readonly [string, string | null])[] => rs.map((r) => [r.verdict, r.rule] as const);
  it("a power snatch drawn: the snatch counts it, and the squat snatch does not, its catch too high to have tried a full squat", () => {
    expect(verdicts(reps(lift(0, 0.24), SNATCH, "one lift", 5000))).toEqual([["counted", null]]);
    expect(verdicts(reps(lift(0, 0.24), SQUAT_SNATCH, "one lift", 5000))).toEqual([["other", "full squat"]]);
  });

  it("a squat snatch drawn counts, with a bar and with one dumbbell, the other arm hidden", () => {
    expect(verdicts(reps(lift(0, 0.6), SQUAT_SNATCH, "one lift", 5000))).toEqual([["counted", null]]);
    expect(verdicts(reps(lift(0, 0.6), SQUAT_SNATCH, "one lift", 5000, { oneArm: true }))).toEqual([["counted", null]]);
  });

  it("a catch a little short of a full squat is told to go all the way down, never counted", () => {
    expect(verdicts(reps(lift(0, 0.31), SQUAT_SNATCH, "one lift", 5000))).toEqual([["short", "full squat"]]);
  });

  it("the same lift resting 2 s on the shoulders on its way is no snatch; the clean and jerk counts it, and never one with no rest", () => {
    expect(verdicts(reps(lift(2000, 0.24), SNATCH, "one lift", 7000))).toEqual([["other", "one lift"]]);
    expect(verdicts(reps(lift(2000, 0.6), SQUAT_SNATCH, "one lift", 7000))).toEqual([["other", "one lift"]]);
    expect(verdicts(reps(lift(2000, 0.24), CLEAN_AND_JERK, "rests on the shoulders", 7000))).toEqual([["counted", null]]);
    // Held overhead so long that it "takes its time", as Kd's squat snatchers do: until this job it counted.
    const longHeld = (t: number): Body => lift(0, 0.6)(t < 3300 ? t : t < 5800 ? 3300 : t - 2500);
    expect(verdicts(reps(longHeld, CLEAN_AND_JERK, "rests on the shoulders", 8000))).toEqual([["other", "rests on the shoulders"]]);
  });

  it.each([
    [500, 0.5],
    [900, 0.9],
    [1500, 1.5],
    [3000, 3],
  ])("a rest of %i ms reads about %f s", (rest, s) => {
    const held = reps(lift(rest, 0.24), SNATCH, "one lift", 8000).map((r) => r.held ?? -1);
    expect(held).toHaveLength(1);
    // The arms pass through the position on their way in and out of it as well, about 0.3 s of it here.
    expect(held[0]).toBeGreaterThanOrEqual(s);
    expect(held[0]).toBeLessThanOrEqual(s + 0.45);
  });

  it("a break in the readings shorter than a break may be is bridged; a longer one parts the rest in two", () => {
    const whole = reps(lift(2000, 0.24), SNATCH, "one lift", 7000)[0]?.held ?? -1;
    const blink = (t: number): boolean => t >= 2800 && t < 2930;
    const gone = (t: number): boolean => t >= 2700 && t < 3200;
    expect(reps(lift(2000, 0.24), SNATCH, "one lift", 7000, { arms: blink })[0]?.held).toBeCloseTo(whole, 5);
    expect(reps(lift(2000, 0.24), SNATCH, "one lift", 7000, { arms: gone })[0]?.held ?? 9).toBeLessThan(whole - 0.9);
  });

  it("a clean and jerk whose rest the camera could not see is another movement, silent: never counted on what it did not see", () => {
    const hidden = (t: number): boolean => t >= 1800 && t < 3800;
    expect(verdicts(reps(lift(2000, 0.24), CLEAN_AND_JERK, "rests on the shoulders", 7000, { arms: hidden }))).toEqual([["other", "rests on the shoulders"]]);
  });

  // Kd's Barbell Squat Snatch4: as the bar leaves the floor its plates hide his feet, and no height is read without a foot; pulled 1.5
  // times as slowly, or by a member with bigger plates, he was forgotten while his arms still hung in plain sight.
  it.each([400, 800, 1300])("every height unread for %i ms with the arms seen hanging: the lifter is not forgotten, and the snatch counts", (ms) => {
    const plates = (t: number): boolean => t >= 1550 - ms && t < 1550;
    expect(verdicts(reps(lift(0, 0.6), SQUAT_SNATCH, "one lift", 5000, { heights: plates }))).toEqual([["counted", null]]);
  });

  it("a held position is read up to the rep's bottom or over the whole rep (54q-i), says how long before the rep it looks, and each condition has one bound", () => {
    const rule = SNATCH.rules.find((r) => r.name === "one lift");
    if (rule === undefined || rule.read.kind !== "held") throw new Error("the snatch has no one lift");
    const withRule = (r: object): boolean => movementSchema.safeParse({ ...SNATCH, rules: SNATCH.rules.map((x) => (x.name === "one lift" ? r : x)) }).success;
    const [first] = rule.read.position;
    expect(withRule(rule)).toBe(true);
    expect(withRule({ ...rule, at: "rep" })).toBe(true);
    for (const at of ["bottom", "lower half", "after the bottom"]) expect([at, withRule({ ...rule, at })]).toEqual([at, false]);
    expect(withRule({ ...rule, before: undefined })).toBe(false);
    expect(withRule({ ...rule, read: { kind: "held", position: [] } })).toBe(false);
    expect(withRule({ ...rule, read: { kind: "held", position: [{ ...first, atMost: 1 }] } })).toBe(false);
  });
});

// A file not yet on master keeps its first version through the job that makes it (no saved set has named it): from its merge
// on, any change to it or its movement raises its version here. The clean and jerk's is held in cleans.test.ts.
describe("a drop too fast for a low phone's picture: a rep begins in 3D once it has read so for longer than a break (54t-iii)", () => {
  /** The bar on the upper back, then a drop of `sink` legs under it from 1.9 s, `way` ms down, held `stay` ms and stood up from. */
  const drop =
    (sink: number, way: number, stay: number) =>
    (t: number): Body => {
      const caught = ramp(t, 1900, 1900 + way) * (1 - ramp(t, 1900 + way + stay, 2600 + way + stay));
      const leg = Math.max(0.2, 1 - sink * caught);
      const over = ramp(t, 1900, 1900 + way);
      return { wrists: between(1.75, 2.3, over) - sink * caught, shoulders: 1.75 - sink * caught, forearm: between(165, 175, over), arm: between(30, 150, over), elbow: between(60, 172, over), knees: 2 * Math.asin(leg) * (180 / Math.PI) - 4, hips: 1.05 - sink * caught };
    };
  const onPictureOnly = movementSchema.parse({ ...BALANCE, drive: { measure: "hips height", toward: "lower", read: "either" } });
  /** The picture stops giving the hips' height before they are a rep's start down, until they are nearly up again. */
  const lost = (t: number): boolean => t > 1930 && t < 3500;

  it("a snatch balance drawn counts, the picture giving the hips' height all the way or losing it as they drop; begun on the picture only, the second is lost", () => {
    const verdict = (m: Movement, seen: Seen): [string, string | null][] => reps(drop(0.6, 400, 600), m, "from the shoulders", 5000, seen).map((r) => [r.verdict, r.rule]);
    expect(verdict(BALANCE, {})).toEqual([["counted", null]]);
    expect(verdict(BALANCE, { hipsIn3D: lost })).toEqual([["counted", null]]);
    expect(verdict(onPictureOnly, { hipsIn3D: lost }).filter(([v]) => v === "counted")).toEqual([]);
  });

  it("one picture's 3D throw, or three, begins nothing while he stands; longer than a break, it is looked at and is no snatch balance", () => {
    // Standing with the bar on his back, the hips' height thrown 0.4 of a leg down in 3D for a moment, the knees straight.
    const thrown = (ms: number) => ({ at: (t: number): boolean => t >= 2000 && t < 2000 + ms, body: (t: number): Body => ({ ...drop(0, 400, 0)(0), knees: t >= 2000 && t < 2000 + ms ? 150 : 172, hips: t >= 2000 && t < 2000 + ms ? 0.65 : 1.05 }) });
    for (const ms of [33, 100]) expect(reps(thrown(ms).body, BALANCE, "from the shoulders", 4000, { hipsIn3D: thrown(ms).at })).toEqual([]);
    expect(reps(thrown(500).body, BALANCE, "from the shoulders", 4000, { hipsIn3D: thrown(500).at }).map((r) => r.verdict)).toEqual(["other"]);
  });

  it("the real one: Kd's Barbell Snatch Balance4 from a phone on the floor, nearly upright to well back, counts her one at every lean; begun on the picture only, not at each", () => {
    const four = VIDEOS.find((v) => v.video.label.startsWith("snatch_balance_barbell_4"));
    if (four === undefined) throw new Error("no snatch_balance_barbell_4");
    const counts = (m: Movement): number[] => [3, 6.4, 10, 14.5].map((lean) => runMovement(m, { ...four.video, frames: onTheFloor(FLOOR_LENS, lean)(four.video.frames) }).count);
    expect(counts(BALANCE)).toEqual([1, 1, 1, 1]);
    expect(counts(onPictureOnly)).not.toEqual([1, 1, 1, 1]);
  });

  it("a movement whose rep begins in 3D reads its drive there too", () => {
    expect(movementSchema.safeParse({ ...BALANCE, drive: { measure: "hips height", toward: "lower", begins: "either" } }).success).toBe(false);
  });
});

describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each([
    ["barbell_power_snatch", "snatch", 1, "7ad3e33494917989f44726b1fab268badcba5c88fb4364badc7a1c94b35ff0f3"],
    ["barbell_squat_snatch", "squat-snatch", 1, "e5c008ea851fd6d67b5e281c0776e741506f6eee93abfa6c842dc58eadb688e9"],
    ["dumbbell_squat_snatch", "squat-snatch", 1, "6d7e0e19a1cd229e2f1d676709daaf79c7b0d8b1200571375482a5debc2fcc29"],
    ["barbell_snatch_balance", "snatch-balance", 1, "a3b23be9433eefba123acfd29884989b7af3e50e8b90b552267bdf56d0b55457"],
  ] as const)("%s on the %s: its file and its movement's are what version %i was made from", (id, movement, version, sha) => {
    const madeOf = createHash("sha256").update(text(`exercises/${id}.json`)).update(text(`movements/${movement}.json`)).digest("hex");
    expect([readExercise(id).version, madeOf]).toEqual([version, sha]);
  });
});
