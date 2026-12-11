// The lunges and the step-up (ROADMAP 54k-iii; spec Part 2 §12.5 "As built, the lunges and the step-up"): Kd's kettlebell
// and barbell forward lunges and dumbbell reverse lunge, three exercises on the lunge's movement, and his dumbbell step-up, a
// movement of its own. The worst thing: a proper lunge or step-up refused or told to fix its form, or a jump, a calf raise, a
// squat or a walk counted as a step-up. The real videos first; then each rule the job added, drawn on its own by its own name.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { KP, mistakeMark, type ExerciseCamera, type Movement } from "@app/shared/movement";
import { MATCH_LIMITS, MEASURE_LIST, MovementMatcher, checkMovement, type MeasureName, type MeasuredBody, type Reading, type SteadyBody, type SteadyPoint } from "../src/index.js";
import { proofTable, proofVideos, readExercise, readMovement, runMovement } from "../scripts/movementCheck.js";
import { forMovement, isOther } from "../scripts/movementVideos.js";
import { saidOf, speaking } from "../scripts/coachCheck.js";

const LUNGE = readMovement("lunge");
const STEP_UP = readMovement("step-up");
const VIDEOS = proofVideos();
const TABLE = proofTable(STEP_UP, VIDEOS);
const LUNGE_IDS = ["kettlebell_forward_lunge", "barbell_forward_lunge", "dumbbell_reverse_lunge"] as const;

const made = (reps: readonly { verdict: string; form: readonly { mistake: string; status: string }[] }[]): string[] =>
  reps.flatMap((r) => (r.verdict === "counted" ? r.form.filter((f) => f.status === "made").map((f) => f.mistake) : []));
const told = (reps: readonly { reason: string | null }[]): string[] => reps.flatMap((r) => (r.reason === null ? [] : [r.reason]));
const judgedOf = (movement: string) =>
  VIDEOS.filter((v) => {
    const e = forMovement(v.entry, movement);
    return e.movement === movement && e.reps !== null && e.open === undefined && e.replayOpen === undefined;
  });

describe("the worst thing: a proper lunge or step-up is never miscounted, nor told to change its form", () => {
  const lunges = judgedOf(LUNGE.name);
  const steps = judgedOf(STEP_UP.name);

  it("every lunge and split squat Kd's folders hold with a count by eye, nothing open on it, is tried; and both step-up people", () => {
    expect(lunges.length).toBeGreaterThanOrEqual(10);
    expect(steps.map((v) => [v.video.label, v.entry.reps])).toEqual([
      ["fresh_step_up_dumbbell_1", 2],
      ["step_up_dumbbell", 2],
    ]);
  });

  it.each(LUNGE_IDS)("under %s: each lunge set counts every lunge counted by eye, nothing marked, and the coach says only the count", (id) => {
    const file = readExercise(id, LUNGE);
    for (const v of lunges) {
      const run = runMovement(LUNGE, v.video, file);
      const said = saidOf(run.reps, speaking(file, LUNGE)).map((s) => s.words);
      expect([v.video.label, run.count, made(run.reps), said, told(run.reps)]).toEqual([v.video.label, v.entry.reps, [], [], []]);
    }
  });

  it("under the dumbbell step-up: each step-up set counts every step-up counted by eye, nothing marked, nothing said", () => {
    const file: ExerciseCamera = readExercise("dumbbell_step_up", STEP_UP);
    for (const v of steps) {
      const run = runMovement(STEP_UP, v.video, file);
      const said = saidOf(run.reps, speaking(file, STEP_UP)).map((s) => s.words);
      expect([v.video.label, run.count, made(run.reps), said, told(run.reps)]).toEqual([v.video.label, v.entry.reps, [], [], []]);
    }
  });
});

