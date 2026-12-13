// The hip thrusts and the decline sit-up (ROADMAP 54k-iv; spec Part 2 §12.5 "As built, the hip thrusts and the decline
// sit-up"): Kd's barbell and dumbbell hip thrusts on the hip thrust's movement and his decline sit-up on the sit-up's, each
// with its own camera file; no movement changes. The worst thing: a proper hip thrust or decline sit-up refused or told to
// change its form, or a squat, a sit-up or a slide off the bench counted as a hip thrust, or a hip thrust's lowering, a
// deadlift or a decline crunch counted as a sit-up. The real videos first, run under the new files themselves; then each
// file's research list, marked.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KP, mistakeMark, type ExerciseCamera, type Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofVideos, readExercise, readMovement, runMovement, type ProofVideo } from "../scripts/movementCheck.js";
import { forMovement, isOther } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const HIP_THRUST = readMovement("hip-thrust");
const SIT_UP = readMovement("sit-up");
const VIDEOS = proofVideos();
const FILES = [
  { id: "barbell_hip_thrust", movement: HIP_THRUST },
  { id: "dumbbell_hip_thrust", movement: HIP_THRUST },
  { id: "decline_sit_up", movement: SIT_UP },
] as const;

const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judgedOf = (movement: string): ProofVideo[] =>
  VIDEOS.filter((v) => {
    const e = forMovement(v.entry, movement);
    return e.movement === movement && e.reps !== null && e.open === undefined && e.replayOpen === undefined;
  });

describe("the worst thing: a proper hip thrust or decline sit-up is never miscounted, nor told to change its form", () => {
  const thrusts = judgedOf(HIP_THRUST.name);
  const sitUps = judgedOf(SIT_UP.name);

  it("every hip thrust and sit-up Kd's folders hold with a count by eye, nothing open on it, is tried: three people's thrusts, six people's sit-ups", () => {
    expect(thrusts.map((v) => [v.video.label, v.entry.reps])).toEqual([
      ["hip_thrust_dumbbell", 3],
      ["hip_thrust_barbell", 3],
      ["hip_thrust_smith_1 0-8.2 s", 2],
    ]);
    expect(sitUps.map((v) => [v.video.label, v.entry.reps])).toEqual([
      ["sit_up_plate_0", 3],
      ["sit_up_plate_1", 2],
      ["sit_up_plate_2", 3],
      ["sit_up_plate_3", 2],
      ["decline_sit_up_1 2.9-9 s", 2],
      ["usual_v07", 2],
      ["usual_v13", 2],
    ]);
  });

  it.each(FILES.map((f) => [f.id, f.movement] as const))("under %s: each set of its movement counts every rep counted by eye, nothing marked, and the coach says only the count", (id, movement: Movement) => {
    const file: ExerciseCamera = readExercise(id, movement);
    for (const v of judgedOf(movement.name)) {
      const run = runMovement(movement, v.video, file);
      const said = saidOf(run.reps, speaking(file, movement)).map((s) => s.words);
      expect([v.video.label, run.count, made(run.reps), said, told(run.reps)]).toEqual([v.video.label, v.entry.reps, [], [], []]);
    }
  });
});