describe("the worst thing next: no other movement is counted as a step-up, nor told anything", () => {
  const others = TABLE.rows.filter((r) => isOther(r.entry, STEP_UP.name) && r.entry.open === undefined);

  it("every other video of Kd's folders is tried: the jumps, the squat jacks, the calf raises, the squats, the lunges and his own floor videos among them", () => {
    const labels = others.map((r) => r.label);
    for (const kind of [/^squat_jump/, /^squat_jack/, /calf_raise/, /^prisoner_squat/, /lunge/, /^usual_v/, /^floor_phone_test/, /split_squat/]) {
      expect([kind.source, labels.some((l) => kind.test(l))]).toEqual([kind.source, true]);
    }
  });

  it("each counts 0 and is told nothing", () => {
    expect(others.filter((r) => r.count !== 0 || told(r.reps).length > 0).map((r) => [r.label, r.count, told(r.reps)])).toEqual([]);
  });

  it("with every set of numbers made with one person left out, too", () => {
    expect(others.filter((r) => (r.leftOut ?? 0) !== 0).map((r) => [r.label, r.leftOut])).toEqual([]);
    expect(TABLE.worstOther).toBe(0);
  });
});

// ── Each rule the job added, drawn on its own ─────────────────────────────────────────────────────────────────────────────
interface Step {
  /** The hips' place up the picture, legs: the drive. */
  hips: number;
  /** The ankles' heights, left less right, legs, on the picture and in 3D (null where not read): the box under one foot. */
  flatBox: number | null;
  worldBox: number;
  /** The thighs' lean, left less right, degrees. */
  thighs: number;
  left: number;
  right: number;
  hipsHeight?: number;
  /** How far both feet have moved across the picture from where they stood, metres. */
  walked?: number;
}
const ASPECT = 9 / 16;
const SIZE = 0.45;
const STEP = 1000 / 30;
const FEET: readonly number[] = [KP.left_heel, KP.left_foot_index, KP.right_heel, KP.right_foot_index];
/** How far up a step-up is, 0 to 1: the right foot on the box until 1.5 s, up by 2.1 s, standing on the box 0.6 s, back down
 *  to the foot on the box by 3.3 s, then still. */
const upAt = (t: number): number => (t < 1500 ? 0 : t < 2100 ? (t - 1500) / 600 : t < 2700 ? 1 : t < 3300 ? 1 - (t - 2700) / 600 : 0);
/** A step-up onto a box `box` legs high, the hips rising `rise` of it: in the start position the box's ankle up and its thigh
 *  raised, the knee on the box bent; on the top both feet on the box, both knees straight. */
const stepUp =
  (box: number, rise = 1) =>
  (t: number): Step => {
    const p = upAt(t);
    return { hips: -2 + rise * box * p, flatBox: -box * (1 - p), worldBox: -box * (1 - p), thighs: -70 * (1 - p), left: 170, right: 95 + 75 * p };
  };

function stepReps(shape: (t: number) => Step, movement: Movement = STEP_UP, onFloor = true, until = 5000): { verdict: string; rule: string | null; reason: string | null }[] {
  const m = new MovementMatcher(movement, MATCH_LIMITS);
  const out: { verdict: string; rule: string | null; reason: string | null }[] = [];
  const reading = (flat: number | null, world: number | null): Reading => ({ flat, world, shown: flat === null ? null : 1, off: flat === null || world === null ? null : flat - world });
  for (let n = 0; n * STEP <= until; n++) {
    const t = Math.round(n * STEP * 10) / 10;
    const d = shape(t);
    const given = new Map<string, Reading>([
      ["hips up the picture", reading(d.hips, d.hips)],
      ["hips height", reading(d.hipsHeight ?? 1, d.hipsHeight ?? 1)],
      ["ankle heights, left against right", reading(d.flatBox, d.worldBox)],
      ["thighs, left against right", reading(d.thighs, d.thighs)],
      ["left knee", reading(d.left, d.left)],
      ["right knee", reading(d.right, d.right)],
      ["trunk lean", reading(4, 4)],
    ]);
    const readings = new Map<MeasureName, Reading>(MEASURE_LIST.map(({ name }) => [name, given.get(name) ?? reading(null, null)]));
    const points: (SteadyPoint | null)[] = Array.from({ length: 33 }, (_, i) => {
      // Side on: the hips' line points at the phone.
      if (i === KP.left_hip || i === KP.right_hip) return { x: 0.5, y: 0.5, world: [0, 0, i === KP.left_hip ? 0.15 : -0.15], raw: { x: 0.5, y: 0.5 } };
      if (!FEET.includes(i)) return { x: 0.5, y: 0.5, world: [0, 0, 0], raw: { x: 0.5, y: 0.5 } };
      const x = (0.5 + (i === KP.left_heel || i === KP.left_foot_index ? 0.05 : -0.05) + (d.walked ?? 0) * SIZE) / ASPECT;
      return { x, y: 0.9, world: [0, 0, 0], raw: { x, y: 0.9 } };
    });
    const body: SteadyBody = { t, aspect: ASPECT, down: [0, 1, 0], size: SIZE, points, refused: points.map(() => null), fresh: false };
    const measured: MeasuredBody = { t, leg: 0.9, trunk: 0.5, onFloor, readings, fresh: false };
    const f = m.next(body, measured);
    if (f.rep !== null) out.push({ verdict: f.rep.verdict, rule: f.rep.rule, reason: f.rep.reason });
  }
  const last = m.finish();
  if (last?.rep) out.push({ verdict: last.rep.verdict, rule: last.rep.rule, reason: last.rep.reason });
  return out;
}
const counted = (reps: readonly { verdict: string }[]): number => reps.filter((r) => r.verdict === "counted").length;
const SHORT = "Stand all the way up on the box to count.";

describe("all the way up: the hips' rise as a share of the box's own height", () => {
  it.each([
    ["a low step, 0.17 of a leg (about 15 cm)", 0.17],
    ["Kd's reference woman's box, 0.31", 0.31],
    ["a high bench, 0.5", 0.5],
  ])("on %s, standing all the way up: counted", (_name, box) => {
    expect(stepReps(stepUp(box))).toEqual([{ verdict: "counted", rule: null, reason: null }]);
  });

  it("on the high bench, the hips risen only as far as a low step's whole step-up: a third of the box, never counted, never tried, nothing said", () => {
    expect(stepReps(stepUp(0.5, 0.34))).toEqual([{ verdict: "other", rule: "all the way up", reason: null }]);
  });

  it.each([
    [0.8, "counted"],
    [0.7, "short"],
    [0.6, "short"],
    [0.5, "other"],
  ])("the hips risen %f of the box: %s (under three quarters of the line a step-up never tried, and says nothing)", (rise, verdict) => {
    const reps = stepReps(stepUp(0.3, rise));
    expect(reps.map((r) => [r.verdict, r.reason])).toEqual([[verdict, verdict === "short" ? SHORT : null]]);
  });

  it("the box read where the rise is read, on the picture: the picture's ankles hidden while standing ready, the 3D reading stands in, counted", () => {
    expect(counted(stepReps((t) => ({ ...stepUp(0.3)(t), flatBox: null })))).toBe(1);
  });

  // Round one, H1: Kd's second step-up woman reads her box in 3D at 0.53 to 0.89 of the picture's; read as the smaller of the
  // two, a climb half way up the box was all the way up.
  it.each([
    [1, "counted"],
    [0.6, "short"],
    [0.45, "other"],
  ])("the box read in 3D at 0.55 of the picture's, the hips risen %f of the box on the picture: %s", (rise, verdict) => {
    const reps = stepReps((t) => {
      const s = stepUp(0.3, rise)(t);
      return { ...s, worldBox: 0.55 * s.worldBox };
    });
    expect(reps.map((r) => [r.verdict, r.verdict === "counted" ? null : r.rule, r.reason])).toEqual([[verdict, verdict === "counted" ? null : "all the way up", verdict === "short" ? SHORT : null]]);
  });
});