describe("the worst thing next: no other movement is counted as a hip thrust or a decline sit-up, nor told anything", () => {
  it.each(FILES.map((f) => [f.id, f.movement] as const))("under %s: every other video of Kd's folders counts 0 and is told nothing", (id, movement: Movement) => {
    const file = readExercise(id, movement);
    const others = VIDEOS.filter((v) => isOther(v.entry, movement.name) && forMovement(v.entry, movement.name).open === undefined);
    // The squats, the lunges, the step-ups, the deadlifts, the presses, his own floor videos and each other's movement among them.
    const labels = others.map((v) => v.video.label);
    for (const kind of [/squat/, /lunge/, /step_up/, /deadlift/, /press/, /^usual_v/, movement === HIP_THRUST ? /sit_up/ : /hip_thrust/]) {
      expect([kind.source, labels.some((l) => kind.test(l))]).toEqual([kind.source, true]);
    }
    expect(others.length).toBeGreaterThanOrEqual(100);
    const wrong = others.map((v) => ({ label: v.video.label, run: runMovement(movement, v.video, file) })).filter((r) => r.run.count !== 0 || told(r.run.reps).length > 0);
    expect(wrong.map((r) => [r.label, r.run.count, told(r.run.reps)])).toEqual([]);
  });

  it("Kd's second decline video, written (Kd: \"LEAVE IT\"): the pose model puts his shoulders low, so his two sit-ups read 31.6 and 32.7 degrees by the engine's depth, under three quarters of 45; never counted, and told nothing", () => {
    const v = VIDEOS.find((x) => x.video.label === "decline_sit_up_2");
    expect(v?.entry.reps).toBeNull();
    if (v === undefined) return;
    const run = runMovement(SIT_UP, v.video, readExercise("decline_sit_up", SIT_UP));
    expect([run.count, told(run.reps)]).toEqual([0, []]);
    // Each rise under three quarters of the sit-up's 45 degrees: a dip that never tried, so nothing is said.
    expect(run.reps.map((r) => [r.verdict, Math.round((r.readings.depth ?? 0) * 10) / 10])).toEqual([["other", 31.6], ["other", 32.7]]);
  });

  // One sit-up drawn on its own, the trunk coming up `up` degrees from lying and straight back, under the decline sit-up's own
  // file. Three quarters of 45 is 33.75: a rise the engine reads under it never tried; from it to 45, short; past 45,
  // counted. With no pause at the top the engine reads a rise a little under its peak (40 drawn reads 38.3, 35 under 33.75).
  it.each([
    [30, []],
    [33, []],
    [38, [["short", "depth", "Sit up higher to count."]]],
    [40, [["short", "depth", "Sit up higher to count."]]],
    [44, [["short", "depth", "Sit up higher to count."]]],
    [47, [["counted", null, null]]],
    [70, [["counted", null, null]]],
  ] as const)("a decline crunch drawn coming up %i degrees: %j", (up, want) => {
    const reps = drawnSitUp(up, readExercise("decline_sit_up", SIT_UP)).filter(([verdict]) => verdict !== "other");
    expect(reps).toEqual(want);
  });

  it("written, open: a short rise paused 0.4 s at a top that still reads as lying back (the trunk 60 degrees or more from upright) is told twice, the pause ending the rise and the way down read as a second short rise; with no pause or a whole second's, once (the sit-up's own counting, 52c-ii; not this job's)", () => {
    const file = readExercise("decline_sit_up", SIT_UP);
    const short: [string, string | null, string | null] = ["short", "depth", "Sit up higher to count."];
    expect(drawnSitUp(40, file, 400).filter(([verdict]) => verdict !== "other")).toEqual([short, short]);
    expect(drawnSitUp(40, file, 1000).filter(([verdict]) => verdict !== "other")).toEqual([short]);
    // From further down the bench (lying 90 degrees from upright), its top is no longer lying back: once.
    expect(drawnSitUp(40, file, 400, 90).filter(([verdict]) => verdict !== "other")).toEqual([short]);
  });
});

/** A decline sit-up drawn on its own: lying back on the bench (the trunk `lying` degrees from upright, the thighs raised, the
 *  shins sloping, the hips still), the trunk coming up `up` degrees from 1.5 s to 2.3 s, held at the top `hold` ms, back down
 *  in 0.8 s, then lying still. Every rep the matcher judges, as [verdict, rule, reason]. */
function drawnSitUp(up: number, file: ExerciseCamera, hold = 0, lying = 100): [string, string | null, string | null][] {
  const top = 2300 + hold;
  const at = (t: number): number => (t < 1500 ? 0 : t < 2300 ? (t - 1500) / 800 : t < top ? 1 : t < top + 800 ? 1 - (t - top) / 800 : 0);
  const m = new MovementMatcher(SIT_UP, MATCH_LIMITS, file);
  const out: [string, string | null, string | null][] = [];
  const reading = (v: number): Reading => ({ flat: v, world: v, shown: 1, off: 0 });
  const step = 1000 / 30;
  for (let n = 0; n * step <= 6000; n++) {
    const t = Math.round(n * step * 10) / 10;
    const given = new Map<string, Reading>([
      ["trunk lean", reading(lying - up * at(t))],
      ["left thigh lean", reading(120)],
      ["right thigh lean", reading(120)],
      ["left shin lean", reading(60)],
      ["right shin lean", reading(60)],
      ["hips height", reading(0.1)],
    ]);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, given.get(name) ?? { flat: null, world: null, shown: null, off: null }]));
    // Side on: the hips' line points at the phone.
    const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) =>
      i === KP.left_hip || i === KP.right_hip ? { x: 0.5, y: 0.5, world: [0, 0, i === KP.left_hip ? 0.15 : -0.15], raw: { x: 0.5, y: 0.5 } } : { x: 0.5, y: 0.5, world: [0, 0, 0], raw: { x: 0.5, y: 0.5 } },
    );
    const body: SteadyBody = { t, aspect: 9 / 16, down: [0, 1, 0], size: 0.45, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: 0.9, trunk: 0.5, onFloor: true, readings, fresh: false };
    const f = m.next(body, measured);
    if (f.rep !== null) out.push([f.rep.verdict, f.rep.rule, f.rep.reason]);
  }
  const last = m.finish();
  if (last?.rep != null) out.push([last.rep.verdict, last.rep.rule, last.rep.reason]);
  return out;
}