describe("a step-up begins only from its start position (\"left as the rep begins\")", () => {
  // Round one, L2: from one foot up on the box (a standing taken), the foot put down for a second, then the hips rising up the
  // picture by a box's height with both feet on the floor, as a walk towards a phone on the floor reads: no rep begins.
  const putDown = (t: number): Step => {
    const rise = t < 2000 ? 0 : t < 2600 ? (t - 2000) / 600 : t < 3200 ? 1 : t < 3800 ? 1 - (t - 3200) / 600 : 0;
    const up = t < 900;
    return { hips: -2 + 0.3 * rise, flatBox: up ? -0.3 : 0, worldBox: up ? -0.3 : 0, thighs: up ? -70 : 0, left: 170, right: up ? 95 : 170 };
  };

  it("the foot put down for over a second before the hips rise: no step-up begins, nothing said", () => {
    expect(stepReps(putDown)).toEqual([]);
  });

  it("the same rise straight from the start position: counted (the case above differs from it by the foot put down)", () => {
    expect(counted(stepReps(stepUp(0.3)))).toBe(1);
  });
});

describe("the start position: one foot up on the box, its thigh raised, the leg on the floor nearly straight", () => {
  it("both feet on the floor, the body rising as high (a jump): no step-up begins, nothing said", () => {
    expect(stepReps((t) => ({ ...stepUp(0.3)(t), flatBox: 0, worldBox: 0, thighs: 0, right: 170 }))).toEqual([]);
  });

  it("a squat's bottom read with the ankles apart, both knees bent (Kd's facing prisoner squat): standing up from it is no step-up", () => {
    expect(stepReps((t) => ({ ...stepUp(0.3)(t), thighs: -10, left: 121, right: 110 + 60 * upAt(t) }))).toEqual([]);
  });

  it("a push press's dip read with the ankles apart and one knee at 137, the thighs alike: rising from it is no step-up", () => {
    expect(stepReps((t) => ({ ...stepUp(0.3)(t), thighs: -16, left: 137, right: 118 + 50 * upAt(t) }))).toEqual([]);
  });

  it("sitting with one foot up on a step, the hips half a leg above the floor: standing up is no step-up", () => {
    expect(stepReps((t) => ({ ...stepUp(0.3)(t), hipsHeight: 0.5 + 0.5 * upAt(t) }))).toEqual([]);
  });

  it("the same step-up with every condition of it held: counted (the cases above differ from it by one condition each)", () => {
    expect(counted(stepReps(stepUp(0.3)))).toBe(1);
  });
});

describe("feet stay by the box: a walk to the phone and back is no step-up", () => {
  it("the feet moved 0.6 m on the way up and back, as a trailing foot onto the box: counted", () => {
    expect(counted(stepReps((t) => ({ ...stepUp(0.3)(t), walked: 0.6 * upAt(t) })))).toBe(1);
  });

  it("the person steps off and walks 1.5 m towards a phone on the floor, the hips rising up the picture as they come nearer, and walks back to the box: no count, nothing said", () => {
    const reps = stepReps((t) => ({ ...stepUp(0.3)(t), walked: 1.5 * upAt(t) }));
    expect([counted(reps), reps.flatMap((r) => (r.reason === null ? [] : [r.reason]))]).toEqual([0, []]);
    expect(reps.map((r) => r.rule)).toEqual(["feet stay by the box"]);
  });
});

describe("a drive on the hips' place on the picture waits for no floor line", () => {
  it("the floor line not yet settled under the feet all through: the step-up is counted", () => {
    expect(counted(stepReps(stepUp(0.3), STEP_UP, false))).toBe(1);
  });

  it("the same step-up driven by the hips' height above the floor still waits for it: with the floor unsettled nothing begins, settled it counts", () => {
    const overFloor: Movement = { ...STEP_UP, drive: { measure: "hips height", toward: "higher" } };
    const shape = (t: number): Step => ({ ...stepUp(0.3)(t), hipsHeight: 1 + 0.3 * upAt(t) });
    expect([counted(stepReps(shape, overFloor, false)), counted(stepReps(shape, overFloor, true))]).toEqual([0, 1]);
  });
});