// Each research file's own list, as Kd's PDF writes it (read with pdftotext, 2026-12-09), against the id the camera file keeps
// it under: the same mistake has one id and one name in every exercise (the barbell's "Over-arching the lower back" is the Smith
// machine's "Arching the lower back at the top"; the decline sit-up's "Weights too heavy" every file's "Going too heavy").
describe("each exercise's camera file: every mistake of its research file, marked", () => {
  const HIP_THRUST_SHARED: Record<string, readonly [string, string]> = {
    "Over-arching the lower back": ["back_arch", "cannot see"],
    "Feet too close or too far": ["feet_distance", "not checked"],
    "Pushing through the toes": ["toes_push", "cannot see"],
    "Looking up at the ceiling": ["neck_crank", "not checked"],
    "Incomplete lockout": ["lockout_short", "counting"],
  };
  it.each([
    ["barbell_hip_thrust", HIP_THRUST, { ...HIP_THRUST_SHARED, "Knees caving in": ["knees_cave_in", "not checked"], "Bar rolling or bench sliding": ["bar_rolls", "cannot see"] }],
    ["dumbbell_hip_thrust", HIP_THRUST, { ...HIP_THRUST_SHARED, "Knees caving in": ["knees_cave_in", "cannot see"], "Dumbbell sliding or bench moving": ["dumbbell_slides", "cannot see"] }],
    [
      "decline_sit_up",
      SIT_UP,
      {
        "Pulling on the neck or head with the hands": ["neck_pull", "cannot see"],
        "Swinging or jerking the torso up": ["momentum", "not checked"],
        "Rising as one stiff block": ["stiff_block", "cannot see"],
        "Dropping or flopping back at the bottom": ["drops_back_down", "not checked"],
        "Bench set too steep": ["bench_steep", "cannot see"],
        "Weights too heavy": ["too_heavy", "cannot see"],
        "Feet not secured, or pads set too loose": ["feet_loose", "cannot see"],
        "Straight legs": ["straight_legs", "not checked"],
        "Hyperextending the lower back at the bottom": ["back_hyperextends", "cannot see"],
        "Chin jammed into the chest or head thrown back": ["head_position", "cannot see"],
        "Bouncing off the bench": ["bounce_off_bench", "not checked"],
        "Holding your breath for long": ["breath_held", "cannot see"],
        "Rushing the reps": ["rushing", "not checked"],
        "Pulling with the arms or using the chest weight to swing": ["arms_swing", "not checked"],
      },
    ],
  ] as const)("%s", (id, movement, table: Readonly<Record<string, readonly [string, string]>>) => {
    const file = readExercise(id, movement);
    expect(file.mistakes.map((m) => [m.id, m.camera]).sort()).toEqual(Object.values(table).map(([mistake, camera]) => [mistake, camera]).sort());
    // Each one's source quotes its research file's own words for it.
    for (const [title, [mistake]] of Object.entries(table)) {
      const m = file.mistakes.find((x) => x.id === mistake);
      expect([mistake, m?.source.includes(title)]).toEqual([mistake, true]);
    }
    // Each says why the camera does not check it, in a sentence, never a word.
    expect(file.mistakes.filter((m) => (m.camera === "not checked" || m.camera === "cannot see") && m.why.length < 40).map((m) => m.id)).toEqual([]);
  });

  it("none checks a mistake yet, so the camera counts the three only (§12.3's second level); the thrusts' lockout is the count's own rule, said \"Push your hips higher to count.\"", () => {
    for (const { id, movement } of FILES) {
      const file = readExercise(id, movement);
      expect([id, file.mistakes.filter((m) => m.camera === "checked").map((m) => m.id)]).toEqual([id, []]);
      expect([id, file.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").map((m) => m.id)]).toEqual([id, movement === HIP_THRUST ? ["lockout_short"] : []]);
    }
    const lockout = HIP_THRUST.rules.find((r) => r.name === "hips open");
    expect([lockout?.role, lockout?.short]).toEqual(["count", "Push your hips higher to count."]);
  });

  it("one name for one mistake: a mistake the Smith machine hip thrust or the weighted sit-up also has is named as there", () => {
    const smith = readExercise("smith_machine_hip_thrust", HIP_THRUST);
    const plate = readExercise("weight_plate_sit_up", SIT_UP);
    for (const { id, movement } of FILES) {
      const twin = movement === HIP_THRUST ? smith : plate;
      for (const m of readExercise(id, movement).mistakes) {
        const same = twin.mistakes.find((x) => x.id === m.id);
        if (same !== undefined) expect([id, m.id, m.name]).toEqual([id, m.id, same.name]);
      }
    }
  });

  it("the research files' own lists, one id each: 7 for each hip thrust, 14 for the decline sit-up", () => {
    expect(FILES.map((f) => readExercise(f.id, f.movement).mistakes.length)).toEqual([7, 7, 14]);
  });
});

describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each([
    ["barbell_hip_thrust", "hip-thrust", 2, "ed6bbd48ccd1738c9eca703abef9350594c7a91e38d470a91e9d354c10cf7a9b"],
    ["dumbbell_hip_thrust", "hip-thrust", 2, "928f77ea74fa0c791bcf03ec8235dd1010bb9ca0396a1ea3307e13f3b279b673"],
    ["decline_sit_up", "sit-up", 1, "e9885adae8580d1807b31b5c4dc747aed04c3c8d1da884e6c11c6d6ca4d28db1"],
  ] as const)("%s: its file and the %s's are what version %i was made from", (id, movement, version, sha) => {
    const madeOf = createHash("sha256").update(text(`exercises/${id}.json`)).update(text(`movements/${movement}.json`)).digest("hex");
    expect([readExercise(id).version, madeOf]).toEqual([version, sha]);
  });
});