describe("a share reads a height standing apart, of a drive on a height", () => {
  it("a share of a height that is not left against right is refused", () => {
    const wrong: Movement = { ...STEP_UP, rules: STEP_UP.rules.map((r) => (r.name === "all the way up" ? { ...r, read: { kind: "share", of: "hips height" } } : r)) };
    expect(() => { checkMovement(wrong); }).toThrow(/not a height left against right/);
  });

  it("a share of a width or an angle left against right is refused", () => {
    const wrong: Movement = { ...STEP_UP, rules: STEP_UP.rules.map((r) => (r.name === "all the way up" ? { ...r, read: { kind: "share", of: "knees, left against right" } } : r)) };
    expect(() => { checkMovement(wrong); }).toThrow(/not a height left against right/);
  });

  it("a share on a drive that is not a height is refused", () => {
    const wrong: Movement = { ...STEP_UP, drive: { measure: "trunk lean", toward: "lower" } };
    expect(() => { checkMovement(wrong); }).toThrow(/the drive, trunk lean, is not one/);
  });
});

describe("each exercise's camera file: every mistake of its research file, marked", () => {
  const plate = readExercise("weight_plate_forward_lunge", LUNGE);
  const plateLean = plate.mistakes.find((m) => m.id === "lean_forward");

  it.each(LUNGE_IDS)("%s: leaning too far forward checked, on the plate lunge's own reading and line; every other mistake says why not", (id) => {
    const file = readExercise(id, LUNGE);
    expect(file.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").map((m) => m.id)).toEqual(["lean_forward"]);
    const lean = file.mistakes.find((m) => m.id === "lean_forward");
    const same = (m: typeof lean) => (m?.camera === "checked" ? [m.read, m.at, m.view, m.against, m.atMost, m.standard, m.refused, m.coach] : null);
    expect(same(lean)).toEqual(same(plateLean));
    expect(file.mistakes.filter((m) => (m.camera === "not checked" || m.camera === "cannot see") && m.why.length < 40).map((m) => m.id)).toEqual([]);
  });

  it("the dumbbell step-up checks nothing yet, so the camera counts it only; every mistake says why not", () => {
    const file = readExercise("dumbbell_step_up", STEP_UP);
    expect(file.mistakes.filter((m) => mistakeMark(m) === "Checked by the camera").map((m) => m.id)).toEqual([]);
    expect(file.mistakes.filter((m) => (m.camera === "not checked" || m.camera === "cannot see") && m.why.length < 40).map((m) => m.id)).toEqual([]);
  });

  it("the research files' own lists, one id each: 10 for the kettlebell lunge, 7 for the barbell's, 9 for the reverse lunge, 8 for the step-up", () => {
    expect([...LUNGE_IDS.map((id) => readExercise(id, LUNGE)), readExercise("dumbbell_step_up", STEP_UP)].map((f) => f.mistakes.length)).toEqual([10, 7, 9, 8]);
  });
});

describe("each camera file's version, which a saved set names, is raised whenever it or its movement changes", () => {
  const text = (path: string): string => readFileSync(join(import.meta.dirname, "..", path), "utf8").replace(/\r\n/g, "\n");
  it.each([
    ["kettlebell_forward_lunge", "lunge", 1, "add79e689a9fffc5f2e27e9de59252dc834fcb48a0783f8b0bb083630980469c"],
    ["barbell_forward_lunge", "lunge", 1, "0bf57949f12a7ce308acb2d74bc2422af24afb83579446d5423c1f8e07ddc677"],
    ["dumbbell_reverse_lunge", "lunge", 1, "b5dad9f0881ee25134e776e9c5c85ca2afda7a77e48467d2dedf9949232dd537"],
    ["dumbbell_step_up", "step-up", 1, "e7889d18d63399ccd029c39b56a47fca1edff671fd81c117b97d62fc03eef15e"],
  ] as const)("%s: its file and the %s's are what version %i was made from", (id, movement, version, sha) => {
    const madeOf = createHash("sha256").update(text(`exercises/${id}.json`)).update(text(`movements/${movement}.json`)).digest("hex");
    expect([readExercise(id).version, madeOf]).toEqual([version, sha]);
  });
});
